import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import {
  Activity,
  Bell,
  Database,
  FlaskConical,
  HeartPulse,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  Siren,
  Timer,
  Users,
  Zap,
} from "lucide-react";
import {
  can,
  id,
  type AuditEvent,
  type DemoRunStatus,
  type DemoScenarioReceipt,
  type Incident,
  type Notification,
  type Role,
  type Rule,
  type Scenario,
  type Service,
  type UserProfile,
} from "../../../packages/shared/contracts.js";
import {
  api,
  apiError,
  queryString,
  sessionActions,
  useAppDispatch,
  useAppSelector,
  useRead,
  useWrite,
} from "./state.js";
import {
  Badge,
  calendar,
  Dialog,
  Empty,
  Field,
  form,
  Heading,
  Inspector,
  Panel,
  Problem,
  Select,
  Skeleton,
  stringValue,
  Submit,
  TextLink,
  titleCase,
  useToast,
  useWorkspace,
} from "./ui.js";
import { DemoWalkthrough } from "./demo-walkthrough.js";

export function Notifications() {
  const { path } = useWorkspace();
  const data = useRead<Notification[]>(path("/notifications"), { pollingInterval: 15000 });
  const [write, result] = useWrite();
  const [unread, setUnread] = useState(false);
  const items = (data.data ?? []).filter((item) => !unread || !item.read);
  return (
    <>
      <Heading
        title="Notifications"
        text="Follow assignments, critical alerts, and completed investigations."
        action={
          <Link className="button secondary" to="/settings?tab=profile">
            Notification preferences
          </Link>
        }
      />
      <div className="toolbar">
        <label className="checkbox">
          <input
            type="checkbox"
            checked={unread}
            onChange={(event) => setUnread(event.target.checked)}
          />{" "}
          Unread only
        </label>
      </div>
      {(data.error || result.error) && <Problem message={apiError(data.error ?? result.error)} />}
      <Panel>
        {data.isLoading ? (
          <Skeleton />
        ) : items.length ? (
          <div className="compact-list">
            {items.map((item) => (
              <div className={"compact-row " + (item.read ? "" : "unread")} key={item._id}>
                <span className="entity-icon">
                  <Bell size={17} />
                </span>
                <span className="row-copy">
                  <strong>
                    {item.incidentId ? (
                      <Link to={"/incidents/" + item.incidentId}>{item.title}</Link>
                    ) : (
                      item.title
                    )}
                  </strong>
                  <small>{calendar(item.createdAt)}</small>
                </span>
                {item.read ? (
                  <span className="muted">Read</span>
                ) : (
                  <button
                    className="button secondary small"
                    disabled={result.isLoading}
                    onClick={() =>
                      void write({ url: path("/notifications/" + item._id), method: "PATCH" })
                    }
                  >
                    Mark as read
                  </button>
                )}
              </div>
            ))}
          </div>
        ) : (
          <Empty title="No notifications to show" />
        )}
      </Panel>
    </>
  );
}

const scenarios: {
  id: Scenario;
  name: string;
  description: string;
  icon: typeof Activity;
  tone: string;
}[] = [
  {
    id: "payment_failure",
    name: "Payment failures",
    description: "Generate upstream authorization timeouts and intermittent HTTP 504 responses.",
    icon: Siren,
    tone: "red",
  },
  {
    id: "latency",
    name: "High API latency",
    description: "Raise request duration above the configured p95 threshold.",
    icon: Timer,
    tone: "purple",
  },
  {
    id: "database_timeout",
    name: "Database timeout",
    description: "Generate database connection pool timeouts during inventory reservations.",
    icon: Database,
    tone: "amber",
  },
  {
    id: "exceptions",
    name: "Repeated exceptions",
    description: "Generate unhandled exceptions from the order processing workflow.",
    icon: Zap,
    tone: "amber",
  },
  {
    id: "downtime",
    name: "Service downtime",
    description: "Emit HTTP 503 responses and omit the heartbeat for this batch.",
    icon: HeartPulse,
    tone: "red",
  },
  {
    id: "traffic_spike",
    name: "Request volume spike",
    description: "Generate a burst of traffic that crosses the request-volume rule.",
    icon: Activity,
    tone: "blue",
  },
  {
    id: "recovery",
    name: "Send healthy traffic",
    description:
      "Emit successful responses and a heartbeat. Recovery is evaluated against the full rule window.",
    icon: RefreshCw,
    tone: "teal",
  },
];
export function DemoLab() {
  const { org } = useWorkspace();
  return <DemoLabView key={org._id} />;
}
function savedDemoRun(key: string): DemoScenarioReceipt | undefined {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) ?? "null") as DemoScenarioReceipt | null;
    if (saved && /^[a-f\d]{64}$/.test(saved.jobId) && id.safeParse(saved.serviceId).success)
      return saved;
  } catch {
    return undefined;
  }
}

