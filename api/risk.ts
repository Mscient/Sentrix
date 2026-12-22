import {
  type Bank,
  type Edge,
  type Pattern,
  type Rule,
  type Band,
  type Scenario,
} from "../shared/domain";
export const DAY = 86400000;
export const MIN = 60000;
export const history: Edge[] = [
  ["P1", "X", "C", "B", 5000],
  ["P2", "X", "A", "B", 5000],
  ["P3", "X", "C", "B", 5000],
  ["P4", "X", "A", "B", 5000],
  ["P5", "Z", "B", "A", 4000],
  ["P6", "Z", "B", "A", 4000],
  ["P7", "Z", "B", "A", 4000],
  ["X", "Y", "B", "C", 19600],
  ["Z", "Y", "A", "C", 11400],
].map(([from, to, a, b, amount], i) => ({
  from: String(from),
  to: String(to),
  a: a as Bank,
  b: b as Bank,
  amount: Number(amount),
  ref: "H-" + (i + 1),
  t: -13000 + i * 1000,
}));
export function detect(edges: Edge[]): Pattern | undefined {
  const seen = new Set<string>(),
    prior: Edge[] = [];
  const forwards: { e: Edge; income: number; count: number }[] = [];
  for (const e of [...edges].sort((a, b) => a.t - b.t)) {
    if (seen.has(e.ref)) continue;
    seen.add(e.ref);
    const window = prior.filter((x) => e.t - x.t <= 30 * MIN);
    const receipts = window.filter(
      (x) => x.to === e.from && e.t - x.t <= 10 * MIN,
    );
    const count = new Set(receipts.map((x) => x.from)).size,
      income = sum(receipts);
    const fresh = !prior.some((x) => x.from === e.from && x.to === e.to);
    prior.push(e);
    if (
      !fresh ||
      count < 3 ||
      !income ||
      e.amount / income <= 0.9 ||
      e.amount / income > 1.1
    )
      continue;
    const other = forwards.find(
      (x) =>
        x.e.to === e.to &&
        x.e.from !== e.from &&
        x.e.a !== e.a &&
        e.t - x.e.t <= 10 * MIN,
    );
    const hit = { e, income, count };
    if (other) {
      const issued = e.t + 4000;
      return {
        id: "G-42",
        version: 1,
        recipient: e.to,
        issued,
        expires: issued + MIN,
        paths: [other, hit].map((x) => ({
          sender: x.e.from,
          amount: x.e.amount,
          bank: x.e.a,
          count: x.count,
          income: x.income,
        })),
      };
    }
    forwards.push(hit);
  }
}
export function valid(p: Pattern | undefined, t: number, target: string) {
  return (
    !!p &&
    !p.withdrawn &&
    p.issued <= t &&
    t < p.expires &&
    (p.recipient === target || p.paths.some((x) => x.sender === target))
  );
}
function sum(xs: Edge[]) {
  return xs.reduce((n, x) => n + x.amount, 0);
}
export function features(
  ledger: Edge[],
  src: string,
  to: string,
  t: number,
  input: Scenario,
) {
  const merchant = input.kind === "merchant" && src === "X";
  const credits = ledger.filter(
    (e) => e.to === src && e.t <= t && e.t >= t - DAY,
  );
  const debits = ledger.filter(
    (e) => e.from === src && e.t <= t && e.t >= t - 30 * DAY,
  );
  const inc = credits.filter((e) => e.t >= t - 10 * MIN),
    out = debits.filter((e) => e.t >= t - 10 * MIN);
  const times = inc.flatMap((c) =>
    out.filter((d) => d.t >= c.t).map((d) => (d.t - c.t) / 1000),
  );
  const baseline =
    merchant || src === "P8"
      ? (Array(18).fill(merchant ? 19600 : 1750) as number[])
      : [];
  const amounts = [...baseline, ...debits.map((x) => x.amount)].sort(
    (a, b) => a - b,
  );
  const n = amounts.length,
    median = n
      ? (amounts[Math.floor((n - 1) / 2)] + amounts[Math.floor(n / 2)]) / 2
      : null;
  const count =
    debits.filter((e) => e.to === to).length +
    (merchant && to === "Y" ? 18 : 0);
  const recent = debits.filter((e) => e.t >= t - 3600000);
  const velocity = (ms: number) =>
    recent.filter((e) => e.t >= t - ms).length + input.burst;
  const payment = [
    Math.log1p(input.amount),
    Math.min(50, input.amount / (median || 1500)),
    n,
    +!count,
    count,
    input.device,
    input.location,
    0,
    velocity(MIN),
    velocity(5 * MIN),
    velocity(60 * MIN),
    Math.log1p(input.burst * input.amount),
    0,
    +merchant,
    +!n,
    +merchant,
    2,
  ];
  const last = debits.at(-1);
  const account = [
    new Set(inc.map((e) => e.from)).size,
    inc.length,
    Math.log1p(sum(inc)),
    out.length,
    sum(inc) ? Math.min(2, sum(out) / sum(inc)) : 0,
    +!!times.length,
    Math.min(...times, 600.001),
    new Set(credits.map((e) => e.from)).size,
    Math.log1p(
      sum(credits) +
        sum(debits.filter((e) => e.t >= t - DAY)) +
        (merchant || src === "P8" ? baseline[0] : 0),
    ),
    +merchant,
    n,
    0,
    +!!(
      merchant ||
      (last && debits.slice(0, -1).some((e) => e.to === last.to))
    ),
  ];
  return {
    median,
    payment,
    account,
    unusual:
      !!times.length &&
      input.amount >= 0.9 * (credits.at(-1)?.amount ?? Infinity),
  };
}
export function decide(
  t: number,
  m: number,
  mode: number,
  graph: boolean,
  reviewed: boolean,
  unusual: boolean,
  answer?: "send" | "refund" | "cancel",
): Rule {
  const band = (n: number): Band =>
    n >= 75 ? "High" : n >= 40 ? "Medium" : "Low";
  let risk = t;
  const reasons = ["Local payment risk " + t];
  if (mode >= 1 && reviewed) {
    risk = Math.max(risk, t >= 40 ? 75 : 40);
    reasons.push("Reviewed payee match");
  }
  if (mode >= 2 && graph) {
    risk = Math.max(risk, 40);
    reasons.push("Shared destination match");
  }
  if (m >= 80 && unusual) {
    risk = Math.max(risk, 40);
    reasons.push("Unusual debit from a high-risk account");
  }
  const first = band(risk),
    ask = mode === 3 && first === "Medium";
  if (ask && answer === "refund") {
    risk = 75;
    reasons.push("Refund intent conflicts with an outgoing debit");
  }
  const final = band(risk);
  return {
    initial: band(t),
    first,
    final,
    reasons,
    outcome:
      ask && answer === "cancel"
        ? "Cancelled"
        : ask && !answer
          ? "Ask"
          : final === "High"
            ? "Stopped"
            : final === "Medium"
              ? "Verify"
              : "Posted",
  };
}
