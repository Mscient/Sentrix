import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  Cell,
} from "recharts";
import {
  GitBranch,
  KeyRound,
  Monitor,
  UserPlus,
  History,
  RefreshCw,
} from "lucide-react";
import { type Report, type Admin, roles, banks, modes } from "../shared/domain";
import { Card, Button, Modal } from "./components/ui";
import { api, get, pct, useWorkspace, message } from "./client";
export function Scorecard() {
  const { data: r, isError } = useQuery({
    queryKey: ["benchmark"],
    queryFn: () => get<Report>("/benchmark"),
    staleTime: Infinity,
  });
  const [choice, select] = useState("");
  if (!r)
    return (
      <p>
        {isError ? "Benchmark unavailable." : "Opening the frozen benchmark…"}
      </p>
    );
  const set = choice || r.selected,
    low = set === "lower";
  const g = low ? r.lowerPrevalence.generator : r.generator,
    t = low ? r.lowerPrevalence.tests : r.tests[set];
  const data = t.variants.map((v, i) => ({
    ...v,
    name: "V" + i + " · " + modes[i],
  }));
  const first = data[0],
    last = data[3];
  return (
    <div className="stack">
      <div className="line flex-wrap gap-2">
        <div className="tabs">
          {["v1", "v2", "lower"].map((key) => (
            <button
              key={key}
              aria-pressed={set === key}
              onClick={() => select(key)}
            >
              {key === "lower" ? "Lower prevalence" : key}
            </button>
          ))}
        </div>
        <small>
          Seed {g.seed} · {low ? r.selected : set} · Test days 76–90
        </small>
      </div>
      <Card className="panel">
        <div className="stats">
          {[
            ["Attempts", g.attempts],
            ["Held-out payments", first.n],
            ["Fraud attempts", first.frauds],
            ["Additional flags on fraud", last.detected - first.detected],
          ].map(([title, value]) => (
            <div key={title}>
              <small>{title}</small>
              <b>{value.toLocaleString("en-IN")}</b>
            </div>
          ))}
        </div>
      </Card>
      <div className="duo">
        <Card className="panel">
          <h3>Fraud found at fixed review capacity</h3>
          <p>10 reviews per bank per day · {first.budget} total</p>
          <div className="h-60 min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data}
                margin={{ top: 8, right: 4, left: -20, bottom: 6 }}
              >
                <CartesianGrid vertical={false} strokeDasharray="3 4" />
                <XAxis dataKey="name" tickFormatter={(s) => s.slice(0, 2)} />
                <YAxis />
                <Tooltip />
                <Bar
                  dataKey="topDetected"
                  name="Fraud found"
                  radius={[7, 7, 0, 0]}
                >
                  {data.map((v, i) => (
                    <Cell
                      key={v.name}
                      fill={["#a4b6c8", "#7798af", "#298d88", "#086758"][i]}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card className="panel">
          <h3>Customer impact · V3</h3>
          <div className="big">
            {last.prompts.toLocaleString("en-IN")} prompts
          </div>
          <p>
            {last.genuinePrompts} went to genuine customers. The active policy
            flagged {last.alerts} attempts, of which{" "}
            {last.alerts - last.detected} were false alerts.
          </p>
          <div className="notice">
            The simulator flagged {last.detected} of {last.frauds} fraud
            attempts. Verification and stopping both count as flags. These
            numbers cannot establish money saved.
          </div>
          <small>
            Fixed synthetic reference history ·{" "}
            {g.accounts.toLocaleString("en-IN")} accounts · {g.days} days
          </small>
        </Card>
      </div>
      <Card className="panel">
        <h3>Detection by policy</h3>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                {[
                  "Policy",
                  "Flagged fraud",
                  "Precision",
                  "Recall",
                  "High-risk fraud",
                  "Missed",
                  "False / 10k",
                  "Avg. precision",
                  "₹ recall",
                ].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.map((v) => (
                <tr key={v.name}>
                  <td>{v.name}</td>
                  <td>{v.detected}</td>
                  <td>{pct(v.precision)}</td>
                  <td>{pct(v.recall)}</td>
                  <td>{v.stoppedFrauds}</td>
                  <td>{v.missed}</td>
                  <td>{v.falsePer10k}</td>
                  <td>{pct(v.ap)}</td>
                  <td>{pct(v.weightedRecall)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <Card className="panel">
        <h3>Model comparison · Average precision</h3>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Bank</th>
                <th>Task</th>
                <th>Test examples</th>
                <th>XGBoost</th>
                <th>Logistic regression</th>
              </tr>
            </thead>
            <tbody>
              {banks.flatMap((b) =>
                (["T", "M"] as const).map((task) => {
                  const row = t.tasks[b][task];
                  return (
                    <tr key={b + task}>
                      <td>{b}</td>
                      <td>{task}</td>
                      <td>{row.test}</td>
                      <td>{pct(row.xgbAP)}</td>
                      <td>{pct(row.logisticAP)}</td>
                    </tr>
                  );
                }),
              )}
            </tbody>
          </table>
        </div>
      </Card>
      <Card className="panel">
        <h3>Account review · Five slots per bank per day</h3>
        {banks.map((b) => (
          <div className="line" key={b}>
            <b>Bank {b}</b>
            <p>
              {t.accounts[b].found} / {t.accounts[b].distinct} distinct mules ·{" "}
              {t.accounts[b].merchantFalse} merchant false alerts
            </p>
          </div>
        ))}
      </Card>
    </div>
  );
}
export function Management({ access = false }: { access?: boolean }) {
  const { s, act, busy } = useWorkspace();
  const { data, isError, refetch } = useQuery({
    queryKey: ["admin"],
    queryFn: () => get<Admin>("/admin"),
  });
  const [links, set] = useState<Record<string, string>>({}),
    [error, fail] = useState(""),
    [target, select] = useState("");
  const [changingSeats, setChangingSeats] = useState(false);
  const updateSeats = async (targets: string[], revoke = false) => {
    if (changingSeats || !targets.length) return;
    setChangingSeats(true);
    fail("");
    try {
      for (const role of targets) {
        const { data } = await api.post("/seats", { role, revoke });
        set((old) => ({
          ...old,
          [role]: revoke ? "" : location.origin + "/live#join/" + data.invite,
        }));
      }
    } catch (e) {
      fail(message(e));
    } finally {
      // The next action must use the seats after this operation, including
      // any invitations already created if a later request failed.
      const result = await refetch();
      if (result.isError) fail("Reload to check which screens are connected.");
      setChangingSeats(false);
    }
  };
  if (!data)
    return (
      <p>{isError ? "Administration unavailable" : "Loading controls…"}</p>
    );
  const active = data.releases.find((r) => r.name === s.active)!;
  const training = ["pending", "running"].includes(data.job?.status || "");
  return (
    <div className="stack">
      {access ? (
        <>
          <Card className="panel">
            <div className="line flex-wrap gap-3">
              <h3>
                <Monitor />
                Connect screens
              </h3>
              <Button
                disabled={changingSeats}
                onClick={() =>
                  updateSeats(
                    ["customer", "bankA", "cfis"].filter(
                      (r) => !data.seats.some((x) => x.role === r),
                    ),
                  )
                }
              >
                <UserPlus />
                Create missing links
              </Button>
            </div>
            <p>
              Open each link on this computer in a separate tab. An unused link
              lasts ten minutes. It grants one role for up to two hours.
            </p>
            {roles.map((r) => {
              const current = data.seats.find((x) => x.role === r);
              return (
                <div className="case flex-wrap" key={r}>
                  <b>
                    {r === "customer"
                      ? "User UPI"
                      : r === "cfis"
                        ? "CFIS dashboard"
                        : "Bank " + r.at(-1)}
                  </b>
                  <div className="flex flex-wrap items-center gap-2">
                    {current ? (
                      <>
                        <small>
                          {current.claimed ? "Connected" : "Awaiting claim"}
                        </small>
                        {links[r] && !current.claimed && (
                          <>
                            <Button size="sm" variant="outline" asChild>
                              <a
                                target="_blank"
                                rel="noopener noreferrer"
                                href={links[r]}
                              >
                                Open screen
                              </a>
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={async () => {
                                try {
                                  await navigator.clipboard.writeText(links[r]);
                                  fail("Link copied");
                                } catch {
                                  fail("Use Open screen in a new tab.");
                                }
                              }}
                            >
                              Copy link
                            </Button>
                          </>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={changingSeats}
                          onClick={() => updateSeats([r], true)}
                        >
                          Revoke
                        </Button>
                      </>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={changingSeats}
                        onClick={() => updateSeats([r])}
                      >
                        <KeyRound />
                        Create link
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
            {error && <p>{error}</p>}
          </Card>
        </>
      ) : (
        <>
          <Card className="panel">
            <div className="line flex-wrap gap-2">
              <h3>
                <GitBranch />
                Release history
              </h3>
              <Button
                disabled={busy || training}
                onClick={() => act({ op: "train" })}
              >
                <RefreshCw />
                {training ? "Training…" : "Train candidate"}
              </Button>
            </div>
            <p>
              Resolve an investigation first. Training uses the latest confirmed
              or cleared review for each task. The selected bundle applies to
              the next run.
            </p>
            {data.job && (
              <div className="notice">
                {data.job.status} · {data.job.message}
              </div>
            )}
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th>Model</th>
                    <th>Mean validation AP</th>
                    <th>Review examples</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {data.releases.map((r) => {
                    const current = r.name === s.active,
                      prev = r.name === s.previous,
                      allowed = prev || r.score >= active.score;
                    return (
                      <tr key={r.name}>
                        <td>{r.name}</td>
                        <td>{r.score.toFixed(5)}</td>
                        <td>
                          {Object.values(r.fit).reduce(
                            (n, a) => n + a.T.extraReviews + a.M.extraReviews,
                            0,
                          )}
                        </td>
                        <td>
                          {current
                            ? "Active"
                            : prev
                              ? "Previous"
                              : allowed
                                ? "Eligible"
                                : "Below active"}
                        </td>
                        <td>
                          {!current && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={!allowed}
                              onClick={() => select(r.name)}
                            >
                              {prev ? "Roll back" : "Activate"}
                            </Button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
          <Card className="panel">
            <h3>Training support</h3>
            <p>
              Calibration days 51–60 · Validation days 61–75 · Held-out days
              76–90
            </p>
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    {[
                      "Release",
                      "Bank",
                      "Task",
                      "Examples",
                      "Positive",
                      "Calibration",
                      "Validation AP",
                    ].map((h) => (
                      <th key={h}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.releases.flatMap((r) =>
                    banks.flatMap((b) =>
                      (["T", "M"] as const).map((task) => {
                        const a = r.fit[b][task];
                        return (
                          <tr key={r.name + b + task}>
                            <td>{r.name}</td>
                            <td>{b}</td>
                            <td>{task}</td>
                            <td>{a.fit}</td>
                            <td>{a.positives}</td>
                            <td>{a.calibration}</td>
                            <td>{pct(a.validationAP)}</td>
                          </tr>
                        );
                      }),
                    ),
                  )}
                </tbody>
              </table>
            </div>
          </Card>
          {target && (
            <Modal title={"Switch to " + target} onClose={() => select("")}>
              <form
                className="stack"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (
                    await act({
                      op: "release",
                      name: target,
                      reason: String(
                        new FormData(e.currentTarget).get("reason"),
                      ),
                    })
                  )
                    select("");
                }}
              >
                <label>
                  Reason
                  <textarea
                    required
                    minLength={3}
                    maxLength={500}
                    name="reason"
                  />
                </label>
                <Button disabled={busy}>Confirm switch</Button>
              </form>
            </Modal>
          )}
        </>
      )}
      <Card className="panel">
        <h3>
          <History />
          Recent activity
        </h3>
        <div className="scroll max-h-96">
          <table>
            <thead>
              <tr>
                <th>Time</th>
                <th>Run</th>
                <th>Role</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {data.audit.map((a) => (
                <tr key={a.id}>
                  <td>{new Date(a.at).toLocaleString("en-IN")}</td>
                  <td>{a.run}</td>
                  <td>{a.role}</td>
                  <td>{a.verb}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
