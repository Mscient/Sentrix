import { useEffect } from "react";
import { createRoot } from "react-dom/client";
import { matchPath } from "react-router-dom";

// Existing bookmarks and invitations resolve to the same hash routes as the
// original sidebar. A direct bank URL may specify the initial bank for a host.
const aliases: Record<string, string> = {
  live: "present",
  scale: "network",
  access: "guide",
  "case-queue": "queue",
  "decision-trail": "trail",
  "account-review": "account",
  "payment-replay": "replay",
  "model-releases": "models",
  "scale-lab": "network",
};
const bank = matchPath(
  "/bank/:code",
  location.pathname,
)?.params.code?.toUpperCase();
const slug = location.pathname.split("/")[1].toLowerCase();
const initialBank = bank && /^[ABC]$/.test(bank) ? bank : null;
if (slug && (!initialBank || sessionStorage.getItem("sx"))) {
  const target = initialBank ? "bank" : aliases[slug] || slug;
  history.replaceState(null, "", "/" + (location.hash || "#" + target));
}

function App() {
  useEffect(() => {
    const node = document.getElementById("app")!;
    if (initialBank) node.dataset.initialBank = initialBank;
    void import("./guided/boot.js").catch(() => {
      node.textContent = "Unable to load UPI Guard. Refresh this tab to retry.";
    });
  }, []);
  return (
    <>
      <div id="app" />
      <dialog id="sheet" aria-labelledby="dialog-title" />
      <div id="toast" role="status" />
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
