"""Pure point-in-time features, graph and policy shared by training and serving.
All input amounts are integer paise. Clocks are integer milliseconds.
"""

from collections import defaultdict, deque
from statistics import median
from math import log1p

MINUTE = 60_000
DAY = 1440 * MINUTE
PAY = [
    "log amount",
    "amount vs median",
    "prior debits",
    "new payee",
    "prior payments to payee",
    "unfamiliar device",
    "location change",
    "night",
    "attempts 1m",
    "attempts 5m",
    "attempts 1h",
    "pending amount",
    "same bank",
    "payer merchant",
    "cold start",
    "payee merchant",
    "payee age bucket",
]
ACCOUNT = [
    "distinct senders 10m",
    "credits 10m",
    "inflow 10m",
    "debits 10m",
    "turnover ratio",
    "rapid forwarding",
    "shortest delay",
    "distinct senders 1d",
    "turnover 1d",
    "merchant",
    "prior volume",
    "dormant return",
    "known destination",
]


class Profile:
    def __init__(self, merchant=False):
        self.merchant = merchant
        self.out = deque()
        self.credits = deque()
        self.tries = deque()
        self.pending = {}
        self.last = None
        self.dormant = False
        self.known = False

    def expire(self, t):
        for q, window in [(self.out, 30 * DAY), (self.credits, DAY), (self.tries, 60 * MINUTE)]:
            while q and q[0][0] < t - window:
                q.popleft()

    def features(self, t, amount, peer, device=0, location=0, same=False, kind=-1, age=-1):
        self.expire(t)
        prior = [v for _, _, v in self.out]
        base = median(prior) if prior else 150000
        count = sum(p == peer for _, p, _ in self.out)
        return [
            log1p(amount / 100),
            min(50, amount / max(base, 1)),
            len(prior),
            int(not count),
            count,
            device,
            location,
            int(t % DAY < 6 * 60 * MINUTE),
            sum(x[0] >= t - MINUTE for x in self.tries),
            sum(x[0] >= t - 5 * MINUTE for x in self.tries),
            len(self.tries),
            log1p(sum(self.pending.values()) / 100),
            int(same),
            int(self.merchant),
            int(not prior),
            kind,
            age,
        ]

    def attempt(self, t, ref, amount):
        self.tries.append((t, ref))
        self.pending[ref] = amount

    def posted(self, t, peer, amount, credit):
        self.expire(t)
        if self.last is not None and t - self.last > 7 * DAY:
            self.dormant = True
        elif self.last is None or t - self.last > 10 * MINUTE:
            self.dormant = False
        self.last = t
        if not credit:
            self.known = any(p == peer for _, p, _ in self.out)
        (self.credits if credit else self.out).append((t, peer, amount))

    def unusual(self, t, amount):
        return bool(self.credits and self.account(t)[5] and amount >= 0.9 * self.credits[-1][2])

    def account(self, t):
        self.expire(t)
        incoming = [x for x in self.credits if t - x[0] <= 10 * MINUTE]
        outgoing = [x for x in self.out if t - x[0] <= 10 * MINUTE]
        income = sum(x[2] for x in incoming)
        spent = sum(x[2] for x in outgoing)
        delays = [s - u for u, _, _ in incoming for s, _, _ in outgoing if u <= s]
        total = sum(x[2] for x in self.credits) + sum(x[2] for x in self.out if t - x[0] <= DAY)
        return [
            len({p for _, p, _ in incoming}),
            len(incoming),
            log1p(income / 100),
            len(outgoing),
            min(2, spent / income) if income else 0,
            int(bool(delays)),
            min(delays, default=600001) / 1000,
            len({x[1] for x in self.credits}),
            log1p(total / 100),
            int(self.merchant),
            len(self.out),
            int(self.dormant),
            int(self.known),
        ]


class Graph:
    """CFIS sees tokenised postings only. No attempted or proposed transfers."""

    def __init__(self):
        self.receipts = defaultdict(deque)
        self.forward = defaultdict(dict)
        self.seen = set()
        self.destinations = set()
        self.links = []

    def post(self, ref, t, sender, recipient, amount, bank):
        if ref in self.seen:
            return None
        self.seen.add(ref)
        q = self.receipts[sender]
        while q and q[0][0] < t - 10 * MINUTE:
            q.popleft()
        receipts = sum(x[2] for x in q)
        count = len({x[1] for x in q})
        new = (sender, recipient) not in self.destinations
        self.destinations.add((sender, recipient))
        self.receipts[recipient].append((t, sender, amount))
        if not (new and count >= 3 and receipts and 0.90 < amount / receipts <= 1.1):
            return None
        other = self.forward[recipient]
        for token in list(other):
            if t - other[token]["at"] > 10 * MINUTE:
                del other[token]
        current = dict(target=sender, at=t, bank=bank, income=receipts, amount=amount, count=count)
        prior = next((v for v in other.values() if v["bank"] != bank and v["target"] != sender), None)
        other[sender] = current
        if not prior:
            return None
        link = dict(
            id="G-" + str(42 + len(self.links)), destination=recipient, at=t, ratios=[prior, current]
        )
        self.links.append(link)
        return link


def signal(target, issued, audience, key="G-42", version=12, status="Provisional"):
    return dict(
        target=target,
        issued=issued,
        expires=issued + MINUTE,
        audience=audience,
        id=key,
        version=version,
        status=status,
        signatureStub="sim-v1",
    )


class Cache:
    def __init__(self, bank):
        self.bank = bank
        self.items = {}

    def put(self, msg, now):
        k = (msg["target"], msg["id"])
        if (
            msg.get("signatureStub") != "sim-v1"
            or msg["audience"] != self.bank
            or msg["issued"] > now
            or msg["expires"] != msg["issued"] + MINUTE
            or msg["version"] <= self.items.get(k, {}).get("version", -1)
        ):
            return False
        self.items[k] = dict(msg)
        return True

    def lookup(self, token, t):
        return [
            m
            for (p, _), m in self.items.items()
            if p == token
            and m["issued"] <= t < m["expires"]
            and m["status"] in ("Provisional", "Reviewed")
        ]


def band(score):
    return "High" if score >= 75 else "Medium" if score >= 40 else "Low"


def decide(
    score, mule=0, unusual=False, mode=3, reviewed=False, graph=False, restricted=False, reply=None
):
    """Only the payer bank applies the policy. Intent is a separate revision."""
    local = band(score)
    reasons = ["Local T"]
    policy = score
    if restricted:
        reasons.append("Mandatory restriction")
        policy = 100
    if mode >= 1 and reviewed:
        policy = max(policy, 75 if score >= 40 else 40)
        reasons.append("Reviewed flag")
    if mode >= 2 and graph:
        policy = max(policy, 40)
        reasons.append("Provisional network match")
    if mule >= 80 and unusual:
        policy = max(policy, 40)
        reasons.append("Unusual debit and local account concern")
    first = band(policy)
    prompt = mode == 3 and first == "Medium" and not restricted
    answer = reply if prompt else None
    if answer == "Receive a refund":
        policy = max(policy, 75)
        reasons.append("Refund intent conflicts with debit")
    final = band(policy)
    action = {"Low": "Continue", "Medium": "Verify", "High": "Stopped"}[final]
    return dict(
        initial=local,
        first=first,
        final=final,
        prompt=prompt,
        reply=answer,
        action=action,
        reasons=reasons,
        revision=2 if answer else 1,
    )
