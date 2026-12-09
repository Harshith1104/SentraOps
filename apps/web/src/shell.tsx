import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import {
  Bell,
  ChevronDown,
  ChevronsUpDown,
  CircleHelp,
  FlaskConical,
  Layers3,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Settings,
  Sun,
  X,
} from "lucide-react";
import { io } from "socket.io-client";
import type { Notification, OrgSummary } from "../../../packages/shared/contracts.js";
import { environments } from "../../../packages/shared/contracts.js";
import {
  api,
  apiError,
  sessionActions,
  useAppDispatch,
  useAppSelector,
  useRead,
  useWrite,
} from "./state.js";
import {
  Badge,
  Brand,
  Dialog,
  Empty,
  Field,
  Heading,
  Problem,
  relative,
  Select,
  Skeleton,
  Submit,
  useToast,
  WorkspaceContext,
  form,
  stringValue,
} from "./ui.js";
import { navigationFor } from "./navigation.js";
import { CommandPalette, CommandStrip, recordRecentRoute } from "./command.js";
import { Applications, DeploymentsPage, Logs, ServicesPage } from "./catalog.js";
import { IncidentDetail, IncidentsPage, InvestigationsPage } from "./incident-pages.js";
import { Assistant, Knowledge } from "./intelligence.js";
import { AuditPage, DemoLab, Notifications, SettingsPage, TeamPage } from "./management.js";

const Dashboard = lazy(() =>
  import("./dashboard.js").then(({ Dashboard }) => ({ default: Dashboard })),
);
const Analytics = lazy(() =>
  import("./analytics.js").then(({ Analytics }) => ({ default: Analytics })),
);
const Reliability = lazy(() =>
  import("./reliability.js").then(({ Reliability }) => ({ default: Reliability })),
);
const TraceExplorer = lazy(() =>
  import("./trace-explorer.js").then(({ TraceExplorer }) => ({ default: TraceExplorer })),
);

const envOptions = [
  { value: "", label: "All envs" },
  ...environments.map((value) => ({ value, label: value[0].toUpperCase() + value.slice(1) })),
];

