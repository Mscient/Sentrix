// Translate role-scoped model results into the original UPI Guard panels.
// No trained scores or review outcomes come from the reference scenario.
import {
  banks,
  type Bank,
  type BankView,
  type Decision,
  type State,
  type Network,
  type Customer,
} from "../shared/domain";
import { cases, findings } from "./guided/fixtures.js";
import { eligible } from "./workspace";
import { decide } from "./risk";
import type { Room } from "./db";

export type Demo = {
  n: number;
  trained?: boolean;
  reviews: Record<string, unknown>;
  rollbacks: unknown[];
};
const target = { A: "Z", B: "X", C: "Y" };
const status = (c: Customer) =>
  c.phase === "history"
    ? "wait"
    : c.phase !== "done"
      ? c.phase
      : c.outcome === "Posted"
        ? "posted"
        : c.outcome === "Stopped"
          ? "stop"
          : c.outcome === "Cancelled"
            ? "cancel"
            : "hold";
const display = (c: Customer) => ({
  view: status(c),
  case: c.ref,
  amount: c.amount,
  merchant: c.merchant,
  reported: !!c.reported,
  posted: c.outcome === "Posted",
  complete: c.phase === "done",
  stoppedByScore: c.outcome === "Stopped" && !c.mismatch,
  trained: true,
});
const debit = (d: Decision) => (d.outcome === "Posted" ? d.amount : 0);
export function trainedId(code: Bank, d: Decision) {
  return d.ref === "P-205" ? "B-008" : code === "A" ? "A-017" : "B-009";
}
function bankPanel(b: BankView, code: Bank, room: Room, demo: Demo) {
  const { control: k, customer: c } = room.state;
  const owner = code === k.owner;
  const d = b.decisions.at(-1);
  const live =
    d && eligible(b)
      ? {
          id: trainedId(code, d),
          bank: "Bank " + code,
          payment: d.ref,
          age: 0,
          live: true,
          to: d.to + " at Bank " + (d.to === "X" ? "B" : "C"),
          amount: d.amount.toLocaleString("en-IN"),
          risk: d.final,
          score: d.T.score,
          outcome: d.outcome,
          detail: d.reasons.join(". ") + ".",
          reason: b.reported
            ? "Customer report"
            : b.late
              ? "Late indicator"
              : d.reply === "refund"
                ? "Refund mismatch"
                : d.outcome === "Verify"
                  ? "Check pending"
                  : "High payment risk",
        }
      : null;
  const samples = cases.filter(
    (r) =>
      r.bank === "Bank " + code && !["A-017", "B-008"].includes(String(r.id)),
  );
  const reviews: Record<string, unknown> = {};
  for (const r of samples)
    if (demo.reviews[String(r.id)])
      reviews[String(r.id)] = demo.reviews[String(r.id)];
  const records = b.reviews
    .filter((r) => r.task === "T")
    .reverse()
    .map((r) => ({
      ...r,
      finding:
        findings[r.finding === "confirm" ? 0 : r.finding === "clear" ? 1 : 2],
      time: new Date(r.time).toISOString(),
    }));
  if (live && records.length)
    reviews[live.id] = { ...records[0], past: records.slice(1) };
  const local = b.ledger.map((e) => ({
    ref: e.ref,
    amount: e.amount,
    at: e.t,
    action: "Posted",
    client: e.a === code ? e.from : e.to,
    direction: e.a === code ? "Debit" : "Credit",
    counterparty: "Bank " + (e.a === code ? e.b : e.a),
  }));
  if (d && d.outcome !== "Posted" && d.outcome !== "Ask")
    local.push({
      ref: d.ref,
      amount: d.amount,
      at: d.at,
      action: d.outcome,
      client: d.from,
      direction: "Debit",
      counterparty: d.to === "X" ? "Bank B" : "Bank C",
    });
  const signal = d?.evidence ?? null;
  return {
    code,
    local,
    queue: live ? [live, ...samples] : samples,
    reviews,
    trained: true,
    indicator:
      b.indicator && k.clock < (b.indicatorExpires ?? 59000)
        ? {
            target: target[code],
            id: b.indicator,
            reason: "Rapid forwarding to a common destination",
          }
        : null,
    transfer: b.referral
      ? {
          status: b.referral,
          reason: b.referralReason || "Suspicious payment to X",
        }
      : null,
    decision: owner
      ? {
          ...display(c),
          score: d?.T.score,
          initial: d?.initial,
          first: d?.first,
          final: d?.final,
          revision: d?.rev ?? 1,
          signal,
          shared: d?.signal,
          coverage: !b.sharing ? "offline" : signal ? "match" : "none",
          reply:
            d?.reply === "refund"
              ? "Receive a refund"
              : d?.reply === "send"
                ? "Send money"
                : undefined,
          status: c.outcome,
          debit: d ? debit(d) : 0,
          lateReview: !!b.late,
          resolved: !!d,
          features: d
            ? [
                ["Model", d.model],
                ["Policy", "V" + k.inputs.mode],
              ]
            : [],
        }
      : undefined,
    onward:
      d?.ref === "P-205"
        ? {
            ref: d.ref,
            status: d.outcome,
            amount: d.amount,
            m: d.M.score,
            t: d.T.score,
            band: d.final,
          }
        : undefined,
  };
}
function cfisPanel(net: Network) {
  const p = net.pattern;
  const expired = p && (net.clock ?? 0) >= p.expires;
  return {
    online: net.online,
    trained: true,
    edges: net.edges.map((e) => ({
      ref: e.ref,
      time: e.t,
      from: e.from,
      to: e.to,
      amount: e.amount,
      source: banks.indexOf(e.a),
      target: banks.indexOf(e.b),
    })),
    link: p
      ? {
          id: p.id,
          issued: p.issued,
          expires: p.expires,
          version: p.version,
          status: p.withdrawn
            ? "Withdrawn"
            : expired
              ? "Expired"
              : "Provisional",
          ratios: p.paths.map((r) => ({ ...r, target: r.sender })),
        }
      : null,
    corrections: p?.withdrawn
      ? [{ time: p.withdrawnAt, version: p.version }]
      : [],
    registry: net.registry.map((r) => ({
      id: r.task + "-" + r.bank + " / v" + r.version,
      version: r.version,
      source: "Bank " + r.bank,
      target: r.target,
      reviewed: r.expires - 60000,
      expires: r.expires,
      category:
        r.category === "clear"
          ? "Cleared"
          : r.category === "open"
            ? "Suspended"
            : r.task === "M"
              ? "Reviewed account"
              : "Attempted scam",
    })),
  };
}
export function dashboard(state: State, room: Room, demo: Demo) {
  const values: Record<string, unknown> = {};
  if (state.customer) values.customer = display(state.customer);
  if (state.network) values.cfis = cfisPanel(state.network);
  if (state.banks)
    values.banks = Object.fromEntries(
      banks.flatMap((code) => {
        const b = state.banks?.[code];
        return b ? [[code, bankPanel(b, code, room, demo)]] : [];
      }),
    );
  const k = state.control;
  if (k) {
    const d = state.banks![k.owner]!.decisions.at(-1),
      c = state.customer!;
    const comparison =
      d && c.phase === "done"
        ? {
            local: decide(
              d.T.score,
              d.M.score,
              0,
              false,
              false,
              d.reasons.includes("Unusual debit from a high-risk account"),
            ).outcome,
            guard: d.outcome,
            debit: debit(d),
            credit: debit(d),
          }
        : null;
    values.control = {
      number: state.run,
      kind: k.inputs.kind,
      phase: c.phase,
      clock: k.clock,
      auto: c.phase === "history",
      ref: c.ref,
      owner: k.owner,
      posts: state.network!.edges.length,
      comparison,
      rollbacks: demo.rollbacks,
      logs: k.log
        .map((description, i) => ({
          description,
          phase: i === 0 ? "Start" : i <= k.cursor ? "Transfer" : "Policy",
          t:
            k.times?.[i] ??
            (i === 0 ? -15000 : i <= k.cursor ? -14000 + i * 1000 : k.clock),
        }))
        .reverse(),
    };
  }
  return values;
}
