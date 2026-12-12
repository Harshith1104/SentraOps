import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  Activity,
  CircleAlert,
  Clock,
  Cpu,
  Database,
  FlaskConical,
  GitCommitHorizontal,
  Layers3,
  ArrowUpRight,
  CheckCircle2,
  Network,
  Radio,
  RefreshCw,
  Server,
  Siren,
  Sparkles,
  Timer,
  TrendingUp,
  Zap,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  can,
  type Application,
  type DashboardData,
  type LogEvent,
  type Service,
} from "../../../packages/shared/contracts.js";
import { OperationalTimeline, type OperationalEvent } from "./timeline.js";
import { apiError, queryString, useRead } from "./state.js";
import {
  Badge,
  calendar,
  Empty,
  Heading,
  integer,
  numeric,
  Panel,
  Problem,
  relative,
  Select,
  Skeleton,
  TextLink,
  useWorkspace,
} from "./ui.js";

const ranges = [
  { value: "1", label: "Last hour" },
  { value: "6", label: "Last 6 hours" },
  { value: "24", label: "Last 24 hours" },
  { value: "168", label: "Last 7 days" },
];
const chartModes = ["Requests", "Error rate", "Latency", "Availability"] as const;
type ChartMode = (typeof chartModes)[number];
const keys: Record<
  ChartMode,
  { key: "requests" | "errorRate" | "avgLatency" | "availability"; units: string; color: string }
> = {
  Requests: { key: "requests", units: "", color: "var(--accent)" },
  "Error rate": { key: "errorRate", units: "%", color: "var(--danger)" },
  Latency: { key: "avgLatency", units: " ms", color: "var(--blue)" },
  Availability: { key: "availability", units: "%", color: "var(--purple)" },
};
const states = [
  { key: "healthy", label: "Healthy", color: "var(--accent)" },
  { key: "degraded", label: "Degraded", color: "var(--warning)" },
  { key: "down", label: "Down", color: "var(--danger)" },
  { key: "unknown", label: "No signal", color: "var(--dim)" },
];
const clockFormat = new Intl.DateTimeFormat("en", {
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});
const dayFormat = new Intl.DateTimeFormat("en", { month: "short", day: "numeric" });
const chartTime = (value: string, hours: string) =>
  (hours === "168" ? dayFormat : clockFormat).format(new Date(value));
const severityOrder = ["critical", "high", "medium", "low"];
const healthOrder = ["down", "degraded", "unknown", "healthy"];

