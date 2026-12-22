import { useRef, useEffect, useState } from "react";
import cytoscape from "cytoscape";

import { type Network } from "../shared/domain";
import { money, stamp } from "./client";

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