const scenarioIncidentKind: Partial<Record<Scenario, Incident["kind"]>> = {
  database_timeout: "database",
  downtime: "unavailable",
  exceptions: "exceptions",
  latency: "latency",
  payment_failure: "error_rate",
  traffic_spike: "volume",
};

function incidentForSimulatedRun(
  items: Incident[] | undefined,
  queuedAt: string | undefined,
  scenario: Scenario | undefined,
) {
  if (!queuedAt || !scenario) return undefined;
  const detected = items?.filter((item) => item.detectedAt >= queuedAt);
  return detected?.find((item) => item.kind === scenarioIncidentKind[scenario]) ?? detected?.[0];
}

function DemoLabView() {
  const { org, path, select } = useWorkspace();
  const dispatch = useAppDispatch();
  const availability = useRead<{ enabled: boolean }>("/demo/availability", { skip: org.demo });
  const [target, setTarget] = useState("");
  const [active, setActive] = useState<Scenario>();
  const submitting = useRef(false);
  const receiptKey = "sentraops-demo-run-" + org._id;
  const guideKey = "sentraops-demo-guide-" + org._id;
  const [receipt, setReceipt] = useState(() => savedDemoRun(receiptKey));
  const [guideReceipt, setGuideReceipt] = useState(() => savedDemoRun(guideKey));
  const run = useRead<DemoRunStatus>(path("/demo/runs/" + (receipt?.jobId ?? "")), {
    skip: !receipt,
  });
  const watching =
    receipt && !run.error && run.data?.state !== "stored" && run.data?.state !== "failed";
  const refreshRun = run.refetch;
  useEffect(() => {
    if (!watching) return;
    const timer = window.setInterval(() => void refreshRun(), 2500);
    return () => window.clearInterval(timer);
  }, [watching, refreshRun]);
  const nearby = useRead<{ items: Incident[] }>(
    path("/incidents") + queryString({ serviceId: receipt?.serviceId, hours: 1 }),
    { skip: !receipt, pollingInterval: run.data?.state === "stored" ? 10000 : 0 },
  );
  const detected = incidentForSimulatedRun(
    nearby.data?.items,
    run.data?.queuedAt,
    receipt?.scenario,
  );
  const recovered = nearby.data?.items.find(
    (item) => run.data && item.recoveredAt && item.recoveredAt >= run.data.queuedAt,
  );
  const guidingLatest = guideReceipt?.jobId === receipt?.jobId;
  const priorRun = useRead<DemoRunStatus>(path("/demo/runs/" + (guideReceipt?.jobId ?? "")), {
    skip: !guideReceipt || guidingLatest,
  });
  const guideRun = guidingLatest ? run.data : priorRun.data;
  const priorIncidents = useRead<{ items: Incident[] }>(
    path("/incidents") + queryString({ serviceId: guideReceipt?.serviceId, hours: 1 }),
    { skip: !guideReceipt || guidingLatest },
  );
  const guideIncident = guidingLatest
    ? detected
    : incidentForSimulatedRun(
        priorIncidents.data?.items,
        guideRun?.queuedAt,
        guideReceipt?.scenario,
      );
  const [write, result] = useWrite();
  const services = useRead<Service[]>(path("/services"), { skip: !org.demo });
  const toast = useToast();
  const [error, setError] = useState("");
  async function openDemo() {
    try {
      const workspace = (await write({ url: "/demo/workspace", method: "POST" }).unwrap()) as {
        _id: string;
      };
      dispatch(api.util.invalidateTags(["Organizations"]));
      select(workspace._id);
    } catch (error) {
      setError(apiError(error));
    }
  }
  async function send(id: Scenario) {
    if (submitting.current || watching) return;
    submitting.current = true;
    setError("");
    setActive(id);
    try {
      const accepted = (await write({
        url: path("/demo/scenario"),
        method: "POST",
        body: { scenario: id, serviceId: target || undefined },
      }).unwrap()) as DemoScenarioReceipt;
      setReceipt(accepted);
      if (id !== "recovery") setGuideReceipt(accepted);
      try {
        sessionStorage.setItem(receiptKey, JSON.stringify(accepted));
        if (id !== "recovery") sessionStorage.setItem(guideKey, JSON.stringify(accepted));
      } catch {
        // The current view still tracks the accepted run when browser storage is unavailable.
      }
      toast("Simulated telemetry queued");
    } catch (error) {
      setError(apiError(error));
    } finally {
      submitting.current = false;
      setActive(undefined);
    }
  }
  return (
    <>
      <Heading
        title="Demo Lab"
        text="Generate synthetic e-commerce telemetry and trace it through detection and response."
        action={
          <Link to="/incidents" className="button secondary">
            <Siren size={16} /> Open incidents
          </Link>
        }
      />
      {!org.demo ? (
        <Panel>
          {error && <Problem message={error} />}
          <Empty
            title="Isolated demo workspace"
            text={
              availability.data?.enabled
                ? "Open a private workspace with the simulated commerce application."
                : "Demo workspaces are disabled for this installation."
            }
            action={
              availability.data?.enabled && (
                <button
                  className="button primary"
                  disabled={result.isLoading}
                  onClick={() => void openDemo()}
                >
                  {result.isLoading ? "Preparing demo…" : "Open demo workspace"}
                </button>
              )
            }
          />
        </Panel>
      ) : (
        <>
          <div className="inline-banner">
            <FlaskConical size={18} />
            <span>
              Simulated data · Scenario controls apply to this workspace’s sample application.
            </span>
            <Badge value="demo" text="Isolated" />
          </div>
          <DemoWalkthrough
            storedAt={
              guideRun?.state === "stored" ? (guideRun.observedAt ?? guideRun.queuedAt) : undefined
            }
            incident={guideIncident}
            serviceId={guideReceipt?.serviceId}
          />
          <div className="toolbar">
            <Select
              label="Demo service"
              value={target}
              disabled={result.isLoading || Boolean(watching)}
              onChange={setTarget}
              options={[
                { value: "", label: "Use scenario’s default service" },
                ...(services.data ?? []).map((item) => ({ value: item._id, label: item.name })),
              ]}
            />
          </div>
          {error && <Problem message={error} />}
          {receipt && (
            <Panel
              title="Latest simulation"
              className="demo-progress"
              subtitle={titleCase(receipt.scenario)}
            >
              <div className="padded form">
                {run.error ? (
                  <Problem message={apiError(run.error)} retry={() => void run.refetch()} />
                ) : (
                  <p role="status">
                    {run.data?.state === "stored"
                      ? "Simulated observations stored. Monitoring rules continue evaluating the current window."
                      : run.data?.state === "failed"
                        ? "The worker could not store this batch. Trigger the scenario again to retry."
                        : "Waiting for the worker to store simulated observations…"}
                  </p>
                )}
                {run.data?.state === "stored" && (
                  <div className="actions">
                    <TextLink to={"/observability?serviceId=" + receipt.serviceId}>
                      View telemetry
                    </TextLink>
                    {detected && (
                      <TextLink to={"/incidents/" + detected._id}>Open detected incident</TextLink>
                    )}
                    {recovered && (
                      <TextLink to={"/incidents/" + recovered._id}>Inspect recovery</TextLink>
                    )}
                  </div>
                )}
              </div>
            </Panel>
          )}
          <div className="demo-scenarios">
            {scenarios.map(({ id, name, description, icon: Icon, tone }) => (
              <Panel className="entity-card" key={id}>
                <div className="entity-top">
                  <span className={"stat-icon " + tone}>
                    <Icon size={19} />
                  </span>
                </div>
                <h2>{name}</h2>
                <p>{description}</p>
                <button
                  className={"button small " + (id === "recovery" ? "secondary" : "primary")}
                  disabled={!can(org.role, "engineer") || result.isLoading || Boolean(watching)}
                  onClick={() => void send(id)}
                >
                  {active === id
                    ? "Queuing…"
                    : id === "recovery"
                      ? "Send healthy samples"
                      : "Trigger " + name.toLowerCase()}
                </button>
              </Panel>
            ))}
          </div>
        </>
      )}
    </>
  );
}

