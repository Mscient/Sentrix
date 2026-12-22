import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Pause, Play, RotateCcw } from "lucide-react";
import { type Batch, modes } from "../shared/domain";
import { get, money, useWorkspace } from "./client";
import { Card, Button } from "./components/ui";

export default function Scale() {
  const { s } = useWorkspace();
  const [n, set] = useState(0),
    [speed, rate] = useState(100),
    [playing, run] = useState(false);
  const { data, isError, refetch } = useQuery({
    queryKey: ["batch", s.control?.model],
    queryFn: () => get<Batch>("/batch"),
    staleTime: Infinity,
  });
  const max = data?.rows.length || 0;
  useEffect(() => {
    if (!playing || !max) return;
    let i = n;
    const id = setInterval(() => {
      i = Math.min(max, i + speed / 5);
      set(i);
      if (i >= max) run(false);
    }, 200);
    return () => clearInterval(id);
  }, [playing, max, speed]);
  const counts = useMemo(() => {
    const sums = modes.map(() => ({ flag: 0, ask: 0, stop: 0 }));
    for (const row of data?.rows.slice(0, n) || [])
      row.actions.forEach((a, i) => {
        if (a !== "Posted") sums[i].flag++;
        if (a === "Ask") sums[i].ask++;
        if (a === "Stopped") sums[i].stop++;
      });
    return sums;
  }, [data, n]);
  if (!data)
    return (
      <Card className="panel">
        {isError ? (
          <Button onClick={() => refetch()}>Retry batch</Button>
        ) : (
          <p>Scoring the held-out requests at all three banks…</p>
        )}
      </Card>
    );
  return (
    <div className="stack">
      <Card className="panel">
        <div className="line flex-wrap">
          <h3>Three-bank playback · {data.model}</h3>
          <div className="flex flex-wrap gap-2">
            <select
              aria-label="Playback speed"
              className="w-auto!"
              value={speed}
              onChange={(e) => rate(+e.target.value)}
            >
              {[25, 100, 500, 2000].map((x) => (
                <option key={x} value={x}>
                  {x} requests/s
                </option>
              ))}
            </select>
            <Button
              onClick={() => {
                if (n === max) set(0);
                run(!playing);
              }}
            >
              {playing ? <Pause /> : <Play />}
              {playing ? "Pause" : n && n !== max ? "Resume" : "Play"}
            </Button>
            <Button
              aria-label="Reset playback"
              variant="outline"
              onClick={() => {
                run(false);
                set(0);
              }}
            >
              <RotateCcw />
            </Button>
          </div>
        </div>
        <p>
          Real model scores on synthetic requests, ordered by simulated time.
          Playback speed is a display setting. Each policy sees the same
          history. No answers are assumed and no payments are posted.
        </p>
        <input
          aria-label="Payment position"
          type="range"
          min="0"
          max={max}
          value={n}
          className="w-full accent-teal-700"
          onChange={(e) => {
            run(false);
            set(+e.target.value);
          }}
        />
        <div className="line">
          <strong>
            {n.toLocaleString("en-IN")} / {max.toLocaleString("en-IN")} requests
          </strong>
          <small>Whole batch · {data.ms} ms</small>
        </div>
        <div className="stats">
          {counts.map((c, i) => (
            <div key={i}>
              <small>
                V{i} · {modes[i]}
              </small>
              <b>{c.flag} flags</b>
              <small>
                {c.ask} prompts · {c.stop} immediate stops
              </small>
            </div>
          ))}
        </div>
      </Card>
      <Card className="panel">
        <h3>Latest requests</h3>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                {[
                  "Bank",
                  "Request",
                  "Day",
                  "Amount",
                  "T",
                  "M",
                  "V0",
                  "V1",
                  "V2",
                  "V3",
                ].map((v) => (
                  <th key={v}>{v}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.rows
                .slice(Math.max(0, n - 16), n)
                .reverse()
                .map((r) => (
                  <tr key={r.ref}>
                    <td>{r.bank}</td>
                    <td>P-{r.ref}</td>
                    <td>{Math.floor(r.t / 86400000) + 1}</td>
                    <td>{money(r.amount)}</td>
                    <td>{r.T}</td>
                    <td>{r.M}</td>
                    {r.actions.map((v, i) => (
                      <td key={i}>{v === "Posted" ? "Proceed" : v}</td>
                    ))}
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        {n === 0 && (
          <p>
            Press Play or move the slider to inspect any part of the replay.
          </p>
        )}
      </Card>
    </div>
  );
}
