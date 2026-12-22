import { useRef, useEffect, useState } from "react";
import cytoscape from "cytoscape";
import { Waypoints, Undo2 } from "lucide-react";
import { type Network, type Edge } from "../shared/domain";
import { useWorkspace, money, stamp } from "./client";
import { Card, Button, Modal } from "./components/ui";
export function Graph({ net }: { net: Network }) {
  const ref = useRef<HTMLDivElement>(null);
  const [detail, show] = useState("");
  useEffect(() => {
    show("");
    if (!ref.current || !net.edges.length) return;
    const nodes = Array.from(new Set(net.edges.flatMap((e) => [e.from, e.to])));
    const cy = cytoscape({
      container: ref.current,
      layout: { name: "preset" },
      autoungrabify: true,
      userZoomingEnabled: false,
      userPanningEnabled: false,
      elements: [
        ...nodes.map((id) => {
          const i = Number(id.slice(1)),
            person = id.startsWith("P");
          return {
            data: {
              id,
              color: person ? "#dce8f4" : id === "Y" ? "#0e796c" : "#fbdfac",
              text: id === "Y" ? "#fff" : "#162b40",
              size: person ? 28 : 44,
            },
            position: person
              ? {
                  x: 26,
                  y:
                    i === 8
                      ? 149
                      : i <= 4
                        ? 20 + (i - 1) * 36
                        : 190 + (i - 5) * 36,
                }
              : {
                  x: id === "Y" ? 305 : 156,
                  y: id === "Y" ? 142 : id === "X" ? 76 : 226,
                },
          };
        }),
        ...net.edges.map((e) => ({
          data: {
            id: e.ref,
            source: e.from,
            target: e.to,
            amount: money(e.amount),
            color: e.from.startsWith("P") ? "#a1b4c7" : "#067e70",
          },
        })),
      ],
      style: [
        {
          selector: "node",
          style: {
            label: "data(id)",
            "background-color": "data(color)",
            color: "data(text)",
            width: "data(size)",
            height: "data(size)",
            "text-valign": "center",
            "font-size": 12,
            "font-weight": 600,
            "font-family": "Inter Variable, sans-serif",
          },
        },
        {
          selector: "edge",
          style: {
            "curve-style": "bezier",
            "line-color": "data(color)",
            "target-arrow-color": "data(color)",
            "target-arrow-shape": "triangle",
            "arrow-scale": 0.8,
            width: 1.7,
          },
        },
        {
          selector: 'edge[source = "X"], edge[source = "Z"]',
          style: {
            label: "data(amount)",
            "font-size": 11,
            "text-background-color": "#f8fafc",
            "text-background-opacity": 1,
            "text-background-padding": "3px",
            color: "#155d58",
            width: 2.6,
          },
        },
      ],
    });
    const resize = () => {
      cy.resize();
      cy.fit(undefined, 14);
    };
    cy.on("tap", "edge", (e) => {
      const d = e.target.data();
      show(d.source + " → " + d.target + " · " + d.amount);
    });
    cy.on("tap", "node", (e) => {
      const n = e.target;
      show(n.id() + " · " + n.connectedEdges().length + " transfers");
    });
    const observer = new ResizeObserver(resize);
    observer.observe(ref.current);
    resize();
    return () => {
      observer.disconnect();
      cy.destroy();
    };
  }, [net.edges]);
  return (
    <div>
      <div
        className="graph"
        ref={ref}
        role="img"
        aria-label={"Posted transfer graph with " + net.edges.length + " edges"}
      >
        {!net.edges.length &&
          (net.online ? "Waiting for posted transfers" : "CFIS is off")}
      </div>
      <p className="caption">
        {detail || "Select a token or arrow to inspect it."}
      </p>
    </div>
  );
}
export function Ledger({ edges }: { edges: Edge[] }) {
  return (
    <div className="scroll">
      <table>
        <thead>
          <tr>
            <th>Reference</th>
            <th>Time</th>
            <th>Sender</th>
            <th>Recipient</th>
            <th>Posted</th>
          </tr>
        </thead>
        <tbody>
          {edges.map((e) => (
            <tr key={e.ref}>
              <td>{e.ref}</td>
              <td>{stamp(e.t)}</td>
              <td>
                {e.from} · Bank {e.a}
              </td>
              <td>
                {e.to} · Bank {e.b}
              </td>
              <td>{money(e.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {!edges.length && <p>No postings.</p>}
    </div>
  );
}
export function NetworkCard({ compact = false }: { compact?: boolean }) {
  const { s, act, busy } = useWorkspace(),
    net = s.network!,
    p = net.pattern;
  const [open, set] = useState(false);
  const expired =
    !!p &&
    (net.edges.some((e) => e.t >= p.expires) || (net.clock ?? 0) >= p.expires);
  return (
    <Card className="panel">
      <div className="line">
        <h3>
          <Waypoints />
          CFIS network
        </h3>
        <span className="tag">{net.edges.length} posted</span>
      </div>
      <Graph net={net} />
      {p ? (
        <>
          <div className="line">
            <b>
              {p.id} · v{p.version}
            </b>
            <span className="tag caution">
              {p.withdrawn ? "Withdrawn" : expired ? "Expired" : "Provisional"}
            </span>
          </div>
          <p>Two collectors forwarded funds to {p.recipient}.</p>
          {p.paths.map((x) => (
            <div className="line text-sm" key={x.sender}>
              <span>
                {x.sender} · Bank {x.bank} · {x.count} senders
              </span>
              <b>{((100 * x.amount) / x.income).toFixed(0)}% forwarded</b>
            </div>
          ))}
          {!compact && (
            <>
              <small>
                Issued {stamp(p.issued)} · Expires {stamp(p.expires)} IST
              </small>
              {p.withdrawn ? (
                <p>{p.withdrawn}</p>
              ) : (
                !expired && (
                  <Button variant="outline" onClick={() => set(true)}>
                    <Undo2 />
                    Withdraw evidence
                  </Button>
                )
              )}
            </>
          )}
        </>
      ) : (
        <p>
          {net.online
            ? "No shared destination found."
            : "Banks continue scoring with local evidence."}
        </p>
      )}
      {open && (
        <Modal title="Withdraw shared evidence" onClose={() => set(false)}>
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault();
              if (
                await act({
                  op: "withdraw",
                  reason: String(new FormData(e.currentTarget).get("reason")),
                })
              )
                set(false);
            }}
          >
            <textarea
              name="reason"
              required
              minLength={3}
              maxLength={500}
              placeholder="Why is the evidence incorrect?"
            />
            <Button disabled={busy}>Confirm withdrawal</Button>
          </form>
        </Modal>
      )}
    </Card>
  );
}
export function CFIS() {
  const { s } = useWorkspace(),
    n = s.network!;
  return (
    <div className="grid gap-5 xl:grid-cols-[2fr_3fr]">
      <NetworkCard />
      <div className="stack">
        <Card className="panel">
          <h3>Posted transfers</h3>
          <Ledger edges={n.edges} />
        </Card>
        <Card className="panel">
          <h3>Reviewed indicators</h3>
          {n.registry.map((r) => (
            <div key={r.bank + r.task}>
              <b>
                {r.target} · Bank {r.bank} · v{r.version}
              </b>
              <p>
                {r.task === "M" ? "Account interval" : "Payment"} · {r.category}{" "}
                · Expires {new Date(r.expires).toLocaleTimeString()}
              </p>
            </div>
          ))}
          {!n.registry.length && <p>No reviewed indicators for this run.</p>}
        </Card>
      </div>
    </div>
  );
}