function CreateWorkspace({ close, select }: { close: () => void; select: (id: string) => void }) {
  const [write, result] = useWrite();
  const [error, setError] = useState("");
  const toast = useToast();
  async function create(data: FormData) {
    setError("");
    try {
      const org = (await write({
        url: "/orgs",
        method: "POST",
        body: { name: stringValue(data, "name") },
      }).unwrap()) as OrgSummary;
      toast("Workspace created");
      select(org._id);
      close();
    } catch (error) {
      setError(apiError(error));
    }
  }
  return (
    <Dialog title="Create workspace" close={close}>
      <form className="form" onSubmit={form((data) => void create(data))}>
        <Field label="Workspace name">
          <input name="name" required minLength={2} maxLength={80} autoFocus />
        </Field>
        {error && <Problem message={error} />}
        <Submit busy={result.isLoading}>Create workspace</Submit>
      </form>
    </Dialog>
  );
}
function WorkspaceRequired({ open }: { open: () => void }) {
  const [write, state] = useWrite();
  const [error, setError] = useState("");
  async function accept(data: FormData) {
    try {
      await write({
        url: "/orgs/invitations/accept",
        method: "POST",
        body: { token: stringValue(data, "token").trim() },
      }).unwrap();
    } catch (error) {
      setError(apiError(error));
    }
  }
  return (
    <main className="auth-screen">
      <Link to="/" aria-label="SentraOps home">
        <Brand />
      </Link>
      <section className="panel auth-panel">
        <h1>Set up your workspace</h1>
        <p>Connect an application or join an existing team.</p>
        <button className="button primary" onClick={open}>
          <Plus size={17} /> Create workspace
        </button>
        <form className="form join-form" onSubmit={form((data) => void accept(data))}>
          <Field label="Invitation token">
            <input name="token" required minLength={43} maxLength={43} />
          </Field>
          {error && <Problem message={error} />}
          <button className="button secondary" disabled={state.isLoading}>
            Join workspace
          </button>
        </form>
      </section>
    </main>
  );
}
export function Shell({ ready }: { ready: boolean }) {
  const user = useAppSelector((state) => state.session.user);
  const token = useAppSelector((state) => state.session.accessToken);
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const orgs = useRead<OrgSummary[]>("/orgs", { skip: !user });
  const [orgId, setOrgId] = useState(() => localStorage.getItem("sentraops-workspace") ?? "");
  const [creating, setCreating] = useState(false);
  const [environment, setEnvironment] = useState("");
  const org = orgs.data?.find((entry) => entry._id === orgId) ?? orgs.data?.[0];
  const [liveOrg, setLiveOrg] = useState("");
  const selectedId = org?._id;
  useEffect(() => {
    if (!selectedId || !token) return;
    const id = selectedId;
    const socket = io({ auth: { accessToken: token, orgId: id } });
    let timer: number | undefined;
    socket.on("connect", () => setLiveOrg(id));
    socket.on("disconnect", () => setLiveOrg(""));
    socket.on("workspace:update", (event: { topic: string }) => {
      if (event.topic === "settings") dispatch(api.util.invalidateTags(["Organizations"]));
      if (timer === undefined)
        timer = window.setTimeout(() => {
          dispatch(api.util.invalidateTags([{ type: "Workspace", id }]));
          timer = undefined;
        }, 350);
    });
    return () => {
      window.clearTimeout(timer);
      socket.disconnect();
    };
  }, [selectedId, token, dispatch]);
  const select = useCallback(
    (id: string) => {
      localStorage.setItem("sentraops-workspace", id);
      setOrgId(id);
      setEnvironment("");
      navigate("/overview");
    },
    [navigate],
  );
  if (!ready || (user && orgs.isLoading))
    return (
      <main className="startup">
        <Brand />
        <Skeleton />
      </main>
    );
  if (!user) return <Navigate to="/login" replace />;
  if (orgs.error)
    return (
      <main className="startup">
        <Brand />
        <Problem message={apiError(orgs.error)} retry={() => void orgs.refetch()} />
      </main>
    );
  const modal = creating && <CreateWorkspace close={() => setCreating(false)} select={select} />;
  if (!org)
    return (
      <>
        <WorkspaceRequired open={() => setCreating(true)} />
        {modal}
      </>
    );
  return (
    <WorkspaceContext.Provider
      value={{
        org,
        path: (route) => "/orgs/" + org._id + route,
        environment,
        live: liveOrg === org._id,
        select,
      }}
    >
      <WorkspaceChrome
        key={org._id}
        org={org}
        orgs={orgs.data ?? []}
        select={select}
        openCreate={() => setCreating(true)}
        environment={environment}
        setEnvironment={setEnvironment}
      />
      {modal}
    </WorkspaceContext.Provider>
  );
}