function timelineEntries(data: DashboardData, hours: string, errors?: LogEvent[]) {
  const events: OperationalEvent[] = [
    ...data.deployments.map((item) => ({
      id: item._id,
      at: item.at,
      title: item.version,
      detail: item.message || item.environment,
      href: "/deployments?record=" + item._id,
      icon: GitCommitHorizontal,
    })),
    ...data.investigations.map((item) => ({
      id: item._id,
      at: item.createdAt,
      title: item.title,
      detail: item.serviceName,
      href: "/investigations?record=" + item._id,
      icon: Sparkles,
      state: item.state,
    })),
    ...(errors ?? []).slice(0, 4).map((item) => ({
      id: item._id,
      at: item.at,
      title: item.message ?? "Error log",
      detail: item.serviceName,
      href: "/logs?record=" + item._id,
      icon: CircleAlert,
    })),
  ];
  for (const item of data.incidents) {
    const href = "/incidents/" + item._id;
    events.push({
      id: item._id,
      at: item.detectedAt,
      title: item.title,
      detail: item.serviceName,
      href,
      icon: Siren,
      state: item.severity,
    });
    const milestones = [
      [item.acknowledgedAt, "Incident acknowledged"],
      [item.recoveredAt, "Signal recovered"],
      [item.resolvedAt, "Incident resolved"],
    ] as const;
    for (const [at, title] of milestones) {
      if (at)
        events.push({
          id: item._id + title,
          at,
          title,
          detail: item.serviceName,
          href,
          icon: CheckCircle2,
        });
    }
  }
  const since = Date.now() - Number(hours) * 3600000;
  return events
    .filter((item) => Date.parse(item.at) >= since)
    .sort((a, b) => b.at.localeCompare(a.at));
}
export function Dashboard({ detail = false }: { detail?: boolean }) {
  const { org, path, environment, live } = useWorkspace();
  const [url, setUrl] = useSearchParams();
  const hours = ranges.find((range) => range.value === url.get("hours"))?.value ?? "24";
  const application = url.get("appId") ?? "";
  const service = url.get("serviceId") ?? "";
  const [mode, setMode] = useState<ChartMode>("Requests");
  const [showErrors, setShowErrors] = useState(false);
  const apps = useRead<Application[]>(path("/applications"));
  const serviceItems = useRead<Service[]>(
    path("/services") + queryString({ appId: application, environment }),
  );
  const query = queryString({ hours, appId: application, serviceId: service, environment });
  const result = useRead<DashboardData>(path("/dashboard") + query, {
    pollingInterval: live ? 25000 : 5000,
  });
  const errors = useRead<{ items: LogEvent[] }>(
    path("/logs") +
      queryString({ hours, appId: application, serviceId: service, environment, level: "ERROR" }),
    { skip: !showErrors },
  );
  const data = result.data;
  const points = data?.points ?? [];
  const times = points.map((point) => Date.parse(point.at));
  const markers = (data?.deployments ?? []).flatMap((deployment) => {
    if (deployment.source === "github-push") return [];
    const deployedAt = Date.parse(deployment.at);
    let left = 0;
    let right = times.length;
    while (left < right) {
      const middle = Math.floor((left + right) / 2);
      if (times[middle] <= deployedAt) left = middle + 1;
      else right = middle;
    }
    return left > 0 ? [{ ...deployment, bucket: points[left - 1].at }] : [];
  });
  const loading = !data && result.isFetching;
  function setFilter(key: string, value: string) {
    const params = new URLSearchParams(url);
    if (value) params.set(key, value);
    else params.delete(key);
    if (key === "appId") params.delete("serviceId");
    setUrl(params);
  }
  const currentMetric = keys[mode];
  const health = states.map((state) => ({ ...state, count: data?.health[state.key] ?? 0 }));
  const total = data?.totals.services ?? 0;
  const totals = data?.totals;
  const recentIncidents = [...(data?.incidents ?? [])].sort(
    (a, b) =>
      Number(a.status === "resolved") - Number(b.status === "resolved") ||
      severityOrder.indexOf(a.severity) - severityOrder.indexOf(b.severity) ||
      b.detectedAt.localeCompare(a.detectedAt),
  );
  const services = [...(data?.services ?? [])]
    .sort((a, b) => healthOrder.indexOf(a.health) - healthOrder.indexOf(b.health))
    .slice(0, 5);
  const timeline = data
    ? timelineEntries(data, hours, showErrors ? errors.data?.items : undefined)
    : [];
  const cards = [
    {
      label: "Active incidents",
      value: totals ? numeric(totals.active) : "—",
      icon: Siren,
      tone: totals?.critical ? "red" : totals?.active ? "amber" : "teal",
      detail: totals?.active ? totals.critical + " critical" : "Open and in progress",
    },
    {
      label: "Total services",
      value: totals ? numeric(totals.services) : "—",
      icon: Server,
      tone: "blue",
      detail: totals
        ? totals.applications + " " + (totals.applications === 1 ? "application" : "applications")
        : "Registered services",
    },
    {
      label: "Request volume",
      value: totals ? numeric(totals.requests) : "—",
      icon: Activity,
      tone: "teal",
      detail: "Requests in selected window",
    },
    {
      label: "Error rate",
      value: numeric(totals?.errorRate, "%", 2),
      icon: CircleAlert,
      tone: "amber",
      detail: "Share of requests with HTTP 5xx",
    },
    {
      label: "Avg. response time",
      value: numeric(totals?.avgLatency, " ms"),
      icon: Timer,
      tone: "purple",
      detail: "Mean request duration",
    },
  ];
  return (
    <>
      <div className="dashboard-heading">
        <div className="dashboard-context">
          {org.demo ? (
            <span className="demo-label">
              <FlaskConical size={14} /> Demo workspace
            </span>
          ) : (
            <span className="context-label">
              <Layers3 size={14} /> Monitoring
            </span>
          )}
        </div>
        <Heading
          title={detail ? "Observability" : "Overview"}
          text={
            detail
              ? "Inspect request, resource, and reliability metrics by service."
              : "Service health, telemetry, and incident activity across your workspace."
          }
          action={
            <>
              <span className={"live-label" + (live ? " is-live" : "")}>
                <span className="signal" />
                {live ? "Live updates" : "Polling"}
              </span>
              <button
                className="icon-button bordered"
                aria-label="Refresh dashboard"
                title="Refresh dashboard"
                disabled={result.isFetching}
                onClick={() => void result.refetch()}
              >
                <RefreshCw size={16} className={result.isFetching ? "rotating" : ""} />
              </button>
            </>
          }
        />
      </div>
      <div className="toolbar dashboard-tools">
        <div className="toolbar-left">
          <span className="toolbar-icon" title="Time range">
            <Clock size={16} />
          </span>
          <Select
            label="Time range"
            value={hours}
            onChange={(value) => setFilter("hours", value)}
            options={ranges}
          />
          <Select
            label="Application filter"
            value={application}
            onChange={(value) => setFilter("appId", value)}
            options={[
              { value: "", label: "All applications" },
              ...(apps.data ?? []).map((entry) => ({ value: entry._id, label: entry.name })),
            ]}
          />
          <Select
            label="Service filter"
            value={service}
            onChange={(value) => setFilter("serviceId", value)}
            options={[
              { value: "", label: "All services" },
              ...(serviceItems.data ?? []).map((entry) => ({
                value: entry._id,
                label: entry.name,
              })),
            ]}
          />
        </div>
        {org.demo && (
          <Link className="button secondary small" to="/demo">
            <FlaskConical size={15} /> Open Demo Lab
          </Link>
        )}
      </div>
      {result.error && (
        <Problem message={apiError(result.error)} retry={() => void result.refetch()} />
      )}
      <div className="stat-grid metric-ledger">
        {cards.map(({ label, value, icon: Icon, tone, detail }) => (
          <article key={label} className="stat-card" data-tone={tone}>
            <div className="stat-label">
              <span className={"stat-icon " + tone}>
                <Icon size={16} />
              </span>
              <span>{label}</span>
            </div>
            <div className="stat-value">{value}</div>
            <p>{detail}</p>
          </article>
        ))}
      </div>
      <div className="dashboard-graphs command-grid">
        <Panel
          title="Request activity"
          subtitle="Request volume and response quality over time"
          className="activity-panel"
          action={
            <div className="segments" role="group" aria-label="Chart metric">
              {chartModes.map((item) => (
                <button key={item} aria-pressed={mode === item} onClick={() => setMode(item)}>
                  {item}
                </button>
              ))}
            </div>
          }
        >
          {loading ? (
            <Skeleton lines={5} />
          ) : !totals?.requests ? (
            <Empty
              title="No request observations in this window"
              text="Send telemetry to see activity here."
              action={
                can(org.role, "engineer") &&
                !totals?.requests && (
                  <TextLink to={totals?.applications ? "/services" : "/applications"}>
                    {totals?.applications
                      ? "Open service registry"
                      : "Register your first application"}
                  </TextLink>
                )
              }
            />
          ) : (
            <div className="chart-frame" role="group" aria-label={mode + " time series"}>
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <AreaChart
                  data={data?.points}
                  margin={{ top: 12, right: 10, bottom: 2, left: -13 }}
                >
                  <defs>
                    <linearGradient id="activity-fill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={currentMetric.color} stopOpacity={0.3} />
                      <stop offset="100%" stopColor={currentMetric.color} stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="var(--border)" vertical={false} strokeDasharray="4 4" />
                  <XAxis
                    dataKey="at"
                    interval="preserveStartEnd"
                    minTickGap={46}
                    axisLine={false}
                    tickLine={false}
                    tickMargin={10}
                    tick={{ fill: "var(--muted)", fontSize: 11 }}
                    tickFormatter={(value: string) => chartTime(value, hours)}
                  />
                  <YAxis
                    width={55}
                    allowDecimals={mode === "Error rate"}
                    domain={mode === "Availability" ? [0, 100] : [0, "auto"]}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: "var(--muted)", fontSize: 11 }}
                    tickFormatter={(value: number) => numeric(value, currentMetric.units, 0)}
                  />
                  <Tooltip
                    contentStyle={{
                      background: "var(--panel)",
                      border: "1px solid var(--border)",
                      borderRadius: 8,
                    }}
                    labelStyle={{ color: "var(--muted)" }}
                    labelFormatter={(value) => calendar(String(value))}
                    formatter={(value) => [
                      numeric(
                        Number(value),
                        currentMetric.units,
                        currentMetric.units === "%" ? 2 : 0,
                      ),
                      mode,
                    ]}
                  />
                  <Area
                    dataKey={currentMetric.key}
                    type="linear"
                    stroke={currentMetric.color}
                    fill="url(#activity-fill)"
                    strokeWidth={2.3}
                    dot={false}
                    activeDot={{ r: 4, stroke: "var(--panel)", strokeWidth: 2 }}
                    isAnimationActive={false}
                  />
                  {[...new Set(markers.map((marker) => marker.bucket))].map((bucket) => (
                    <ReferenceLine
                      key={bucket}
                      x={bucket}
                      stroke="var(--muted)"
                      strokeDasharray="3 4"
                    />
                  ))}
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
          <div className="chart-foot">
            <span>
              <span className="legend-line" style={{ background: currentMetric.color }} />
              {mode}
            </span>
            <span>
              {data?.sampled
                ? "Latest 30,000 observations"
                : data
                  ? integer.format(data.sampleSize) + " observations"
                  : "Telemetry window"}
            </span>
          </div>
          {!!markers.length && (
            <nav aria-label="Deployment markers" className="chart-foot actions">
              {markers.map((marker) => (
                <Link
                  title={calendar(marker.at)}
                  className="text-link"
                  key={marker._id}
                  to={"/deployments?record=" + marker._id}
                >
                  Deployment {marker.version}
                </Link>
              ))}
            </nav>
          )}
          {Boolean(totals?.requests) && (
            <details className="chart-values">
              <summary>View chart values</summary>
              <div
                className="table-wrap"
                role="region"
                tabIndex={0}
                aria-label={mode + " chart values"}
              >
                <table>
                  <thead>
                    <tr>
                      <th>Window start</th>
                      <th>{mode}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data?.points.map((point) => (
                      <tr key={point.at}>
                        <td>
                          <time dateTime={point.at}>{calendar(point.at)}</time>
                        </td>
                        <td>
                          {numeric(
                            point[currentMetric.key],
                            currentMetric.units,
                            currentMetric.units === "%" ? 2 : 0,
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          )}
        </Panel>
        <Panel
          title="Incident watch"
          subtitle={totals ? totals.active + " active in scope" : undefined}
          className="incident-watch"
          action={<TextLink to="/incidents">View incidents</TextLink>}
        >
          {data && (
            <ul className="severity-summary" aria-label="Active incidents by severity">
              {Object.entries(data.incidentSeverity).map(([severity, count]) => (
                <li key={severity}>
                  <Badge value={severity} /> <strong>{count}</strong>
                </li>
              ))}
            </ul>
          )}
          {loading ? (
            <Skeleton />
          ) : recentIncidents.length ? (
            <div className="compact-list">
              {recentIncidents.slice(0, 4).map((entry) => (
                <Link key={entry._id} to={"/incidents/" + entry._id} className="watch-row">
                  <span className={"incident-symbol " + entry.severity}>
                    <Siren size={16} />
                  </span>
                  <span className="row-copy">
                    <strong>{entry.title}</strong>
                    <small>
                      {entry.serviceName} · {relative(entry.detectedAt)}
                    </small>
                  </span>
                  {entry.status === "resolved" && <Badge value="resolved" />}
                  <ArrowUpRight size={14} />
                </Link>
              ))}
            </div>
          ) : (
            <Empty
              title="No incidents in this scope"
              text="Triggered monitoring rules will appear here."
            />
          )}
        </Panel>
      </div>
      <div className="dashboard-bottom command-grid">
        <Panel
          title="Service health"
          subtitle="Latest recorded state"
          className="health-panel"
          action={<TextLink to="/services">Service topology</TextLink>}
        >
          {loading ? (
            <Skeleton />
          ) : !total ? (
            <Empty title="No services in scope" text="Register a service to monitor its health." />
          ) : (
            <>
              <div className="health-overview">
                <div className="health-meter" aria-hidden="true">
                  {health
                    .filter((item) => item.count > 0)
                    .map((item) => (
                      <span key={item.key} style={{ flex: item.count, background: item.color }} />
                    ))}
                </div>
                <ul className="health-meter-legend">
                  {health.map((item) => (
                    <li key={item.key}>
                      <i style={{ background: item.color }} />
                      {item.label} <strong>{item.count}</strong>
                    </li>
                  ))}
                </ul>
              </div>
              {services.map((item) => (
                <div className="service-health-row" key={item._id}>
                  <Network size={15} />
                  <Link to={"/services?record=" + item._id}>{item.name}</Link>
                  <Badge value={item.health} />
                  <Link className="text-link" to={"/logs?serviceId=" + item._id}>
                    Logs
                  </Link>
                </div>
              ))}
            </>
          )}
        </Panel>
        <Panel
          title="Operational timeline"
          subtitle="Events in the selected time window"
          className="overview-timeline"
          action={
            <button
              className="button secondary small"
              aria-pressed={showErrors}
              onClick={() => setShowErrors(!showErrors)}
            >
              {showErrors ? "Hide error logs" : "Show error logs"}
            </button>
          }
        >
          {showErrors && errors.error && (
            <Problem message={apiError(errors.error)} retry={() => void errors.refetch()} />
          )}
          {loading ? <Skeleton /> : <OperationalTimeline entries={timeline} />}
        </Panel>
      </div>
      <Panel
        title="Reliability & resources"
        subtitle="Request availability is calculated from observed HTTP responses."
        className="reliability"
      >
        <div className="reliability-grid">
          {[
            { icon: Radio, label: "Availability", value: numeric(totals?.availability, "%", 2) },
            { icon: TrendingUp, label: "p95 latency", value: numeric(totals?.p95, " ms") },
            { icon: Zap, label: "p99 latency", value: numeric(totals?.p99, " ms") },
            { icon: Cpu, label: "Average CPU", value: numeric(totals?.cpu, "%", 1) },
            { icon: Database, label: "Average memory", value: numeric(totals?.memoryMb, " MB") },
          ].map(({ icon: Icon, label, value }) => (
            <div key={label}>
              <Icon size={17} />
              <span>{label}</span>
              <strong>{value}</strong>
            </div>
          ))}
        </div>
      </Panel>
    </>
  );
}
