import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  ArrowUpRight,
  ArrowDownLeft,
  ShieldCheck,
  Smartphone,
  Landmark,
  Search,
  Play,
  SlidersHorizontal,
  RotateCcw,
  Download,
  ChevronRight,
  Check,
  ArrowRight,
  Clock3,
} from "lucide-react";
import { Card, Button, Input, Modal } from "./components/ui";
import {
  type Scenario,
  type Bank,
  type Decision,
  type Prediction,
  type Explorer,
  defaults,
  scenarios,
  modes,
  banks,
} from "../shared/domain";
import { get, money, stamp, useWorkspace } from "./client";
import { NetworkCard, Ledger } from "./network";
export function CustomerCard() {
  const { s, act, busy } = useWorkspace(),
    c = s.customer!;
  const state =
    c.phase === "done"
      ? c.outcome
      : c.phase === "ready"
        ? "Ready"
        : c.phase === "history"
          ? "Preparing"
          : "Verify purpose";
  return (
    <Card className="panel">
      <div className="line">
        <h3>
          <Smartphone />
          User UPI
        </h3>
        <span className="tag">{c.ref}</span>
      </div>
      <div className="payment">
        <div className="recipient">{c.merchant ? "Y" : "X"}</div>
        <b>{c.merchant ? "Usual supplier" : "Payee X"}</b>
        <p>{c.merchant ? "Bank C · Known payee" : "Bank B · New payee"}</p>
        <div className="amount">{money(c.amount)}</div>
        <small>Outgoing payment</small>
      </div>
      {c.phase === "ready" ? (
        <Button size="lg" disabled={busy} onClick={() => act({ op: "pay" })}>
          Pay {money(c.amount)}
          <ArrowUpRight />
        </Button>
      ) : c.phase === "ask" ? (
        <>
          <b>What are you trying to do?</b>
          <Button disabled={busy} onClick={() => act({ op: "send" })}>
            <ArrowUpRight /> Send money
          </Button>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => act({ op: "refund" })}
          >
            <ArrowDownLeft /> Receive a refund
          </Button>
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() => act({ op: "cancel" })}
          >
            Cancel payment
          </Button>
        </>
      ) : (
        <>
          <div
            className={"notice " + (c.outcome === "Stopped" ? "danger" : "")}
          >
            <strong>{state}</strong>
            <div>
              {c.phase === "history"
                ? "Waiting for payment history."
                : c.mismatch
                  ? "You selected a refund. This request would send money. No money was debited."
                  : c.outcome === "Posted"
                    ? "Simulated debit posted."
                    : c.outcome === "Verify"
                      ? "Bank verification required. No debit."
                      : "No money was debited."}
            </div>
          </div>
          {c.phase === "done" && c.outcome !== "Cancelled" && (
            <Button
              variant="outline"
              disabled={busy || c.reported}
              onClick={() => act({ op: "report" })}
            >
              {c.reported ? "Report sent to bank" : "Report a scam"}
            </Button>
          )}
        </>
      )}
      <p className="caption">Simulation only · No UPI PIN or OTP</p>
    </Card>
  );
}
export function Trace({ d, bank }: { d?: Decision; bank: Bank }) {
  const waiting = d?.outcome === "Ask";
  const steps = [
    [
      "Local payment model",
      d
        ? "T " + d.T.score + " / 100 · " + d.initial
        : "Awaiting the payment request",
    ],
    [
      "Shared intelligence",
      d
        ? d.signal === "None"
          ? "No eligible match at cutoff"
          : d.signal + " · " + d.first
        : "Check evidence at decision time",
    ],
    [
      "Customer intent",
      d?.reply === "refund"
        ? "Refund conflicts with debit"
        : d?.reply === "send"
          ? "Send money"
          : d?.reply === "cancel"
            ? "Cancelled"
            : waiting
              ? "Waiting for a response"
              : d
                ? "No prompt needed"
                : "Only if the policy requires it",
    ],
    [
      "Bank decision",
      !d
        ? "Pending"
        : waiting
          ? "Payment paused"
          : d.outcome +
            " · " +
            money(d.outcome === "Posted" ? d.amount : 0) +
            " debited",
    ],
  ];
  return (
    <Card className="panel">
      <div className="line">
        <h3>
          <Landmark />
          Bank {bank}
        </h3>
        <span className="tag">Decision trace</span>
      </div>
      <div className="timeline">
        {steps.map(([title, text], i) => (
          <div
            key={title}
            className={"step " + (d && (!waiting || i < 2) ? "done" : "")}
          >
            <i>{d && (!waiting || i < 2) ? <Check size={15} /> : i + 1}</i>
            <div>
              <b>{title}</b>
              <p>{text}</p>
            </div>
          </div>
        ))}
      </div>
      {d && (
        <div className="line">
          <small>
            {d.model} · {d.ref} · rev {d.rev}
          </small>
          <span className={"tag " + d.final}>{d.final}</span>
        </div>
      )}
      <Button asChild variant="outline">
        <Link to={"/bank/" + bank}>
          Bank dashboard
          <ChevronRight />
        </Link>
      </Button>
    </Card>
  );
}
function Controls({ close }: { close: () => void }) {
  const { s, act, busy } = useWorkspace();
  const [v, set] = useState(s.control!.inputs);
  return (
    <Modal title="Change payment inputs" onClose={close}>
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await act({ op: "prepare", inputs: v })) close();
        }}
      >
        <label>
          Amount in rupees
          <Input
            type="number"
            step={1}
            min={1}
            max={100000}
            required
            value={v.amount || ""}
            onChange={(e) => set({ ...v, amount: Number(e.target.value) })}
          />
        </label>
        <label>
          Policy
          <select
            disabled={v.kind === "offline"}
            value={v.mode}
            onChange={(e) => set({ ...v, mode: +e.target.value })}
          >
            {modes.map((m, i) => (
              <option key={m} value={i}>
                V{i} · {m}
              </option>
            ))}
          </select>
        </label>
        {(["device", "location"] as const).map((k) => (
          <label key={k}>
            {k === "device" ? "Device" : "Location"}
            <select
              value={v[k]}
              onChange={(e) => set({ ...v, [k]: +e.target.value })}
            >
              <option value={0}>Familiar</option>
              <option value={1}>Changed</option>
              <option value={-1}>Unknown</option>
            </select>
          </label>
        ))}
        <label>
          Other pending attempts in the last minute
          <Input
            type="number"
            min="0"
            max="6"
            required
            value={v.burst}
            onChange={(e) => set({ ...v, burst: +e.target.value })}
          />
        </label>
        <Button disabled={busy}>Prepare payment</Button>
      </form>
    </Modal>
  );
}
export function Live() {
  const { s, act, busy } = useWorkspace(),
    k = s.control!,
    u = s.customer!,
    d = s.banks![k.owner]!.decisions.at(-1);
  const [inputs, setInputs] = useState(false),
    [play, setPlay] = useState(false);
  useEffect(() => {
    if (!play || busy || u.phase !== "history") return;
    const t = setTimeout(() => act({ op: "next" }), 750);
    return () => clearTimeout(t);
  }, [play, busy, s.version, u.phase]);
  const kind = k.inputs.kind;
  const change = (kind: Scenario["kind"]) =>
    act({
      op: "prepare",
      inputs: {
        ...defaults,
        kind,
        mode: kind === "offline" ? 0 : 3,
        amount: kind === "merchant" ? 19600 : 5000,
      },
    });
  const trace = () => {
    const a = document.createElement("a");
    a.download = "Sentrix-run-" + s.run + ".json";
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify({ synthetic: true, ...s }, null, 2)], {
        type: "application/json",
      }),
    );
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  return (
    <div className="stack">
      <div className="line flex-wrap gap-3">
        <div className="tabs">
          {(Object.keys(scenarios) as Scenario["kind"][]).map((t) => (
            <button
              key={t}
              aria-pressed={kind === t}
              disabled={busy}
              onClick={() => change(t)}
            >
              {scenarios[t]}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setInputs(true)}>
            <SlidersHorizontal />
            Inputs
          </Button>
          <Button
            aria-label="Reset payment"
            size="icon"
            variant="outline"
            disabled={busy}
            onClick={() => act({ op: "prepare", inputs: k.inputs })}
          >
            <RotateCcw />
          </Button>
          {u.phase === "history" ? (
            <>
              <Button onClick={() => setPlay(!play)}>
                {play ? "Pause" : "Resume"}
              </Button>
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => act({ op: "finish" })}
              >
                Skip
              </Button>
            </>
          ) : (
            <Button
              disabled={busy}
              onClick={() => {
                setPlay(true);
                act({ op: "prepare", inputs: k.inputs, step: true });
              }}
            >
              <Play />
              Replay history
            </Button>
          )}
        </div>
      </div>
      <div className="cue">
        <div className="flex items-center gap-3">
          <div className="cue-icon">
            <ShieldCheck />
          </div>
          <div>
            <strong>
              {kind === "merchant"
                ? "A regular supplier settlement"
                : kind === "offline"
                  ? "Local scoring during a CFIS outage"
                  : "A student is expecting a refund"}
            </strong>
            <p>
              {u.phase === "history"
                ? "Replaying posted transfers · " + k.cursor + " of " + k.total
                : u.phase === "ask"
                  ? "Choose “Receive a refund” to test an intent mismatch."
                  : u.phase === "ready"
                    ? kind === "late"
                      ? "Send the payment before the network evidence arrives."
                      : "Start the outgoing payment on the UPI screen."
                    : s.banks!.B?.decisions.at(-1)?.ref === "P-205"
                      ? "Check Bank B’s decision on the onward debit."
                      : "Open the bank dashboard to inspect the decision."}
            </p>
          </div>
        </div>
        <div className="text-right">
          <b>{stamp(k.clock)} IST</b>
          <small className="block">Replay clock</small>
        </div>
      </div>
      <div className="three">
        <CustomerCard />
        <Trace bank={k.owner} d={d} />
        <NetworkCard compact />
      </div>
      <Card className="panel">
        <div className="line flex-wrap gap-2">
          <h3>
            <Clock3 />
            Event log
          </h3>
          <div className="flex flex-wrap gap-2">
            {s.network!.registry.some(
              (x) => x.target === "X" && x.category === "confirm",
            ) && (
              <Button size="sm" onClick={() => act({ op: "follow" })}>
                Test reviewed payee
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={trace}>
              <Download />
              Export trace
            </Button>
          </div>
        </div>
        <div className="max-h-48 overflow-auto">
          {k.log
            .slice()
            .reverse()
            .map((line, i) => (
              <div className="log" key={i}>
                <span>{String(k.log.length - i).padStart(2, "0")}</span>
                {line}
              </div>
            ))}
        </div>
      </Card>
      {inputs && <Controls close={() => setInputs(false)} />}
    </div>
  );
}
export function Explanation({ p, title }: { p: Prediction; title: string }) {
  const max = Math.max(
    0.001,
    ...p.contributions.map((c) => Math.abs(c.effect)),
  );
  return (
    <Card className="panel">
      <div className="line">
        <h3>{title}</h3>
        <strong>{p.score} / 100</strong>
      </div>
      <p>Tree SHAP contributions to the raw model margin</p>
      {p.contributions.slice(0, 7).map((c) => (
        <div key={c.name} className="contrib">
          <span>{c.name}</span>
          <div className="meter">
            <i
              style={{
                width: (Math.abs(c.effect) * 49) / max + "%",
                background: c.effect > 0 ? "#d97706" : "#0d9488",
                ...(c.effect > 0 ? { left: "50%" } : { right: "50%" }),
              }}
            />
          </div>
          <code>{c.effect.toFixed(3)}</code>
        </div>
      ))}
      <small>
        Isolation Forest {p.anomaly.toFixed(3)} · Logistic baseline{" "}
        {(p.baseline * 100).toFixed(1)}%
      </small>
    </Card>
  );
}
function ExplorerModal({ bank, close }: { bank: Bank; close: () => void }) {
  const [page, set] = useState(0),
    [mode, policy] = useState(3);
  const { s } = useWorkspace();
  const { data, isError } = useQuery({
    queryKey: ["explore", s.run, bank, mode, page],
    queryFn: () =>
      get<Explorer>(
        "/explore?bank=" + bank + "&mode=" + mode + "&page=" + page,
      ),
  });
  return (
    <Modal wide title={"Bank " + bank + " · Payment explorer"} onClose={close}>
      <div className="line flex-wrap gap-3">
        <div className="tabs">
          {modes.map((m, i) => (
            <button aria-pressed={mode === i} onClick={() => policy(i)} key={m}>
              V{i}
            </button>
          ))}
        </div>
        <small>
          Days 76–90 · {data?.total.toLocaleString("en-IN")} held-out requests
        </small>
      </div>
      {data ? (
        <>
          <div className="stack">
            {data.rows.map((r) => (
              <details key={r.ref}>
                <summary className="line">
                  <b>
                    P-{r.ref} · {money(r.amount)}
                  </b>
                  <span>
                    T {r.T.score} · M {r.M.score}
                  </span>
                  <span className={"tag " + r.final}>{r.outcome}</span>
                </summary>
                <p>
                  Day {r.day} · {r.reasons.join(" · ")}
                </p>
                <div className="duo">
                  <Explanation p={r.T} title="Payment" />
                  <Explanation p={r.M} title="Account" />
                </div>
              </details>
            ))}
          </div>
          <div className="line">
            <Button
              variant="outline"
              disabled={!page}
              onClick={() => set(page - 1)}
            >
              Previous
            </Button>
            Page {page + 1}
            <Button
              disabled={(page + 1) * 20 >= data.total}
              onClick={() => set(page + 1)}
            >
              Next
            </Button>
          </div>
        </>
      ) : (
        <p>{isError ? "Cannot load requests." : "Scoring requests…"}</p>
      )}
    </Modal>
  );
}
export function BankScreen({ bank }: { bank: Bank }) {
  const { s, act, busy } = useWorkspace(),
    b = s.banks![bank]!,
    d = b.decisions.at(-1);
  const [explore, show] = useState(false),
    [review, open] = useState<"T" | "M" | null>(null);
  const paymentCase =
    d &&
    (d.outcome === "Stopped" || d.outcome === "Verify" || b.reported || b.late);
  const accountCase = b.profile && b.profile.M.score >= 80;
  return (
    <div className="stack">
      <div className="line flex-wrap gap-2">
        {s.role === "host" ? (
          <div className="tabs">
            {banks.map((code) => (
              <Link
                key={code}
                aria-current={bank === code ? "page" : undefined}
                to={"/bank/" + code}
              >
                Bank {code}
              </Link>
            ))}
          </div>
        ) : (
          <b>Bank {bank}</b>
        )}
        <Button variant="outline" onClick={() => show(true)}>
          <Search />
          Explore payments
        </Button>
      </div>
      <div className="duo">
        <Trace d={d} bank={bank} />
        <Card className="panel">
          <h3>
            <Landmark />
            Investigation queue
          </h3>
          {!paymentCase && !accountCase && !b.referral && (
            <p>There are no alerts for this bank in the current run.</p>
          )}
          {paymentCase && (
            <div className="case">
              <div>
                <b>
                  {d.ref} · {money(d.amount)}
                </b>
                <p>
                  {b.reported
                    ? "Customer report"
                    : b.late
                      ? "Late shared warning"
                      : d.outcome}
                </p>
              </div>
              <Button size="sm" onClick={() => open("T")}>
                Review payment
              </Button>
            </div>
          )}
          {accountCase && (
            <div className="case">
              <div>
                <b>Account X · M {b.profile!.M.score}</b>
                <p>Forwarding activity</p>
              </div>
              <Button
                size="sm"
                disabled={b.canReview === false}
                onClick={() => open("M")}
              >
                Review account
              </Button>
            </div>
          )}
          {b.referral && <p>Bank B review · {b.referral}</p>}
          {b.referral === "Requested" && bank === "B" && (
            <Button onClick={() => act({ op: "ack" })}>
              Acknowledge referral
            </Button>
          )}
          {paymentCase && bank === "A" && !b.referral && b.sharing && (
            <Button variant="outline" onClick={() => act({ op: "refer" })}>
              Refer to Bank B<ArrowRight />
            </Button>
          )}
          {b.reviews
            .slice()
            .reverse()
            .map((r, i) => (
              <div className="notice" key={i}>
                <b>
                  {r.task} · {r.finding} · v{r.version}
                </b>
                <div>{r.reason}</div>
                <small>
                  {r.actor} · {new Date(r.time).toLocaleString()}
                </small>
              </div>
            ))}
        </Card>
      </div>
      {d && (
        <Card className="panel">
          <h3>Transaction X-ray · {d.ref}</h3>
          <div className="stats">
            {[
              ["Payment", money(d.amount)],
              ["30-day median", d.median ? money(d.median) : "Cold start"],
              ["Local computation", d.ms + " ms"],
              ["Release", d.model + " · " + d.policy],
            ].map(([t, n]) => (
              <div key={t}>
                <small>{t}</small>
                <b>{n}</b>
              </div>
            ))}
          </div>
          {b.decisions.map((x) => (
            <div key={x.rev} className="notice">
              Revision {x.rev} · {x.reasons.join(" → ")} · <b>{x.outcome}</b>
            </div>
          ))}
        </Card>
      )}
      <div className="duo">
        {d && <Explanation title="Payment risk · T" p={d.T} />}
        {(b.profile || d) && (
          <Explanation
            title={b.profile ? "Account X · M" : "Payer account · M"}
            p={b.profile?.M || d!.M}
          />
        )}
      </div>
      <Card className="panel">
        <h3>Bank {bank} · Posted ledger</h3>
        <Ledger edges={b.ledger} />
      </Card>
      {explore && <ExplorerModal bank={bank} close={() => show(false)} />}
      {review && (
        <Modal
          title={review === "M" ? "Review account X" : "Review " + d?.ref}
          onClose={() => open(null)}
        >
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              if (
                await act({
                  op: "review",
                  bank,
                  task: review,
                  finding: data.get("finding") as "open" | "confirm" | "clear",
                  reason: String(data.get("reason")),
                })
              )
                open(null);
            }}
          >
            <label>
              Finding
              <select name="finding">
                <option value="open">Leave unresolved</option>
                <option value="confirm">
                  {review === "M"
                    ? "Confirm mule interval"
                    : "Confirm attempted scam"}
                </option>
                <option value="clear">Clear alert</option>
              </select>
            </label>
            <label>
              Evidence
              <textarea
                name="reason"
                required
                minLength={3}
                maxLength={500}
                placeholder="Use fictional evidence only"
              />
            </label>
            <Button disabled={busy}>Save review</Button>
          </form>
        </Modal>
      )}
    </div>
  );
}
