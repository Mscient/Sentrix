import { useEffect } from "react";
import { createRoot } from "react-dom/client";

// Keep the original guided styles and the trained React workspace in separate
// documents. Switching workspaces reuses the tab's existing Sentrix session.
function GuidedWorkspace() {
  useEffect(() => {
    void import("./guided/boot.js").catch(() => {
      const node = document.getElementById("app")!;
      node.textContent = "Unable to load UPI Guard. Refresh this tab to retry.";
    });
  }, []);
  return (
    <>
      <link rel="stylesheet" href="/first/style.css" />
      <link rel="stylesheet" href="/desk.css" />
      <div id="app" />
      <dialog id="sheet" aria-labelledby="dialog-title" />
      <div id="toast" role="status" />
    </>
  );
}

if (location.pathname === "/") {
  createRoot(document.getElementById("root")!).render(<GuidedWorkspace />);
} else {
  void import("./main");
}
