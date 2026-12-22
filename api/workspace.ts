import {
  type Scenario,
  type Action,
  type Customer,
  type Bank,
  type Decision,
  type State,
  type Scores,
  type BankView,
  type Review,
  banks,
  defaults,
} from "../shared/domain";
import {
  type Auth,
  type Room,
  type Workspace,
  type Tx,
  check,
  ml,
  report,
  getRoom,
  store,
  network,
  bankRows,
  load,
  audit,
  transfer,
  transaction,
} from "./db";
import { features, history, decide, valid, detect } from "./risk";
const blank = (): BankView => ({ ledger: [], decisions: [], reviews: [] });
export async function initialise(
  tx: Tx,
  prior?: Room,
  inputs: Scenario = { ...defaults },
  step = false,
) {
  if (inputs.kind === "offline") inputs.mode = 0;
  const merchant = inputs.kind === "merchant",
    owner: Bank = merchant ? "B" : "A";
  const customer: Customer = {
    merchant,
    phase: "history",
    ref: merchant ? "C-204" : "P-204",
    amount: inputs.amount,
  };
  const active = prior?.active ?? report.selected;
  const w: Workspace = {
    id: 1,
    run: (prior?.run ?? 0) + 1,
    version: prior?.version ?? 0,
    active,
    previous: prior?.previous ?? (active === "v2" ? "v1" : "v2"),
    state: {
      customer,
      control: {
        owner,
        model: active,
        inputs,
        clock: -15000,
        log: ["Opened run with " + active],
        times: [-15000],
        cursor: 0,
        total: merchant ? 4 : 9,
      },
    },
    banks: { A: blank(), B: blank(), C: blank() },
    network: { online: inputs.mode >= 2, edges: [], registry: [] },
  };
  if (!step) await advance(tx, w, true);
  return w;
}
export async function startup() {
  await transaction(async (tx) => {
    if (!(await tx.room.count())) await store(tx, await initialise(tx));
    else {
      const r = await getRoom(tx);
      for (const model of new Set([r.active, r.state.control.model]))
        await ml.post("/score", { model, bank: "A" });
    }
  }, true);
}
async function refreshProfile(w: Workspace) {
  const b = w.banks.B,
    k = w.state.control;
  const feat = features(b.ledger, "X", "Y", k.clock, k.inputs).account;
  const { data } = await ml.post<Scores>("/score", {
    model: k.model,
    bank: "B",
    accounts: [feat],
  });
  b.profile = { M: data.M[0], features: feat };
}
async function advance(tx: Tx, w: Workspace, finish: boolean) {
  const { control: k, customer: u } = w.state;
  check(u.phase === "history", "History already prepared", 409);
  do {
    const e = history[k.cursor++];
    await transfer(tx, w, e, "Posted", true);
    k.clock = e.t;
    k.times?.push(k.clock);
    k.log.push(
      e.from + " → " + e.to + " · ₹" + e.amount.toLocaleString("en-IN"),
    );
  } while (finish && k.cursor < k.total);
  if (k.cursor === k.total) {
    k.clock = -1000;
    u.phase = "ready";
    const p = detect(w.network.edges);
    if (p) {
      w.network.pattern = p;
      k.times?.push(k.clock);
      k.log.push(p.id + " · Two paths converge at " + p.recipient);
      if (k.inputs.kind !== "late")
        for (const b of banks) {
          w.banks[b].indicator = p.id;
          w.banks[b].indicatorExpires = p.expires;
        }
    }
    await refreshProfile(w);
  }
}
async function evaluate(w: Workspace, onward = false): Promise<Decision> {
  const start = performance.now();
  const { control: k, customer: u } = w.state;
  const bank = onward ? "B" : k.owner,
    from = onward || u.merchant ? "X" : "P8",
    to = from === "X" ? "Y" : "X";
  const inputs = onward
    ? { ...k.inputs, device: 0, location: 0, burst: 0, amount: 4900 }
    : k.inputs;
  const b = w.banks[bank],
    at = onward ? 60000 : 0;
  const f = features(b.ledger, from, to, at, inputs);
  const { data } = await ml.post<Scores>("/score", {
    bank,
    model: k.model,
    payments: [f.payment],
    accounts: [f.account],
  });
  const T = data.T[0],
    M = data.M[0],
    p = w.network.pattern;
  const graph = !!b.indicator && valid(p, at, to);
  const reviewed =
    inputs.mode >= 1 &&
    w.network.registry.some(
      (r) =>
        r.target === to && r.category === "confirm" && r.expires > Date.now(),
    );
  const rule = decide(
    T.score,
    M.score,
    inputs.mode,
    graph,
    reviewed,
    f.unusual,
  );
  // The onward sender has no interactive screen. No purpose answer is assumed.
  if (onward && rule.outcome === "Ask") rule.outcome = "Verify";
  const d: Decision = {
    ...rule,
    T,
    M,
    features: f.payment,
    median: f.median,
    model: k.model,
    ref: onward ? "P-205" : u.ref,
    at,
    amount: inputs.amount,
    from,
    to,
    rev: 1,
    evidence: graph
      ? { id: p!.id, rev: p!.version, age: at - p!.issued, expires: p!.expires }
      : undefined,
    signal: graph ? p!.id + " v" + p!.version : reviewed ? "Reviewed" : "None",
    ms: +(performance.now() - start).toFixed(2),
    featureVersion: report.features,
    policy: report.policy,
  };
  b.decisions.push(d);
  k.times?.push(at);
  k.log.push(d.ref + " · T " + T.score + " · " + d.outcome);
  return d;
}
async function complete(tx: Tx, w: Workspace, d: Decision) {
  const { customer: u, control: k } = w.state;
  const onward = d.ref === "P-205";
  const bank = onward ? "B" : k.owner;
  k.clock = onward ? 60000 : 2000;
  if (d.outcome !== "Cancelled")
    await transfer(
      tx,
      w,
      {
        ref: d.ref,
        from: d.from,
        to: d.to,
        a: bank,
        b: d.to === "X" ? "B" : "C",
        amount: d.amount,
        t: k.clock,
      },
      d.outcome,
    );
  k.times?.push(k.clock);
  k.log.push(
    d.ref +
      " · " +
      d.outcome +
      " · ₹" +
      (d.outcome === "Posted" ? d.amount : 0) +
      " debited",
  );
  if (d.outcome === "Posted") await refreshProfile(w);
  if (onward) return;
  u.outcome = d.outcome;
  u.phase = "done";
  u.mismatch = d.reply === "refund";
  if (k.inputs.kind === "late" && d.outcome === "Posted") {
    if (valid(w.network.pattern, 4000, "X")) {
      w.banks.A.late = true;
      k.times?.push(4000);
      k.log.push("G-42 arrived after posting. Bank A opened a review.");
    }
    // P-205 is evaluated at 60 seconds, beyond the 59-second expiry.
    await complete(tx, w, await evaluate(w, true));
  }
}
export function eligible(b: BankView) {
  const d = b.decisions.at(-1);
  return (
    !!d &&
    (d.outcome === "Stopped" ||
      d.outcome === "Verify" ||
      (d.outcome === "Posted" && (b.reported || b.late)))
  );
}
export function authorise(auth: Auth, ...roles: string[]) {
  check(auth.role === "host" || roles.includes(auth.role));
}
export async function view(tx: Tx, auth: Auth): Promise<State> {
  const r = await getRoom(tx),
    role = auth.role,
    host = role === "host";
  const out: State = { version: r.version, run: r.run, role };
  if (host || role === "customer") out.customer = r.state.customer;
  if (host || role === "cfis")
    out.network = {
      ...(await network(tx, r.run)),
      clock: r.state.control.clock,
    };
  if (host) {
    out.control = r.state.control;
    out.active = r.active;
    out.previous = r.previous;
  }
  if (host || role.startsWith("bank")) {
    out.banks = {};
    for (const b of banks)
      if (host || role === "bank" + b)
        out.banks[b] = {
          ...(await bankRows(tx, b, r.run))[0],
          canReview: r.state.customer.phase === "done",
          sharing: r.state.control.inputs.mode > 0,
        };
  }
  return out;
}
export async function change(tx: Tx, auth: Auth, version: number, cmd: Action) {
  const room = await getRoom(tx);
  check(
    version === room.version,
    "Another screen changed this run. Try again.",
    409,
  );
  let w = await load(tx, room);
  const { customer: u, control: k } = w.state;
  const owner = w.banks[k.owner];
  const op = cmd.op;
  let note: string = op;
  switch (cmd.op) {
    case "prepare":
      authorise(auth);
      w = await initialise(tx, room, cmd.inputs, cmd.step);
      break;
    case "next":
    case "finish":
      authorise(auth);
      await advance(tx, w, op === "finish");
      break;
    case "pay": {
      authorise(auth, "customer");
      check(u.phase === "ready", "Request already evaluated", 409);
      const d = await evaluate(w);
      if (d.outcome === "Ask") {
        u.phase = "ask";
        k.clock = 0;
      } else await complete(tx, w, d);
      break;
    }
    case "refund":
    case "send":
    case "cancel": {
      authorise(auth, "customer");
      check(u.phase === "ask", "No open prompt", 409);
      const first = owner.decisions.at(-1)!;
      const d: Decision = {
        ...first,
        rev: 2,
        reply: cmd.op,
        reasons: [...first.reasons],
        outcome:
          op === "refund"
            ? "Stopped"
            : op === "cancel"
              ? "Cancelled"
              : "Verify",
      };
      if (op === "refund") {
        d.final = "High";
        d.reasons.push("Refund intent conflicts with an outgoing debit");
      }
      if (op === "send") d.reasons.push("Separate verification required");
      owner.decisions.push(d);
      await complete(tx, w, d);
      break;
    }
    case "report":
      authorise(auth, "customer");
      check(
        u.phase === "done" && !u.reported && u.outcome !== "Cancelled",
        "No reportable payment",
        409,
      );
      owner.reported = u.reported = true;
      break;
    case "withdraw": {
      authorise(auth, "cfis");
      const p = w.network.pattern;
      check(
        p && valid(p, k.clock, "X") && u.phase !== "ask",
        "No active evidence to withdraw",
        409,
      );
      p.version++;
      p.withdrawn = cmd.reason;
      p.withdrawnAt = Date.now();
      k.times?.push(k.clock);
      for (const b of banks) delete w.banks[b].indicator;
      k.log.push("G-42 withdrawn at revision " + p.version);
      break;
    }
    case "review": {
      authorise(auth, "bank" + cmd.bank);
      const b = w.banks[cmd.bank],
        d = b.decisions.at(-1),
        isM = cmd.task === "M";
      check(
        u.phase === "done" &&
          (isM
            ? cmd.bank === "B" && !!b.profile && b.profile.M.score >= 80
            : eligible(b)),
        "No eligible case",
        409,
      );
      const v = b.reviews.filter((r) => r.task === cmd.task).length + 1;
      const review: Review = {
        task: cmd.task,
        reason: cmd.reason,
        finding: cmd.finding,
        version: v,
        time: Date.now(),
        actor: auth.id.slice(0, 8),
      };
      b.reviews.push(review);
      if (k.inputs.mode >= 1) {
        const reg = w.network.registry;
        const existing = reg.findIndex(
          (r) => r.bank === cmd.bank && r.task === cmd.task,
        );
        if (existing >= 0) reg.splice(existing, 1);
        if (existing >= 0 || cmd.finding !== "open")
          reg.push({
            target: isM ? "X" : d!.to,
            bank: cmd.bank,
            task: cmd.task,
            category: cmd.finding,
            version: v,
            expires: Date.now() + 60000,
          });
      }
      note =
        "Bank " + cmd.bank + " · " + cmd.task + " " + cmd.finding + " v" + v;
      break;
    }
    case "follow": {
      authorise(auth);
      const available = w.network.registry.filter(
        (r) =>
          r.target === "X" &&
          r.category === "confirm" &&
          r.expires > Date.now(),
      );
      check(available.length, "The reviewed match expired", 409);
      w = await initialise(tx, room, { ...defaults, mode: 1 });
      w.network.registry = available;
      break;
    }
    case "refer":
      authorise(auth, "bankA");
      check(
        eligible(w.banks.A) && !w.banks.A.referral && k.inputs.mode > 0,
        "No open referral",
        409,
      );
      w.banks.A.referral = w.banks.B.referral = "Requested";
      w.banks.B.referralReason = cmd.reason;
      break;
    case "ack":
      authorise(auth, "bankB");
      check(w.banks.B.referral === "Requested", "No request", 409);
      w.banks.A.referral = w.banks.B.referral = "Under review";
      break;
    case "train":
      authorise(auth);
      check(
        !(await tx.outbox.count({
          where: { kind: "train", status: { in: ["running", "pending"] } },
        })),
        "A training job is already active",
        409,
      );
      check((await examples(tx)).length, "Resolve a case first", 409);
      await tx.outbox.create({
        data: {
          run: w.run,
          kind: "train",
          status: "pending",
          message: "Training queued",
        },
      });
      break;
    case "release": {
      authorise(auth);
      const target = await tx.release.findUnique({ where: { name: cmd.name } });
      const current = await tx.release.findUniqueOrThrow({
        where: { name: w.active },
      });
      check(
        target &&
          target.name !== w.active &&
          (target.name === w.previous || target.score >= current.score),
        "Release unavailable or below the validation gate",
        409,
      );
      await ml.post("/score", { model: target.name, bank: "A" });
      note = w.active + " → " + target.name + " · " + cmd.reason;
      w.previous = w.active;
      w.active = target.name;
      break;
    }
  }
  await store(tx, w);
  await audit(tx, auth, w.run, note);
  return await view(tx, auth);
}
export async function examples(tx: Tx) {
  const rows = [];
  for (const bank of banks)
    for (const record of await bankRows(tx, bank))
      for (const task of ["T", "M"]) {
        const label = record.reviews.filter((r) => r.task === task).at(-1);
        if (!label || label.finding === "open") continue;
        const features =
          task === "T"
            ? record.decisions.at(-1)?.features
            : record.profile?.features;
        if (features)
          rows.push({
            bank,
            task,
            features,
            label: +(label.finding === "confirm"),
            version: label.version,
            run: record.run,
          });
      }
  return rows;
}