function WorkspaceChrome({
  org,
  orgs,
  select,
  openCreate,
  environment,
  setEnvironment,
}: {
  org: OrgSummary;
  orgs: OrgSummary[];
  select: (id: string) => void;
  openCreate: () => void;
  environment: string;
  setEnvironment: (value: string) => void;
}) {
  const location = useLocation();
  const navigation = navigationFor(org.role);
  const routes = navigation.flatMap((group) => group.items);
  const current =
    routes.find(
      (item) => location.pathname === item.route || location.pathname.startsWith(item.route + "/"),
    )?.label ?? "Workspace";
  const navigate = useNavigate();
  const user = useAppSelector((state) => state.session.user)!;
  const dispatch = useAppDispatch();
  const [write] = useWrite();
  const toast = useToast();
  const [collapsed, setCollapsed] = useState(
    () => localStorage.getItem("sentraops-sidebar") === "compact",
  );
  const [mobile, setMobile] = useState(false);
  const navigationToggle = useRef<HTMLButtonElement>(null);
  const navigationClose = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!mobile) return;
    navigationClose.current?.focus();
    const desktop = window.matchMedia("(min-width: 801px)");
    const adapt = () => {
      if (desktop.matches) setMobile(false);
    };
    desktop.addEventListener("change", adapt);
    return () => {
      desktop.removeEventListener("change", adapt);
      const trigger = navigationToggle.current;
      if (trigger) window.requestAnimationFrame(() => trigger.focus({ preventScroll: true }));
    };
  }, [mobile]);
  const [command, setCommand] = useState(false);
  const [theme, setTheme] = useState(document.documentElement.dataset.theme ?? "dark");
  const [menu, setMenu] = useState<"profile" | "notifications" | "workspace" | "">("");
  useEffect(() => {
    recordRecentRoute(org._id, user._id, location.pathname + location.search);
  }, [org._id, user._id, location.pathname, location.search]);
  const notices = useRead<Notification[]>("/orgs/" + org._id + "/notifications", {
    pollingInterval: 30000,
  });
  const unread = notices.data?.filter((item) => !item.read).length ?? 0;
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setMobile(false);
        setCommand((state) => !state);
      }
      if (event.key === "Escape") {
        setMenu("");
        setMobile(false);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);
  function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.dataset.theme = next;
    localStorage.setItem("sentraops-theme", next);
  }
  function collapse() {
    setCollapsed(!collapsed);
    localStorage.setItem("sentraops-sidebar", collapsed ? "full" : "compact");
  }
  async function logout() {
    try {
      await write({ url: "/auth/logout", method: "POST" }).unwrap();
      dispatch(api.util.resetApiState());
      dispatch(sessionActions.logout());
      localStorage.removeItem("sentraops-workspace");
      navigate("/");
    } catch (error) {
      toast(apiError(error));
    }
  }
  function toggleMenu(value: typeof menu) {
    setMenu(menu === value ? "" : value);
  }
  async function readNotice(item: Notification) {
    try {
      if (!item.read)
        await write({
          url: "/orgs/" + org._id + "/notifications/" + item._id,
          method: "PATCH",
        }).unwrap();
      setMenu("");
      if (item.incidentId) navigate("/incidents/" + item.incidentId);
    } catch (error) {
      toast(apiError(error));
    }
  }
  const initials = user.name
    .split(" ")
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
  return (
    <div
      className={
        "workspace-layout" + (collapsed ? " collapsed" : "") + (mobile ? " mobile-open" : "")
      }
    >
      <a className="skip" href="#main-content">
        Skip to content
      </a>
      {mobile && (
        <button
          className="nav-scrim"
          aria-label="Dismiss navigation"
          tabIndex={-1}
          onClick={() => setMobile(false)}
        />
      )}
      <aside className="sidebar" aria-label="Workspace navigation">
        <div className="sidebar-brand">
          <Link to="/overview" aria-label="SentraOps overview">
            <Brand />
          </Link>
          <button
            className="icon-button mobile-close"
            ref={navigationClose}
            onClick={() => setMobile(false)}
            aria-label="Close navigation"
          >
            <X size={18} />
          </button>
        </div>
        <div className="workspace-switch-wrap">
          <button
            className="workspace-switch"
            onClick={() => toggleMenu("workspace")}
            aria-expanded={menu === "workspace"}
          >
            <span className="sr-only">Switch workspace</span>
            <span className="workspace-symbol">
              <Layers3 size={17} />
            </span>
            <span className="workspace-label">
              <strong>{org.name}</strong>
              <small>{org.demo ? "Demo workspace" : "Workspace"}</small>
            </span>
            <ChevronsUpDown className="workspace-chevron" size={15} />
          </button>
          {menu === "workspace" && (
            <div className="popover workspace-menu">
              <p>Workspaces</p>
              {orgs.map((entry) => (
                <button
                  key={entry._id}
                  onClick={() => {
                    select(entry._id);
                    setMenu("");
                    setMobile(false);
                  }}
                >
                  <Layers3 size={15} />
                  {entry.name}
                  {entry._id === org._id && <span className="signal" />}
                </button>
              ))}
              <button
                onClick={() => {
                  setMenu("");
                  openCreate();
                }}
              >
                <Plus size={15} /> Create workspace
              </button>
            </div>
          )}
        </div>
        <nav aria-label="Main navigation" className="main-nav">
          {navigation.map((group) => (
            <section key={group.label}>
              <h2>{group.label}</h2>
              {group.items.map(({ label, route, icon: Icon }) => (
                <NavLink
                  key={route}
                  to={route}
                  title={label}
                  onClick={() => {
                    setMobile(false);
                    setMenu("");
                  }}
                >
                  <Icon size={17} strokeWidth={1.7} />
                  <span>{label}</span>
                </NavLink>
              ))}
            </section>
          ))}
        </nav>
        <div className="sidebar-foot">
          <a href="/api/docs/" target="_blank" title="API documentation" rel="noreferrer">
            <CircleHelp size={17} />
            <span>API documentation</span>
          </a>
          <button
            className="icon-button collapse-control"
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            onClick={collapse}
          >
            {collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
          </button>
        </div>
      </aside>
      <div className="workspace-main" inert={mobile}>
        <header className="topbar">
          <div className="breadcrumbs">
            <button
              className="icon-button mobile-menu"
              ref={navigationToggle}
              aria-label="Open navigation"
              aria-expanded={mobile}
              onClick={() => setMobile(!mobile)}
            >
              <Menu size={20} />
            </button>
            <span className="crumb-org">{org.name}</span>
            <span className="crumb-divider">/</span>
            <strong>{current}</strong>
          </div>
          <div className="top-actions">
            <button
              className="quick-search"
              onClick={() => setCommand(true)}
              aria-keyshortcuts="Control+K Meta+K"
            >
              <Search size={16} />
              <span className="search-caption">Search workspace</span>
              <kbd>Ctrl K</kbd>
            </button>
            <div className="top-env">
              <Select
                label="Workspace environment"
                value={environment}
                onChange={setEnvironment}
                options={envOptions}
              />
            </div>
            <div className="menu-anchor">
              <button
                className="icon-button bell-button"
                aria-label="Notifications menu"
                aria-expanded={menu === "notifications"}
                onClick={() => toggleMenu("notifications")}
              >
                <Bell size={18} />
                {unread > 0 && <span className="notification-dot" />}
              </button>
              {menu === "notifications" && (
                <div className="popover notification-popover">
                  <p>
                    Notifications <span>{unread} unread</span>
                  </p>
                  {notices.data?.length ? (
                    notices.data.slice(0, 5).map((item) => (
                      <button
                        className={item.read ? "" : "unread"}
                        key={item._id}
                        onClick={() => void readNotice(item)}
                      >
                        <Bell size={15} />
                        <span>
                          {item.title}
                          <small>{relative(item.createdAt)}</small>
                        </span>
                      </button>
                    ))
                  ) : (
                    <div className="popover-empty">No notifications yet.</div>
                  )}
                  <Link to="/notifications" onClick={() => setMenu("")}>
                    View all notifications
                  </Link>
                </div>
              )}
            </div>
            <button
              className="icon-button"
              title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              onClick={toggleTheme}
            >
              {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <div className="menu-anchor">
              <button
                className="profile-button"
                title="Account menu"
                aria-label={"Account menu " + initials}
                aria-expanded={menu === "profile"}
                onClick={() => toggleMenu("profile")}
              >
                <span>{initials}</span>
                <ChevronDown size={14} />
              </button>
              {menu === "profile" && (
                <div className="popover account-popover">
                  <p>
                    {user.name}
                    <small>{user.email}</small>
                  </p>
                  <Link to="/settings?tab=profile" onClick={() => setMenu("")}>
                    <Settings size={16} /> Profile settings
                  </Link>
                  <button onClick={() => void logout()}>
                    <LogOut size={16} /> Sign out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
        <CommandStrip />
        <main id="main-content" className="content" tabIndex={-1}>
          <Suspense fallback={<Skeleton lines={5} />}>
            <Routes>
              <Route path="/overview" element={<Dashboard />} />
              <Route path="/applications" element={<Applications />} />
              <Route path="/services" element={<ServicesPage />} />
              <Route path="/observability" element={<Dashboard detail />} />
              <Route path="/reliability" element={<Reliability />} />
              <Route path="/traces" element={<TraceExplorer />} />
              <Route path="/logs" element={<Logs />} />
              <Route path="/incidents" element={<IncidentsPage />} />
              <Route path="/incidents/:incidentId" element={<IncidentDetail />} />
              <Route path="/investigations" element={<InvestigationsPage />} />
              <Route path="/assistant" element={<Assistant />} />
              <Route path="/knowledge" element={<Knowledge />} />
              <Route path="/deployments" element={<DeploymentsPage />} />
              <Route path="/analytics" element={<Analytics />} />
              <Route path="/notifications" element={<Notifications />} />
              <Route path="/team" element={<TeamPage />} />
              <Route path="/audit" element={<AuditPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/demo" element={<DemoLab />} />
              <Route
                path="*"
                element={
                  <>
                    <Heading title="Page not found" />
                    <Empty
                      title="This workspace page is unavailable"
                      action={
                        <Link className="button secondary" to="/overview">
                          Return to overview
                        </Link>
                      }
                    />
                  </>
                }
              />
            </Routes>
          </Suspense>
        </main>
        <footer className="workspace-footer">
          <span>
            SentraOps <span className="footer-dot">·</span> Operations workspace
          </span>
          {org.demo && (
            <span>
              <FlaskConical size={14} /> Simulated data
            </span>
          )}
        </footer>
      </div>
      {command && <CommandPalette org={org} userId={user._id} close={() => setCommand(false)} />}
    </div>
  );
}
export { envOptions, Badge };
