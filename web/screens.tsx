import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, Button, Input } from "./components/ui";
import {
  type Bank,
  type Prediction,
  type Explorer,
  modes,
} from "../shared/domain";
import { money, get, useWorkspace } from "./client";
export function Controls({ close }: { close: () => void }) {
  const { s, act, busy } = useWorkspace();
  const [v, set] = useState(s.control!.inputs);
  return (
    <>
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
    </>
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
export function ExplorerModal({ bank }: { bank: Bank }) {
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
    <div className="stack">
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
    </div>
  );
}
export function Evidence({ bank }: { bank: Bank }) {
  const { s } = useWorkspace(),
    b = s.banks![bank]!,
    d = b.decisions.at(-1);
  return (
    <div className="stack">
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
      {b.reviews.map((r) => (
        <div className="notice" key={r.task + r.version}>
          {r.task} · v{r.version} · {r.finding} · {r.reason}
        </div>
      ))}
    </div>
  );
}
