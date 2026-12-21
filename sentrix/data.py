"""Seeded evaluator. Hidden outcomes and review clocks never enter feature builders."""

from collections import Counter
from random import Random
import numpy as np
from .risk import DAY, MINUTE, Graph, Profile, Cache, signal

BANKS = "ABC"
N_ACCOUNTS = 5000


def generate(seed=204, attempts=100000, challenge=True):
    r = Random(seed)
    banks = [r.choices(BANKS, [45, 33, 22])[0] for _ in range(N_ACCOUNTS)]
    merchants = [r.random() < 0.16 for _ in banks]
    ages = [r.choice([0, 1, 2, 2, 2, 2]) for _ in banks]
    # Reserve ordinary collection groups and short-lived mule episodes.
    for i in range(900):
        banks[i] = BANKS[i % 3]
        merchants[i] = r.random() < 0.14
    contacts = [r.sample(range(900, N_ACCOUNTS), 5) for _ in banks]
    usual = [r.lognormvariate(7.0, 0.87) for _ in banks]
    profiles = [Profile(m) for m in merchants]
    caches = {b: Cache(b) for b in BANKS}
    graph = Graph()
    rows = {b: {"T": [], "M": []} for b in BANKS}
    counts = Counter()
    seq = 0
    for day in range(1, 91):
        start = (day - 1) * DAY
        target = attempts * day // 90 - attempts * (day - 1) // 90
        batch = []
        mule = set()

        def event(t, i, j, amount, family="ordinary", **opts):
            batch.append((t, i, j, max(1, int(amount)) * 100, family, opts))

        # Matched legitimate collections and malicious forwarding, with different timing.
        for h in range(6):
            when = start + (9 + h * 2) * 3600000 + r.randrange(500000)
            fraud = h < (3 if challenge else 1)
            x = (day * 6 + h) % 280 * 3
            x += (h + day) % 3
            z = (x + 1) % 840
            y = r.randrange(900, N_ACCOUNTS)
            for offset, a, n in [(0, x, r.randrange(3, 7)), (2000, z, r.randrange(3, 6))]:
                if fraud:
                    mule.add(a)
                total = 0
                for k in range(n):
                    amount = r.randrange(500, 9000)
                    total += amount
                    victim = r.randrange(900, N_ACCOUNTS)
                    event(
                        when + offset + k * 7000, victim, a, amount, "refund" if fraud else "collection"
                    )
                lag = r.randrange(45000, 135000) if fraud else r.randrange(55000, 670000)
                dest = y if fraud or r.random() < 0.18 else contacts[a][0]
                fraction = r.uniform(0.87, 1) if fraud else r.uniform(0.38, 1)
                event(when + lag, a, dest, total * fraction, "forward" if fraud else "settlement")
            # A later attempted debit, including both covered and uncovered recipients.
            for k in range(3):
                event(
                    when + 147000 + k * 14000,
                    r.randrange(900, N_ACCOUNTS),
                    x,
                    r.randrange(850, 6500),
                    "impersonation" if fraud and day > 75 else "refund" if fraud else "collection",
                )
        # Benign and malicious short bursts.
        for h in range(6):
            a = r.randrange(900, N_ACCOUNTS)
            when = start + r.randrange(8 * 3600000, 20 * 3600000)
            abuse = h < (2 if challenge else 1)
            for k in range(r.randint(2, 5)):
                event(
                    when + k * r.randint(12000, 56000),
                    a,
                    r.randrange(900, N_ACCOUNTS),
                    usual[a] * r.uniform(0.5, 7),
                    "takeover" if abuse else "sale",
                )
        if target < len(batch):
            raise ValueError("Use at least 15000 attempts for 90 days")
        while len(batch) < target:
            i = r.randrange(900, N_ACCOUNTS)
            family = r.choices(
                ["ordinary", "takeover", "refund"], [980, 10, 10] if challenge else [998, 1, 1]
            )[0]
            new = r.random() < (0.28 if family == "ordinary" else 0.88)
            j = r.randrange(900, N_ACCOUNTS) if new else r.choice(contacts[i])
            if j == i:
                continue
            hour = (
                r.randrange(24)
                if r.random() < (0.2 if family == "ordinary" else 0.65)
                else r.randrange(8, 22)
            )
            event(
                start + hour * 3600000 + r.randrange(3600000),
                i,
                j,
                usual[i]
                * r.lognormvariate(
                    1.5 if family == "takeover" else 0.35 if family == "refund" else 0, 0.73
                ),
                family,
            )
        for t, i, j, amount, family, _ in sorted(batch):
            seq += 1
            a, b = banks[i], banks[j]
            src, dst = profiles[i], profiles[j]
            takeover = family == "takeover"
            fraud = family in ("takeover", "refund", "forward", "impersonation")
            counts[family] += 1
            device = -1 if r.random() < 0.04 else int(r.random() < (0.74 if takeover else 0.04))
            location = -1 if r.random() < 0.06 else int(r.random() < (0.57 if takeover else 0.07))
            kind, age = (-1, -1) if r.random() < 0.18 else (int(merchants[j]), ages[j])
            features = src.features(t, amount, j, device, location, a == b, kind, age)
            src.attempt(t, seq, amount)
            # The evaluator records a potential response. Policy reads it only on a V3 prompt.
            response = r.random() < (0.84 if family in ("refund", "impersonation") else 0.006)
            seen = caches[a].lookup(j, t)
            flags = {m["status"] for m in seen}
            rows[a]["T"].append(
                (
                    features,
                    int(fraud),
                    day,
                    day + r.randint(1, 6),
                    seq,
                    amount,
                    response,
                    "Reviewed" in flags,
                    "Provisional" in flags,
                    i,
                    src.account(t),
                    merchants[i],
                    family,
                    src.unusual(t, amount),
                    t,
                )
            )
            del src.pending[seq]
            # Matched histories use one reference posting stream, independent of all policies.
            if r.random() < 0.015:
                continue
            for acct, peer, p, credit in ((i, j, src, False), (j, i, dst, True)):
                p.posted(t, peer, amount, credit)
                rows[banks[acct]]["M"].append(
                    (
                        p.account(t),
                        int(acct in mule),
                        day,
                        day + r.randint(2, 8),
                        seq,
                        acct,
                        merchants[acct],
                    )
                )
            link = graph.post(seq, t, i, j, amount, a)
            if link:
                for bank, cache in caches.items():
                    for p in [j] + [x["target"] for x in link["ratios"]]:
                        cache.put(signal(p, t, bank, link["id"]), t)
            # A small subset receive a synthetic *later* review. Deliver only after review.
            if family in ("forward", "settlement") and r.random() < (0.5 if fraud else 0.02):
                for bank, cache in caches.items():
                    issued = t + 35000
                    # Pre-scheduled for offline evaluation. lookup checks the issue time.
                    cache.put(signal(i, issued, bank, "R-" + str(seq), 1, "Reviewed"), issued)
    return rows, dict(
        attempts=seq,
        accounts=len(banks),
        days=90,
        seed=seed,
        patterns=len(graph.links),
        bankAccounts=dict(Counter(banks)),
        cohorts=dict(counts),
        merchants=sum(merchants),
    )


def arrays(rows):
    """Separate the training matrix from all evaluator-only fields."""
    return (
        np.asarray([r[0] for r in rows], dtype=np.float32),
        np.asarray([r[1] for r in rows], dtype=np.int32),
        np.asarray([r[2] for r in rows]),
        np.asarray([r[3] for r in rows]),
    )