interface Member {
  _id: string;
  userId: string;
  role: Role;
  user?: { name: string; email: string };
}
const settingTabs = [
  ["workspace", "Workspace"],
  ["rules", "Monitoring rules"],
  ["profile", "Profile"],
] as const;
export function SettingsPage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab");
  if (tab === "members") return <Navigate to="/team" replace />;
  if (tab === "audit") return <Navigate to="/audit" replace />;
  const selected = settingTabs.find(([key]) => key === tab)?.[0] ?? "workspace";
  return (
    <>
      <Heading title="Settings" text="Manage workspace policies and your account." />
      <div className="tabs management-tabs" aria-label="Settings sections">
        {settingTabs.map(([value, label]) => (
          <button
            key={value}
            aria-pressed={selected === value}
            onClick={() => setParams({ tab: value })}
          >
            {label}
          </button>
        ))}
      </div>
      {selected === "workspace" && <WorkspaceSettings />}
      {selected === "rules" && <RuleSettings />}
      {selected === "profile" && <ProfileSettings />}
    </>
  );
}
export function TeamPage() {
  return (
    <>
      <Heading title="Team" text="Manage members, invitations, and workspace roles." />
      <MemberSettings />
    </>
  );
}
export function AuditPage() {
  const { org } = useWorkspace();
  return (
    <>
      <Heading title="Audit Logs" text="Review changes to this workspace and its incidents." />
      {can(org.role, "admin") ? (
        <AuditSettings />
      ) : (
        <Problem message="Only workspace administrators can view the audit log." />
      )}
    </>
  );
}
function WorkspaceSettings() {
  const { org, path } = useWorkspace();
  const capabilities = useRead<{
    aiProvider: string;
    atlas: boolean;
    demo: boolean;
    smtp: boolean;
  }>(path("/capabilities"));
  const [write, result] = useWrite();
  const toast = useToast();
  const allowed = can(org.role, "admin");
  async function save(data: FormData) {
    try {
      await write({
        url: path("/settings"),
        method: "PATCH",
        body: { name: stringValue(data, "name"), retentionDays: Number(data.get("retentionDays")) },
      }).unwrap();
      toast("Workspace settings saved");
    } catch {
      /* Rendered in the form. */
    }
  }
  return (
    <div className="dashboard-bottom">
      <Panel title="Workspace profile" action={<Badge value={org.role} />}>
        <form className="form padded" onSubmit={form((data) => void save(data))}>
          <Field label="Workspace name">
            <input
              name="name"
              defaultValue={org.name}
              required
              minLength={2}
              maxLength={80}
              disabled={!allowed}
            />
          </Field>
          <Field
            label="Telemetry retention (days)"
            hint="Applies to stored and incoming telemetry."
          >
            <input
              name="retentionDays"
              type="number"
              min={1}
              max={90}
              required
              defaultValue={org.retentionDays}
              disabled={!allowed}
            />
          </Field>
          {result.error && <Problem message={apiError(result.error)} />}
          {allowed && <Submit busy={result.isLoading}>Save workspace</Submit>}
        </form>
      </Panel>
      <Panel title="Integrations and security">
        <div className="padded stack">
          {capabilities.error ? (
            <Problem message={apiError(capabilities.error)} />
          ) : capabilities.isLoading ? (
            <Skeleton />
          ) : (
            <>
              <div className="data-pair">
                <span>AI provider</span>
                <strong>{titleCase(capabilities.data?.aiProvider ?? "unavailable")}</strong>
              </div>
              <div className="data-pair">
                <span>Knowledge retrieval</span>
                <strong>
                  {capabilities.data?.atlas ? "Atlas with lexical fallback" : "Local lexical"}
                </strong>
              </div>
              <div className="data-pair">
                <span>Password reset delivery</span>
                <strong>{capabilities.data?.smtp ? "Configured" : "Disabled"}</strong>
              </div>
              <div className="data-pair">
                <span>Demo Lab</span>
                <strong>
                  {org.demo
                    ? "Isolated workspace"
                    : capabilities.data?.demo
                      ? "Available from live demo"
                      : "Disabled"}
                </strong>
              </div>
            </>
          )}
          <TextLink to="/applications">
            <KeyRound size={16} /> Manage ingestion keys
          </TextLink>
        </div>
      </Panel>
    </div>
  );
}
function ProfileSettings() {
  const user = useAppSelector((state) => state.session.user)!;
  const dispatch = useAppDispatch();
  const [write, result] = useWrite();
  const toast = useToast();
  async function save(data: FormData) {
    try {
      const next = (await write({
        url: "/auth/me",
        method: "PATCH",
        body: { name: stringValue(data, "name"), notifications: data.has("notifications") },
      }).unwrap()) as UserProfile;
      dispatch(sessionActions.profile(next));
      toast("Profile saved");
    } catch {
      /* Rendered in the form. */
    }
  }
  return (
    <Panel
      title="Your account"
      action={
        <span className="panel-icon">
          <ShieldCheck size={17} />
        </span>
      }
    >
      <form className="form padded narrow" onSubmit={form((data) => void save(data))}>
        <Field label="Name">
          <input name="name" required minLength={2} maxLength={80} defaultValue={user.name} />
        </Field>
        <Field label="Email">
          <input value={user.email} readOnly />
        </Field>
        <label className="checkbox">
          <input name="notifications" type="checkbox" defaultChecked={user.notifications} /> Receive
          in-app incident and investigation notifications
        </label>
        {result.error && <Problem message={apiError(result.error)} />}
        <Submit busy={result.isLoading}>Save profile</Submit>
      </form>
    </Panel>
  );
}
function MemberSettings() {
  const { org, path } = useWorkspace();
  const allowed = can(org.role, "admin");
  const data = useRead<Member[]>(path("/settings/members"));
  const [write, result] = useWrite();
  const [invite, setInvite] = useState(false);
  const [token, setToken] = useState("");
  const [removing, setRemoving] = useState<Member>();
  const toast = useToast();
  async function action(url: string, method: string, body?: unknown) {
    try {
      const value = await write({ url, method, body }).unwrap();
      if (url.endsWith("/settings/invitations")) setToken((value as { token: string }).token);
      else {
        toast(
          url.endsWith("/accept")
            ? "Invitation accepted. Switch workspaces to open it."
            : "Membership updated",
        );
        setRemoving(undefined);
      }
    } catch {
      /* Rendered below. */
    }
  }
  return (
    <div className="stack">
      <Panel
        title="Team members"
        subtitle="Workspace access is enforced by each person’s assigned role."
        action={
          allowed && (
            <button
              className="button primary small"
              onClick={() => {
                setToken("");
                result.reset();
                setInvite(true);
              }}
            >
              <Users size={16} /> Invite member
            </button>
          )
        }
      >
        {(data.error || (!invite && !removing && result.error)) && (
          <Problem message={apiError(data.error ?? result.error)} />
        )}
        {data.isLoading ? (
          <Skeleton />
        ) : data.data?.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Member</th>
                  <th>Role</th>
                  <th>Access</th>
                </tr>
              </thead>
              <tbody>
                {data.data.map((entry) => {
                  const edit =
                    allowed &&
                    entry.role !== "owner" &&
                    (entry.role !== "admin" || org.role === "owner");
                  return (
                    <tr key={entry._id}>
                      <td>
                        <strong>{entry.user?.name ?? "Workspace member"}</strong>
                        <small>{entry.user?.email}</small>
                      </td>
                      <td>
                        {edit ? (
                          <Select
                            label={"Role for " + entry.user?.name}
                            value={entry.role}
                            options={[
                              "viewer",
                              "engineer",
                              ...(org.role === "owner" ? ["admin"] : []),
                            ].map((value) => ({ value, label: titleCase(value) }))}
                            onChange={(role) =>
                              void action(path("/settings/members/" + entry._id), "PATCH", { role })
                            }
                            disabled={result.isLoading}
                          />
                        ) : (
                          <Badge value={entry.role} />
                        )}
                      </td>
                      <td>
                        {edit ? (
                          <button
                            className="button secondary small"
                            onClick={() => {
                              result.reset();
                              setRemoving(entry);
                            }}
                          >
                            Remove access
                          </button>
                        ) : (
                          "Protected"
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="No team members found" />
        )}
      </Panel>
      <Panel title="Join another workspace">
        <form
          className="form padded narrow"
          onSubmit={form(
            (data) =>
              void action("/orgs/invitations/accept", "POST", {
                token: stringValue(data, "token").trim(),
              }),
          )}
        >
          <Field label="Invitation token">
            <input name="token" required minLength={43} maxLength={43} />
          </Field>
          <Submit busy={result.isLoading}>Accept invitation</Submit>
        </form>
      </Panel>
      {invite && (
        <Dialog title="Invite member" close={() => setInvite(false)}>
          {token ? (
            <>
              <p>Share this token with the invited email address. It expires after 48 hours.</p>
              <Field label="Invitation token">
                <input readOnly value={token} />
              </Field>
              <button
                className="button secondary"
                onClick={() =>
                  void navigator.clipboard
                    .writeText(token)
                    .then(() => toast("Invitation copied"))
                    .catch(() => toast("Clipboard access is unavailable"))
                }
              >
                Copy invitation
              </button>
            </>
          ) : (
            <form
              className="form"
              onSubmit={form(
                (data) =>
                  void action(path("/settings/invitations"), "POST", Object.fromEntries(data)),
              )}
            >
              <Field label="Email">
                <input name="email" type="email" required />
              </Field>
              <Field label="Role">
                <select name="role">
                  <option value="viewer">Viewer</option>
                  <option value="engineer">Engineer</option>
                  {org.role === "owner" && <option value="admin">Administrator</option>}
                </select>
              </Field>
              {result.error && <Problem message={apiError(result.error)} />}
              <Submit busy={result.isLoading}>Create invitation</Submit>
            </form>
          )}
        </Dialog>
      )}
      {removing && (
        <Dialog title="Remove workspace access" close={() => setRemoving(undefined)}>
          <p>Remove access for {removing.user?.name ?? "this workspace member"}?</p>
          {result.error && <Problem message={apiError(result.error)} />}
          <div className="actions">
            <button className="button secondary" onClick={() => setRemoving(undefined)}>
              Cancel
            </button>
            <button
              className="button danger"
              disabled={result.isLoading}
              onClick={() => void action(path("/settings/members/" + removing._id), "DELETE")}
            >
              Remove access
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
function RuleSettings() {
  const { org, path } = useWorkspace();
  const data = useRead<Rule[]>(path("/rules"));
  const [selected, setSelected] = useState<Rule>();
  return (
    <>
      <Panel
        title="Detection thresholds"
        subtitle="Rules evaluate stored telemetry over a rolling window."
      >
        {data.isLoading ? (
          <Skeleton />
        ) : data.error ? (
          <Problem message={apiError(data.error)} />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Rule</th>
                  <th>Severity</th>
                  <th>Threshold</th>
                  <th>Window</th>
                  <th>State</th>
                </tr>
              </thead>
              <tbody>
                {data.data?.map((rule) => (
                  <tr key={rule.kind}>
                    <td>
                      {can(org.role, "admin") ? (
                        <button className="text-link" onClick={() => setSelected(rule)}>
                          {titleCase(rule.kind)}
                        </button>
                      ) : (
                        titleCase(rule.kind)
                      )}
                    </td>
                    <td>
                      <Badge value={rule.severity} />
                    </td>
                    <td>
                      {rule.adaptive ? "Adaptive · " + rule.adaptive.sensitivity : rule.threshold}
                    </td>
                    <td>{rule.windowSeconds}s</td>
                    <td>
                      <Badge
                        value={rule.enabled ? "healthy" : "unknown"}
                        text={rule.enabled ? "Enabled" : "Disabled"}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      {selected && <RuleForm rule={selected} close={() => setSelected(undefined)} />}
    </>
  );
}
function RuleForm({ rule, close }: { rule: Rule; close: () => void }) {
  const { path } = useWorkspace();
  const [write, result] = useWrite();
  const [adaptive, setAdaptive] = useState(Boolean(rule.adaptive));
  const toast = useToast();
  async function save(data: FormData) {
    const values = {
      kind: rule.kind,
      threshold: adaptive ? rule.threshold : Number(data.get("threshold")),
      minSamples: Number(data.get("minSamples")),
      windowSeconds: Number(data.get("windowSeconds")),
      cooldownSeconds: Number(data.get("cooldownSeconds")),
      severity: data.get("severity"),
      enabled: data.has("enabled"),
      ...(adaptive ? { adaptive: { sensitivity: Number(data.get("sensitivity")) } } : {}),
    };
    try {
      await write({ url: path("/rules"), method: "PUT", body: values }).unwrap();
      toast("Monitoring rule saved");
      close();
    } catch {
      /* Rendered in the dialog. */
    }
  }
  return (
    <Dialog title={titleCase(rule.kind)} close={close}>
      <form className="form" onSubmit={form((data) => void save(data))}>
        {rule.kind === "latency" && (
          <Field label="Detection method">
            <select
              value={adaptive ? "adaptive" : "fixed"}
              onChange={(event) => setAdaptive(event.target.value === "adaptive")}
            >
              <option value="fixed">Fixed latency threshold</option>
              <option value="adaptive">Adaptive latency baseline</option>
            </select>
          </Field>
        )}
        <div className="form-columns">
          {adaptive ? (
            <Field label="Sensitivity">
              <input
                type="number"
                min={2}
                max={8}
                step="0.1"
                name="sensitivity"
                required
                defaultValue={rule.adaptive?.sensitivity ?? 3.5}
              />
            </Field>
          ) : (
            <Field label="Threshold">
              <input
                type="number"
                min={0}
                max={1000000}
                step="any"
                name="threshold"
                required
                defaultValue={rule.threshold}
              />
            </Field>
          )}
          <Field label="Minimum samples">
            <input
              type="number"
              min={1}
              max={10000}
              name="minSamples"
              required
              defaultValue={rule.minSamples}
            />
          </Field>
          <Field label="Window (seconds)">
            <input
              type="number"
              min={30}
              max={3600}
              name="windowSeconds"
              required
              defaultValue={rule.windowSeconds}
            />
          </Field>
          <Field label="Cooldown (seconds)">
            <input
              type="number"
              min={0}
              max={86400}
              name="cooldownSeconds"
              required
              defaultValue={rule.cooldownSeconds}
            />
          </Field>
        </div>
        {adaptive && (
          <small className="muted">
            Compares current p95 with at least six prior windows. Lower sensitivity flags smaller
            deviations.
          </small>
        )}
        <Field label="Severity">
          <select name="severity" defaultValue={rule.severity}>
            {["critical", "high", "medium", "low"].map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </Field>
        <label className="checkbox">
          <input name="enabled" type="checkbox" defaultChecked={rule.enabled} /> Rule enabled
        </label>
        {result.error && <Problem message={apiError(result.error)} />}
        <Submit busy={result.isLoading}>Save rule</Submit>
      </form>
    </Dialog>
  );
}
function AuditSettings() {
  const { path } = useWorkspace();
  const [page, setPage] = useState(1);
  const [actorId, setActorId] = useState("");
  const [targetId, setTargetId] = useState("");
  const [filterError, setFilterError] = useState("");
  const [selected, setSelected] = useState<AuditEvent>();
  const members = useRead<Member[]>(path("/settings/members"));
  const names = new Map(members.data?.map((item) => [item.userId, item.user?.name]));
  const data = useRead<AuditEvent[]>(
    path("/settings/audit") + queryString({ page, actorId, targetId }),
  );
  return (
    <Panel
      title="Workspace audit"
      subtitle="Recorded administrative actions and incident changes"
      action={
        <span className="panel-icon">
          <ShieldCheck size={17} />
        </span>
      }
    >
      <form
        className="toolbar padded"
        onSubmit={form((values) => {
          const target = stringValue(values, "target").trim();
          if (target && !id.safeParse(target).success) {
            setFilterError("Enter a resource UUID.");
            return;
          }
          setFilterError("");
          setTargetId(target);
          setPage(1);
        })}
      >
        <Select
          label="Audit actor"
          value={actorId}
          onChange={(value) => {
            setActorId(value);
            setPage(1);
          }}
          options={[
            { value: "", label: "All actors" },
            ...(members.data ?? []).map((member) => ({
              value: member.userId,
              label: member.user?.name ?? member.userId,
            })),
          ]}
        />
        <input
          name="target"
          aria-label="Audit resource ID"
          placeholder="Resource ID"
          maxLength={36}
        />
        <button className="button secondary small">Filter resource</button>
        {targetId && (
          <button
            type="reset"
            className="button ghost small"
            onClick={() => {
              setTargetId("");
              setPage(1);
            }}
          >
            Clear resource
          </button>
        )}
      </form>
      {filterError && <Problem message={filterError} />}
      {data.isLoading ? (
        <Skeleton />
      ) : data.error ? (
        <Problem message={apiError(data.error)} retry={() => void data.refetch()} />
      ) : data.data?.length ? (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Action</th>
                <th>Detail</th>
                <th>Actor</th>
                <th>Recorded</th>
              </tr>
            </thead>
            <tbody>
              {data.data.map((entry) => (
                <tr key={entry._id}>
                  <td>
                    <button className="text-link" onClick={() => setSelected(entry)}>
                      {entry.action}
                    </button>
                  </td>
                  <td>{entry.detail}</td>
                  <td>
                    {entry.actorId
                      ? (names.get(entry.actorId) ?? entry.actorId.slice(0, 8))
                      : "System"}
                  </td>
                  <td>{calendar(entry.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty title="No audit records on this page" />
      )}
      <div className="pagination">
        <button
          className="button secondary small"
          disabled={page === 1}
          onClick={() => setPage(page - 1)}
        >
          Previous
        </button>
        <span>Page {page}</span>
        <button
          className="button secondary small"
          disabled={page >= 500 || (data.data?.length ?? 0) < 50}
          onClick={() => setPage(page + 1)}
        >
          Next
        </button>
      </div>
      {selected && (
        <Inspector title={selected.action} close={() => setSelected(undefined)}>
          <div className="form">
            <p>{selected.detail}</p>
            <div className="data-pair">
              <span>Recorded</span>
              <strong>{calendar(selected.createdAt)}</strong>
            </div>
            <div className="data-pair">
              <span>Actor</span>
              <strong>
                {selected.actorId ? (names.get(selected.actorId) ?? selected.actorId) : "System"}
              </strong>
            </div>
            {selected.targetId && (
              <Field label="Resource ID">
                <input readOnly value={selected.targetId} />
              </Field>
            )}
          </div>
        </Inspector>
      )}
    </Panel>
  );
}
