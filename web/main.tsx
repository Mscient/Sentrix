import { useEffect, useState, lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import {
  QueryClientProvider,
  useMutation,
  useQuery,
} from "@tanstack/react-query";
import {
  BrowserRouter,
  Link,
  NavLink,
  Navigate,
  Route,
  Routes,
  useLocation,
  useParams,
} from "react-router-dom";
import { io } from "socket.io-client";
import {
  Activity,
  LayoutDashboard,
  Smartphone,
  Landmark,
  Waypoints,
  ChartColumn,
  GitBranch,
  Monitor,
  LogOut,
  ArrowRight,
  Menu,
  KeyRound,
  X,
  ShieldCheck,
} from "lucide-react";
import { type State, type Action, banks } from "../shared/domain";
import {
  queries,
  api,
  get,
  Workspace,
  invalidate,
  message,
  useWorkspace,
} from "./client";
import { Button, Input, Card } from "./components/ui";
import { BankScreen, Live, CustomerCard } from "./screens";
import { CFIS } from "./network";
const Scale = lazy(() => import("./scale"));
const Scorecard = lazy(() =>
  import("./analysis").then((m) => ({ default: m.Scorecard })),
);
const Management = lazy(() =>
  import("./analysis").then((m) => ({ default: m.Management })),
);
import "@fontsource-variable/inter";
import "./style.css";
const invite = location.hash.match(/^#join\/([a-f0-9]{48})$/)?.[1];
if (invite) {
  sessionStorage.removeItem("sx");
  history.replaceState(null, "", "/live");
}
function signOut() {
  sessionStorage.removeItem("sx");
  queries.clear();
  location.replace("/");
}
api.interceptors.response.use(
  (r) => r,
  (e) => {
    if (e.response?.status === 401 && sessionStorage.getItem("sx")) signOut();
    return Promise.reject(e);
  },
);
const Brand = () => (
  <div className="brand">
    <img src="/guard.svg" alt="" width="33" />
    Sentrix
  </div>
);
function SignIn() {
  const [error, setError] = useState(""),
    [busy, set] = useState(false);
  async function login(body: { key: string } | { invite: string }) {
    set(true);
    try {
      const { data } = await api.post("/session", body);
      sessionStorage.setItem("sx", data.token);
      location.reload();
    } catch (e) {
      setError(message(e));
      set(false);
    }
  }
  useEffect(() => {
    if (invite) void login({ invite });
  }, []);
  return (
    <main className="login">
      <Card className="panel login-card">
        <Brand />
        <div>
          <h1>{invite ? "Join a screen" : "Presenter sign-in"}</h1>
          <p>
            {invite
              ? "Claiming your assigned screen…"
              : "Enter the local presenter key from .env.sentrix to open the UPI Guard workspace."}
          </p>
        </div>
        {!invite && (
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              void login({
                key: String(new FormData(e.currentTarget).get("key")),
              });
            }}
          >
            <label>
              Presenter key
              <Input
                name="key"
                type="password"
                required
                autoComplete="current-password"
              />
            </label>
            <Button size="lg" disabled={busy}>
              Open workspace
              <ArrowRight />
            </Button>
          </form>
        )}
        {error && (
          <div className="notice danger" role="alert">
            {error}
            {invite && <a href="/"> Return to sign-in</a>}
          </div>
        )}
        <small>
          <ShieldCheck className="inline size-4" /> Synthetic data only · No
          bank credentials
        </small>
      </Card>
    </main>
  );
}
function BankRoute() {
  const { s } = useWorkspace(),
    code = useParams().bank;
  const b =
    banks.find((b) => b === code && s.banks?.[b]) ||
    banks.find((b) => s.banks?.[b])!;
  return <BankScreen key={b + s.run} bank={b} />;
}
function App() {
  const token = sessionStorage.getItem("sx")!;
  const [connected, online] = useState(false),
    [err, show] = useState(""),
    [menu, open] = useState(false);
  const state = useQuery({
    queryKey: ["state"],
    queryFn: () => get<State>("/state"),
    refetchInterval: connected ? false : 4000,
  });
  const s = state.data;
  const loc = useLocation();
  useEffect(() => open(false), [loc.pathname]);
  useEffect(() => {
    const socket = io({ auth: { token } });
    socket.on("connect", () => {
      online(true);
      void invalidate();
    });
    socket.on("workspace:changed", () => void invalidate());
    socket.on("disconnect", (why) => {
      online(false);
      if (why === "io server disconnect") signOut();
    });
    socket.on("connect_error", () => {
      online(false);
      void invalidate();
    });
    return () => {
      socket.disconnect();
    };
  }, [token]);
  const mutate = useMutation({
    mutationFn: async (command: Action) =>
      (await api.post<State>("/actions", { version: s?.version, command }))
        .data,
    onSuccess: async (data) => {
      queries.setQueryData(["state"], data);
      await invalidate();
    },
  });
  async function act(a: Action) {
    show("");
    try {
      await mutate.mutateAsync(a);
      return true;
    } catch (e) {
      show(message(e));
      await invalidate();
      return false;
    }
  }
  useEffect(() => {
    if (err) {
      const id = setTimeout(() => show(""), 6500);
      return () => clearTimeout(id);
    }
  }, [err]);
  if (!s)
    return (
      <div className="login">
        <Card className="panel">
          <Brand />
          {state.isError ? (
            <>
              <p>Unable to connect to the application.</p>
              <Button onClick={() => state.refetch()}>Retry</Button>
              <Button variant="outline" onClick={signOut}>
                Sign out
              </Button>
            </>
          ) : (
            <p>Connecting your screens…</p>
          )}
        </Card>
      </div>
    );
  const host = s.role === "host",
    bank = s.control?.owner || s.role.at(-1);
  const pages = [
    {
      path: "/live",
      label: "Live simulation",
      icon: LayoutDashboard,
      view: <Live />,
      allow: host,
    },
    {
      path: "/upi",
      label: "User UPI",
      icon: Smartphone,
      view: (
        <div className="mx-auto max-w-md">
          <CustomerCard />
        </div>
      ),
      allow: !!s.customer,
    },
    {
      path: "/bank",
      label: "Bank dashboard",
      icon: Landmark,
      view: <BankRoute />,
      allow: !!s.banks,
    },
    {
      path: "/cfis",
      label: "CFIS dashboard",
      icon: Waypoints,
      view: <CFIS />,
      allow: !!s.network,
    },
    {
      path: "/scale",
      label: "Scale Lab",
      icon: Activity,
      view: <Scale />,
      allow: host,
    },
    {
      path: "/scorecard",
      label: "Scorecard",
      icon: ChartColumn,
      view: <Scorecard />,
      allow: host,
    },
    {
      path: "/models",
      label: "Model releases",
      icon: GitBranch,
      view: <Management />,
      allow: host,
    },
    {
      path: "/access",
      label: "Screens & access",
      icon: Monitor,
      view: <Management access />,
      allow: host,
    },
  ].filter((p) => p.allow);
  const active = pages.find((p) => loc.pathname.startsWith(p.path)) || pages[0];
  const logout = async () => {
    try {
      await api.post("/logout", {});
    } finally {
      signOut();
    }
  };
  return (
    <Workspace.Provider value={{ act, s, busy: mutate.isPending }}>
      <div className={"shell " + (menu ? "expanded" : "")}>
        {menu && (
          <button
            className="backdrop"
            aria-label="Close menu"
            onClick={() => open(false)}
          />
        )}
        <aside>
          <Brand />
          <small className="group">Workspace</small>
          <nav>
            {pages.map((p) => (
              <div key={p.path}>
                {p.path === "/scale" && (
                  <small className="group">Evaluation</small>
                )}
                <NavLink
                  to={p.path === "/bank" ? "/bank/" + bank : p.path}
                  className={p.path === active.path ? "current" : ""}
                >
                  <p.icon size={18} />
                  {p.label}
                </NavLink>
              </div>
            ))}
            <a href="/#present">
              <ShieldCheck size={18} />
              Guided simulation
            </a>
          </nav>
          <div className="identity">
            <div className="avatar">{s.role[0].toUpperCase()}</div>
            <div>
              <b>{host ? "Presenter" : s.role}</b>
              <small className="block">Trained workspace</small>
            </div>
            <button className="ml-auto" onClick={logout} aria-label="Sign out">
              <LogOut size={17} />
            </button>
          </div>
        </aside>
        <div className="main">
          <header>
            <div className="flex items-center gap-3">
              <button
                className="hamb"
                aria-label="Menu"
                onClick={() => open(true)}
              >
                <Menu />
              </button>
              <span>UPI Guard</span>
              <span className="slash">/</span>
              <b>Run {String(s.run).padStart(3, "0")}</b>
            </div>
            <div className="flex items-center gap-4">
              <span className="status">
                <i className={connected ? "on" : ""} />
                {connected ? "Connected" : "Reconnecting"}
              </span>
              <span className="tag">Synthetic data</span>
            </div>
          </header>
          <main className="content">
            <div className="line heading flex-wrap gap-3">
              <div>
                <h1>{active.label}</h1>
                <p>
                  {s.control
                    ? "Three banks · " +
                      s.control.model +
                      " · V" +
                      s.control.inputs.mode +
                      " policy"
                    : "Assigned participant screen"}
                </p>
              </div>
              {host && active.path !== "/access" && (
                <Button asChild variant="outline">
                  <Link to="/access">
                    <Monitor />
                    Set up screens
                  </Link>
                </Button>
              )}
            </div>
            <Suspense fallback={<p>Loading workspace…</p>}>
              <Routes>
                {pages.map((p) => (
                  <Route
                    key={p.path}
                    path={p.path === "/bank" ? "/bank/:bank?" : p.path}
                    element={p.view}
                  />
                ))}
                <Route
                  path="*"
                  element={<Navigate replace to={pages[0].path} />}
                />
              </Routes>
            </Suspense>
            <footer>Sentrix · UPI Guard · Synthetic transactions only</footer>
          </main>
        </div>
      </div>
      {err && (
        <div className="toast" role="alert">
          {err}{" "}
          <button aria-label="Dismiss" onClick={() => show("")}>
            <X size={16} />
          </button>
        </div>
      )}
    </Workspace.Provider>
  );
}
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={queries}>
    <BrowserRouter>
      {sessionStorage.getItem("sx") ? <App /> : <SignIn />}
    </BrowserRouter>
  </QueryClientProvider>,
);
