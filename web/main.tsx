import { lazy, Suspense, useState } from "react";
import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import type { Action, Bank, State } from "../shared/domain";
import { Workspace, queries, invalidate } from "./client";
import { Controls, Evidence, ExplorerModal } from "./screens";
import style from "./style.css?inline";

const Scale = lazy(() => import("./scale"));
const Graph = lazy(() =>
  import("./network").then((m) => ({ default: m.Graph })),
);
const Scorecard = lazy(() =>
  import("./analysis").then((m) => ({ default: m.Scorecard })),
);
const Releases = lazy(() =>
  import("./analysis").then((m) => ({ default: m.Management })),
);

type Props = {
  tool:
    | "inputs"
    | "graph"
    | "explain"
    | "explore"
    | "benchmark"
    | "releases"
    | "batch";
  bank: Bank;
  snapshot: State;
  close: () => void;
  submit: (command: Action) => Promise<State | undefined>;
};
function Tool({ tool, bank, snapshot, close, submit }: Props) {
  const [s, setState] = useState(snapshot);
  const [busy, setBusy] = useState(false);
  async function act(command: Action) {
    if (busy) return false;
    setBusy(true);
    try {
      const next = await submit(command);
      if (!next) return false;
      setState(next);
      await invalidate();
      return true;
    } finally {
      setBusy(false);
    }
  }
  const content = () => {
    switch (tool) {
      case "inputs":
        return <Controls close={close} />;
      case "graph":
        return <Graph net={s.network!} />;
      case "explain":
        return <Evidence bank={bank} />;
      case "explore":
        return <ExplorerModal bank={bank} />;
      case "benchmark":
        return <Scorecard />;
      case "batch":
        return <Scale />;
      case "releases":
        return <Releases />;
    }
  };
  return (
    <Workspace.Provider value={{ s, act, busy }}>
      <Suspense fallback={<p>Loading results…</p>}>{content()}</Suspense>
    </Workspace.Provider>
  );
}

// Only the optional detail view uses Tailwind. Its reset must never affect the
// dashboard, the original fonts, or the full-screen network simulator.
export function mountTool(host: HTMLElement, props: Props) {
  const shadow = host.attachShadow({ mode: "open" });
  const root = createRoot(shadow);
  root.render(
    <QueryClientProvider client={queries}>
      <style>{style}</style>
      <Tool {...props} />
    </QueryClientProvider>,
  );
  return () => root.unmount();
}
