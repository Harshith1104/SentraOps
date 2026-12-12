import { lazy, Suspense, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import {
  Activity,
  BookOpen,
  CheckCircle2,
  Clock,
  FileText,
  GitBranch,
  ListTree,
  LoaderCircle,
  Network,
  Play,
  Printer,
  Radio,
  Siren,
  Sparkles,
  XCircle,
} from "lucide-react";
import {
  can,
  transitions,
  type Evidence,
  type EvaluationBenchmark,
  type Incident,
  type IncidentStatus,
  type Investigation,
  type InvestigationEvaluationSummary,
  investigationConfiguration,
  type Role,
  type TimelineEvent,
} from "../../../packages/shared/contracts.js";
import { apiError, download, queryString, useRead, useWrite } from "./state.js";
import {
  Badge,
  calendar,
  Empty,
  Field,
  form,
  Heading,
  Inspector,
  Pagination,
  Panel,
  Problem,
  relative,
  Select,
  Skeleton,
  Submit,
  TextLink,
  titleCase,
  useToast,
  useWorkspace,
} from "./ui.js";

interface Member {
  _id: string;
  userId: string;
  role: Role;
  user?: { name: string };
}
interface IncidentBundle {
  incident: Incident;
  timeline: TimelineEvent[];
  investigations: Investigation[];
}
const statuses = ["open", "acknowledged", "investigating", "mitigated", "resolved"];
const severities = ["critical", "high", "medium", "low"];

export function IncidentsPage() {
  const { path, environment, live } = useWorkspace();
  const [status, setStatus] = useState("");
  const [severity, setSeverity] = useState("");
  const [page, setPage] = useState(1);
  const query = useRead<{ items: Incident[]; count: number; page: number }>(
    path("/incidents") + queryString({ status, severity, environment, page }),
    { pollingInterval: live ? 0 : 7000 },
  );
  return (
    <>
      <Heading
        title="Incidents"
        text="Triage operational issues detected from service telemetry."
        action={
          <Link className="button secondary" to="/settings?tab=rules">
            <Radio size={16} /> Monitoring rules
          </Link>
        }
      />
      <div className="toolbar">
        <Select
          label="Incident status"
          value={status}
          onChange={(value) => {
            setStatus(value);
            setPage(1);
          }}
          options={[
            { value: "", label: "All statuses" },
            ...statuses.map((value) => ({ value, label: titleCase(value) })),
          ]}
        />
        <Select
          label="Incident severity"
          value={severity}
          onChange={(value) => {
            setSeverity(value);
            setPage(1);
          }}
          options={[
            { value: "", label: "All severities" },
            ...severities.map((value) => ({ value, label: titleCase(value) })),
          ]}
        />
      </div>
      {query.error && (
        <Problem message={apiError(query.error)} retry={() => void query.refetch()} />
      )}
      <Panel>
        {query.isLoading || (query.isFetching && !query.data) ? (
          <Skeleton lines={6} />
        ) : query.data?.items.length ? (
          <>
            <div className="table-wrap" role="region" aria-label="Incident records" tabIndex={0}>
              <table>
                <thead>
                  <tr>
                    <th>Incident</th>
                    <th>Severity</th>
                    <th>Status</th>
                    <th>Environment</th>
                    <th>Detected</th>
                  </tr>
                </thead>
                <tbody>
                  {query.data.items.map((item) => (
                    <tr key={item._id}>
                      <td>
                        <Link className="table-title" to={"/incidents/" + item._id}>
                          <span className={"incident-symbol " + item.severity}>
                            <Siren size={16} />
                          </span>
                          <span>
                            <strong>{item.title}</strong>
                            <small>{item.serviceName}</small>
                          </span>
                        </Link>
                      </td>
                      <td>
                        <Badge value={item.severity} />
                      </td>
                      <td>
                        <Badge value={item.status} />
                      </td>
                      <td>{titleCase(item.environment)}</td>
                      <td title={calendar(item.detectedAt)}>{relative(item.detectedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={query.data.page} total={query.data.count} onChange={setPage} />
          </>
        ) : (
          <Empty
            title="No matching incidents"
            text="Incidents appear when a monitoring rule detects a threshold breach."
          />
        )}
      </Panel>
    </>
  );
}

const RemediationPanel = lazy(() =>
  import("./remediation-panel.js").then(({ RemediationPanel }) => ({ default: RemediationPanel })),
);
const IncidentReplay = lazy(() =>
  import("./incident-replay.js").then(({ IncidentReplay }) => ({ default: IncidentReplay })),
);
export function IncidentDetail() {
  const { incidentId = "" } = useParams();
  return <IncidentDetailView key={incidentId} incidentId={incidentId} />;
}
function IncidentDetailView({ incidentId }: { incidentId: string }) {
  const { org, path, live } = useWorkspace();
  const url = path("/incidents/" + incidentId);
  const data = useRead<IncidentBundle>(url, { pollingInterval: live ? 15000 : 3500 });
  const members = useRead<Member[]>(path("/settings/members"));
  const [write, result] = useWrite();
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [comment, setComment] = useState("");
  const [selectedEvidence, setSelectedEvidence] = useState<EvidenceSelection>();
  const [section, setSection] = useSearchParams();
  const requestedTab = section.get("tab");
  const tab =
    requestedTab === "investigation" || requestedTab === "replay" ? requestedTab : "activity";
  function setTab(next: "activity" | "investigation" | "replay") {
    setSection((current) => {
      const updated = new URLSearchParams(current);
      if (next === "activity") updated.delete("tab");
      else updated.set("tab", next);
      return updated;
    });
  }
  const [configuration, setConfiguration] = useState("agentic");
  const [resolutionOpen, setResolutionOpen] = useState(false);
  const toast = useToast();
  const allowed = can(org.role, "engineer");
  const incident = data.data?.incident;
  const investigation = data.data?.investigations[0];
  async function mutate(route: string, method: string, body: unknown, message: string) {
    setError("");
    try {
      await write({ url: route, method, body }).unwrap();
      toast(message);
      return true;
    } catch (error) {
      setError(apiError(error));
      return false;
    }
  }
  async function statusChange(status: IncidentStatus) {
    if (status === "resolved") {
      setResolutionOpen(true);
      setNote(incident?.resolution ?? "");
      return;
    }
    await mutate(url, "PATCH", { status }, "Incident " + status);
  }
  async function resolve() {
    if (await mutate(url, "PATCH", { status: "resolved", resolution: note }, "Incident resolved"))
      setResolutionOpen(false);
  }
  async function requestInvestigation() {
    if (await mutate(url + "/investigations", "POST", { configuration }, "Investigation queued"))
      setTab("investigation");
  }
  async function exportReport(format: "md" | "json", snapshot = false) {
    try {
      await download(
        url + "/postmortem?format=" + format + (snapshot ? "&snapshot=resolution" : ""),
        (snapshot ? "resolution-snapshot." : "postmortem.") + format,
      );
    } catch (error) {
      setError(apiError(error));
    }
  }
  if (data.error)
    return (
      <>
        <TextLink to="/incidents">All incidents</TextLink>
        <Problem message={apiError(data.error)} retry={() => void data.refetch()} />
      </>
    );
  if (!incident)
    return (
      <Panel>
        <Skeleton lines={7} />
      </Panel>
    );
  const running = investigation?.state === "queued" || investigation?.state === "running";
  return (
    <>
      <div className="local-breadcrumb">
        <TextLink to="/incidents">Incidents</TextLink>
        <span>/</span>
        <code>{incident._id.slice(0, 8).toUpperCase()}</code>
      </div>
      <Heading
        title={incident.title}
        text={incident.serviceName + " · " + titleCase(incident.environment)}
        action={
          <>
            {allowed && incident.status === "open" && (
              <button
                className="button secondary"
                disabled={result.isLoading}
                onClick={() => void statusChange("acknowledged")}
              >
                Acknowledge
              </button>
            )}
            {allowed && (
              <Select
                label="Investigation configuration"
                value={configuration}
                onChange={setConfiguration}
                options={investigationConfiguration.options.map((value) => ({
                  value,
                  label: titleCase(value),
                }))}
                disabled={result.isLoading || running}
              />
            )}
            {allowed && (
              <button
                className="button primary"
                onClick={() => void requestInvestigation()}
                disabled={result.isLoading || running}
              >
                <Sparkles size={17} />
                {running
                  ? "Investigation running"
                  : investigation
                    ? "Re-run investigation"
                    : "Run investigation"}
              </button>
            )}
          </>
        }
      />
      {error && <Problem message={error} />}
      <div className="incident-layout investigation-workstation">
        <div className="stack incident-context">
          <Panel title="Incident context">
            <div className="padded">
              <div className="actions">
                <Badge value={incident.severity} />
                <Badge value={incident.status} />
                {incident.recoveredAt && <Badge value="healthy" text="Signal recovered" />}
              </div>
              <p>{incident.description}</p>
              <div className="data-pair">
                <span>Duration</span>
                <strong>{incidentDuration(incident)}</strong>
              </div>
              <div className="actions">
                <Link className="text-link" to={"/logs?serviceId=" + incident.serviceId}>
                  <ListTree size={15} /> Related logs
                </Link>
                <Link className="text-link" to={"/observability?serviceId=" + incident.serviceId}>
                  <Activity size={15} /> Service metrics
                </Link>
                <Link
                  className="text-link"
                  to={"/services?impact=" + incident.serviceId + "&incident=" + incident._id}
                >
                  Potential blast radius
                </Link>
              </div>
            </div>
          </Panel>
          <Panel title="Response">
            <div className="padded form">
              <div className="data-pair">
                <span>Detected</span>
                <strong>{calendar(incident.detectedAt)}</strong>
              </div>
              <div className="data-pair">
                <span>Acknowledged</span>
                <strong>{calendar(incident.acknowledgedAt)}</strong>
              </div>
              <div className="data-pair">
                <span>Resolved</span>
                <strong>{calendar(incident.resolvedAt)}</strong>
              </div>
              {allowed ? (
                <>
                  <Field label="Assigned engineer">
                    <select
                      value={incident.assigneeId ?? ""}
                      disabled={result.isLoading}
                      onChange={(event) =>
                        void mutate(
                          url,
                          "PATCH",
                          { assigneeId: event.target.value || null },
                          "Assignment updated",
                        )
                      }
                    >
                      <option value="">Unassigned</option>
                      {members.data
                        ?.filter((entry) => can(entry.role, "engineer"))
                        .map((entry) => (
                          <option value={entry.userId} key={entry._id}>
                            {entry.user?.name ?? entry.userId}
                          </option>
                        ))}
                    </select>
                  </Field>
                  {transitions[incident.status].length > 0 && (
                    <Field label="Change status">
                      <select
                        value={incident.status}
                        disabled={result.isLoading}
                        onChange={(event) =>
                          void statusChange(event.target.value as IncidentStatus)
                        }
                      >
                        <option value={incident.status}>{titleCase(incident.status)}</option>
                        {transitions[incident.status].map((entry) => (
                          <option value={entry} key={entry}>
                            {titleCase(entry)}
                          </option>
                        ))}
                      </select>
                    </Field>
                  )}
                  {incident.status !== "resolved" && !resolutionOpen && (
                    <button
                      className="button secondary"
                      onClick={() => void statusChange("resolved")}
                    >
                      <CheckCircle2 size={16} /> Resolve incident
                    </button>
                  )}
                </>
              ) : (
                <div className="data-pair">
                  <span>Assigned engineer</span>
                  <strong>
                    {members.data?.find((entry) => entry.userId === incident.assigneeId)?.user
                      ?.name ?? "Unassigned"}
                  </strong>
                </div>
              )}
              {resolutionOpen && (
                <form className="form" onSubmit={form(() => void resolve())}>
                  <Field label="Resolution notes">
                    <textarea
                      autoFocus
                      rows={4}
                      required
                      maxLength={3000}
                      value={note}
                      onChange={(event) => setNote(event.target.value)}
                    />
                  </Field>
                  <div className="actions">
                    <Submit busy={result.isLoading}>Confirm resolution</Submit>
                    <button
                      type="button"
                      className="button ghost"
                      onClick={() => setResolutionOpen(false)}
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}
              {incident.resolution && (
                <div className="resolution-notes">
                  <strong>Resolution notes</strong>
                  <p>{incident.resolution}</p>
                </div>
              )}
            </div>
          </Panel>
        </div>
        <div className="stack investigation-main">
          <div className="tabs" aria-label="Incident sections">
            <button aria-pressed={tab === "activity"} onClick={() => setTab("activity")}>
              <Clock size={16} /> Activity
            </button>
            <button aria-pressed={tab === "investigation"} onClick={() => setTab("investigation")}>
              <Sparkles size={16} /> Investigation
            </button>
            <button aria-pressed={tab === "replay"} onClick={() => setTab("replay")}>
              <Play size={16} /> Replay
            </button>
          </div>
          {tab === "replay" ? (
            <Suspense fallback={<Skeleton />}>
              <IncidentReplay key={incidentId} incidentId={incidentId} />
            </Suspense>
          ) : tab === "activity" ? (
            <Panel
              title="Incident timeline"
              subtitle="Lifecycle changes, notes, and investigations"
            >
              {allowed && (
                <form
                  className="form comment-form"
                  onSubmit={form(async () => {
                    if (await mutate(url + "/comments", "POST", { text: comment }, "Comment added"))
                      setComment("");
                  })}
                >
                  <Field label="Add a comment">
                    <textarea
                      required
                      maxLength={3000}
                      rows={2}
                      value={comment}
                      onChange={(event) => setComment(event.target.value)}
                    />
                  </Field>
                  <Submit busy={result.isLoading}>Post comment</Submit>
                </form>
              )}
              {data.data?.timeline.length ? (
                <ol className="timeline">
                  {data.data.timeline.map((entry) => (
                    <li key={entry._id}>
                      <span className="timeline-dot" />
                      <div>
                        <strong>{entry.action}</strong>
                        <p>{entry.detail}</p>
                      </div>
                      <time title={calendar(entry.createdAt)}>{relative(entry.createdAt)}</time>
                    </li>
                  ))}
                </ol>
              ) : (
                <Empty title="No timeline events recorded" />
              )}
            </Panel>
          ) : investigation ? (
            <InvestigationView
              record={investigation}
              incident={incident}
              inspectEvidence={setSelectedEvidence}
            />
          ) : (
            <Panel>
              <Empty
                title="No investigation has run"
                text="Run an investigation to gather evidence and evaluate hypotheses."
              />
            </Panel>
          )}
        </div>
        <aside className="stack investigation-sidebar" aria-label="Incident resources">
          {investigation?.evidence?.length ? (
            <EvidenceInspector
              key={investigation._id}
              sources={investigation.evidence}
              report={investigation.report}
              selected={selectedEvidence}
              select={setSelectedEvidence}
            />
          ) : null}
          {org.demo && tab === "investigation" && (
            <Suspense fallback={<Skeleton lines={2} />}>
              <RemediationPanel
                incident={incident}
                investigationId={
                  data.data?.investigations.find((item) => item.state === "completed")?._id
                }
              />
            </Suspense>
          )}
          <Panel title="Postmortem">
            <div className="padded form">
              <button className="button secondary" onClick={() => void exportReport("md")}>
                <FileText size={16} /> Export Markdown
              </button>
              <button className="button secondary" onClick={() => void exportReport("json")}>
                <FileText size={16} /> Export JSON
              </button>
              {incident.reportState === "ready" && (
                <button className="button secondary" onClick={() => void exportReport("md", true)}>
                  <FileText size={16} /> Export resolution snapshot
                </button>
              )}
              {incident.reportState === "pending" && (
                <p className="muted">Archiving the resolution snapshot…</p>
              )}
              {incident.reportState === "failed" && (
                <p className="muted">
                  The resolution snapshot could not be archived. The current incident report is
                  still available.
                </p>
              )}
              <button className="button secondary" onClick={() => window.print()}>
                <Printer size={16} /> Print incident
              </button>
            </div>
          </Panel>
        </aside>
      </div>
    </>
  );
}

function incidentDuration(incident: Incident) {
  const minutes = Math.max(
    0,
    Math.floor(
      ((incident.resolvedAt ? Date.parse(incident.resolvedAt) : Date.now()) -
        Date.parse(incident.detectedAt)) /
        60000,
    ),
  );
  if (minutes < 1) return "< 1 min";
  if (minutes < 60) return minutes + " min";
  return Math.floor(minutes / 60) + " h " + (minutes % 60) + " min";
}

type EvidenceSelection = { id: string; quote?: string };

function EvidenceInspector({
  sources,
  report,
  selected,
  select,
}: {
  sources: Evidence[];
  report: Investigation["report"];
  selected?: EvidenceSelection;
  select: (source?: EvidenceSelection) => void;
}) {
  const [type, setType] = useState("");
  const shown = type ? sources.filter((item) => item.type === type) : sources;
  const entry = sources.find((item) => item.id === selected?.id);
  const quote =
    selected?.quote ??
    (entry &&
      report?.hypotheses.find((item) => item.supportQuotes?.[entry.id])?.supportQuotes?.[entry.id]);
  const excerptStart = entry && quote ? entry.content.indexOf(quote) : -1;
  return (
    <Panel title="Evidence inspector" subtitle={sources.length + " sources collected"}>
      <details className="evidence-index">
        <summary>Browse evidence</summary>
        <label className="source-filter">
          Evidence type
          <select value={type} onChange={(event) => setType(event.currentTarget.value)}>
            <option value="">All records</option>
            {[...new Set(sources.map((item) => item.type))].map((kind) => (
              <option key={kind} value={kind}>
                {titleCase(kind)}
              </option>
            ))}
          </select>
        </label>
        {shown.map((item) => (
          <button
            key={item.id}
            onClick={(event) => {
              event.currentTarget.focus({ preventScroll: true });
              select({ id: item.id });
            }}
            aria-haspopup="dialog"
          >
            <span>{item.title}</span>
            <small>{[titleCase(item.type), item.service].filter(Boolean).join(" · ")}</small>
          </button>
        ))}
      </details>
      {entry && (
        <Inspector title={entry.title} close={() => select(undefined)}>
          <div className="form">
            <span className="mono muted">
              {[titleCase(entry.type), entry.service].filter(Boolean).join(" · ")}
            </span>
            <p className="inspector-data">
              {excerptStart >= 0 && quote ? (
                <>
                  {entry.content.slice(0, excerptStart)}
                  <mark className="evidence-highlight">{quote}</mark>
                  {entry.content.slice(excerptStart + quote.length)}
                </>
              ) : (
                entry.content
              )}
            </p>
            <Link className="button secondary" to={entry.href} onClick={() => select(undefined)}>
              Open source record
            </Link>
          </div>
        </Inspector>
      )}
    </Panel>
  );
}

const evidenceIcons = {
  incident: Siren,
  log: ListTree,
  metric: Activity,
  deployment: GitBranch,
  service: Network,
  runbook: BookOpen,
  trace: Radio,
};
export function SourceList({
  sources,
  compact = false,
}: {
  sources: Evidence[];
  compact?: boolean;
}) {
  return (
    <div className={compact ? "source-list compact" : "source-list"}>
      {sources.map((entry) => {
        const Icon = evidenceIcons[entry.type];
        return (
          <Link key={entry.id} className="source-card" to={entry.href}>
            <span className="source-icon">
              <Icon size={15} />
            </span>
            <span>
              <strong>{entry.title}</strong>
              <small>
                {titleCase(entry.type)}
                {!compact && " · " + entry.content}
              </small>
            </span>
          </Link>
        );
      })}
    </div>
  );
}
function InvestigationView({
  record,
  incident,
  inspectEvidence,
}: {
  record: Investigation;
  incident?: Incident;
  inspectEvidence?: (source: EvidenceSelection) => void;
}) {
  const { org, path } = useWorkspace();
  const [write, result] = useWrite();
  const toast = useToast();
  const [error, setError] = useState("");
  const [show, setShow] = useState("report");
  const sourceMap = new Map(record.evidence?.map((entry) => [entry.id, entry]));
  const report = record.report;
  const active = record.state === "queued" || record.state === "running";
  const canReview = can(org.role, "engineer");
  function lookup(ids: string[]) {
    return ids.flatMap((id) => {
      const source = sourceMap.get(id);
      return source ? [source] : [];
    });
  }
  async function act(action: "cancel" | "approve" | "reject") {
    setError("");
    try {
      await write({
        url: path("/investigations/" + record._id),
        method: "PATCH",
        body: { action },
      }).unwrap();
      toast(action === "cancel" ? "Investigation cancelled" : "Review recorded");
    } catch (error) {
      setError(apiError(error));
    }
  }
  return (
    <div className="stack">
      <Panel
        title="Evidence investigation"
        subtitle={incident?.serviceName}
        action={<Badge value={record.state} />}
        className="investigation-brief"
      >
        <div className="padded">
          <dl className="investigation-execution">
            <div>
              <dt>Provider</dt>
              <dd>
                {record.mode === "deterministic"
                  ? "Deterministic evidence analysis"
                  : record.mode
                    ? titleCase(record.mode)
                    : "Awaiting analysis"}
                {record.model && <small>{record.model}</small>}
              </dd>
            </div>
            <div>
              <dt>Configuration</dt>
              <dd>{titleCase(record.configuration ?? "agentic")}</dd>
            </div>
            {record.elapsedMs !== undefined && (
              <div>
                <dt>Execution time</dt>
                <dd>{(record.elapsedMs / 1000).toFixed(2)} s</dd>
              </div>
            )}
          </dl>
          {error && <Problem message={error} />}
          {active && (
            <div className="inline-banner">
              <LoaderCircle className="rotating" size={17} />
              <span>
                {record.state === "queued"
                  ? "Waiting for an investigation worker…"
                  : "The investigation worker is running…"}
              </span>
              {canReview && (
                <button
                  className="button secondary small"
                  disabled={result.isLoading}
                  onClick={() => void act("cancel")}
                >
                  Cancel investigation
                </button>
              )}
            </div>
          )}
          {record.state === "failed" && (
            <Problem message="The investigation failed. Open the incident to retry." />
          )}
          {record.state === "cancelled" && (
            <p className="muted">This investigation was cancelled.</p>
          )}
          {report && (
            <>
              <div className="investigation-outcome">
                <Badge
                  value={report.status === "insufficient_evidence" ? "high" : "healthy"}
                  text={
                    report.status === "insufficient_evidence"
                      ? "Insufficient evidence"
                      : "Findings available"
                  }
                />
                <p>{report.summary}</p>
              </div>
              <dl className="investigation-summary">
                <div>
                  <dt>Hypotheses</dt>
                  <dd>{report.hypotheses.length}</dd>
                </div>
                <div>
                  <dt>Sources collected</dt>
                  <dd>{record.evidence?.length ?? 0}</dd>
                </div>
                <div>
                  <dt>Verification</dt>
                  <dd>
                    {record.verification?.method === "exact-excerpt"
                      ? "Exact excerpts"
                      : record.verification
                        ? "Source scope"
                        : "Unavailable"}
                  </dd>
                </div>
              </dl>
            </>
          )}
        </div>
      </Panel>
      <Panel>
        <div className="tabs inner-tabs" aria-label="Investigation views">
          {[
            ["report", "Report"],
            ["tools", "Tool activity"],
            ["evidence", "Evidence"],
          ].map(([value, label]) => (
            <button key={value} aria-pressed={show === value} onClick={() => setShow(value)}>
              {label}
            </button>
          ))}
        </div>
        <div className="padded">
          {show === "tools" &&
            ((record.tools?.length ?? 0) > 0 ? (
              <ol className="tool-list">
                {record.tools?.map((item) => (
                  <li key={item.tool}>
                    <CheckCircle2 size={17} />
                    <div>
                      <code>{item.tool}</code>
                      <small>
                        {item.count} records · {item.durationMs} ms
                      </small>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <Empty title="No tool activity yet" />
            ))}
          {show === "evidence" &&
            ((record.evidence?.length ?? 0) > 0 ? (
              <SourceList sources={record.evidence ?? []} />
            ) : (
              <Empty title="No evidence available yet" />
            ))}
          {show === "report" &&
            (report ? (
              <>
                <div className="report-section">
                  <h3>Affected components</h3>
                  <p>{report.affectedComponents.join(", ") || "Unconfirmed"}</p>
                </div>
                <div className="report-section">
                  <h3>Diagnostic hypotheses</h3>
                  {report.hypotheses.length ? (
                    report.hypotheses.map((item, index) => {
                      const supporting = lookup(item.supporting);
                      const services = [
                        ...new Set(supporting.flatMap(({ service }) => (service ? [service] : []))),
                      ];
                      return (
                        <div
                          className="hypothesis"
                          key={item.title + item.supporting.join("|") + index}
                        >
                          <h4>{item.title}</h4>
                          {services.length > 0 && (
                            <small className="muted">Observed in {services.join(", ")}</small>
                          )}
                          <p>{item.explanation}</p>
                          <strong className="mini-heading">Supporting evidence</strong>
                          <SourceList compact sources={supporting} />
                          {record.verification?.method === "exact-excerpt" &&
                            Object.keys(item.supportQuotes ?? {}).length > 0 && (
                              <details className="report-section">
                                <summary>Verified source excerpts</summary>
                                {Object.entries(item.supportQuotes ?? {}).map(([id, quote]) => (
                                  <blockquote key={id}>
                                    <p className="mono">{quote}</p>
                                    {inspectEvidence && sourceMap.has(id) ? (
                                      <button
                                        className="button secondary small"
                                        onClick={(event) => {
                                          event.currentTarget.focus({ preventScroll: true });
                                          inspectEvidence({ id, quote });
                                        }}
                                      >
                                        Inspect cited excerpt
                                      </button>
                                    ) : (
                                      <SourceList compact sources={lookup([id])} />
                                    )}
                                  </blockquote>
                                ))}
                              </details>
                            )}
                          <strong className="mini-heading">Contradictory evidence</strong>
                          {item.contradictory.length ? (
                            <SourceList compact sources={lookup(item.contradictory)} />
                          ) : (
                            <p className="muted">No contradictory records cited.</p>
                          )}
                        </div>
                      );
                    })
                  ) : (
                    <p className="muted">The available evidence did not support a hypothesis.</p>
                  )}
                </div>
                <ReportList title="Missing information" items={report.missingInformation} />
                <ReportList title="Limitations" items={report.limitations} />
                <ReportList title="Recommended actions" items={report.recommendedActions} />
                <div className="report-section">
                  <h3>Relevant runbooks</h3>
                  {report.runbooks.length ? (
                    <SourceList compact sources={lookup(report.runbooks)} />
                  ) : (
                    <p className="muted">No runbooks cited.</p>
                  )}
                </div>
                <ReportList title="Risk considerations" items={report.risks} />
                <div className="report-section">
                  <h3>Engineer review</h3>
                  {record.approval && (
                    <Badge
                      value={record.approval === "approved" ? "healthy" : "critical"}
                      text={titleCase(record.approval)}
                    />
                  )}
                  {canReview && (
                    <div className="actions">
                      <button
                        className="button secondary"
                        disabled={result.isLoading || record.approval === "approved"}
                        onClick={() => void act("approve")}
                      >
                        <CheckCircle2 size={16} /> Approve report
                      </button>
                      <button
                        className="button secondary"
                        disabled={result.isLoading || record.approval === "rejected"}
                        onClick={() => void act("reject")}
                      >
                        <XCircle size={16} /> Reject report
                      </button>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <Empty
                title="Report unavailable"
                text={
                  active ? "The report will appear after evidence review completes." : undefined
                }
              />
            ))}
        </div>
      </Panel>
    </div>
  );
}
function ReportList({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div className="report-section">
      <h3>{title}</h3>
      <ul>
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

export function InvestigationsPage() {
  const { path } = useWorkspace();
  const [params, setParams] = useSearchParams();
  const [selectedEvidence, setSelectedEvidence] = useState<EvidenceSelection>();
  const selected = params.get("record");
  const data = useRead<Investigation[]>(
    path("/investigations") + queryString({ record: selected ?? undefined }),
    { pollingInterval: 4500 },
  );
  const record = selected ? data.data?.[0] : undefined;
  const incident = useRead<IncidentBundle>(path("/incidents/" + (record?.incidentId ?? "")), {
    skip: !record,
  });
  return (
    <>
      <Heading
        title="AI Investigations"
        text="Review source-backed reports, investigation tools, and engineer decisions."
        action={
          selected && (
            <button className="button secondary" onClick={() => setParams({})}>
              All investigations
            </button>
          )
        }
      />
      {!selected && (
        <>
          <EvaluationBenchmarks />
          <EvaluationDashboard />
        </>
      )}
      {data.error && <Problem message={apiError(data.error)} retry={() => void data.refetch()} />}
      {data.isLoading ? (
        <Panel>
          <Skeleton />
        </Panel>
      ) : record ? (
        <>
          <div className="toolbar">
            <TextLink to={"/incidents/" + record.incidentId}>Open linked incident</TextLink>
          </div>
          <div className="report-workstation">
            <InvestigationView
              key={record._id}
              record={record}
              incident={incident.data?.incident}
              inspectEvidence={setSelectedEvidence}
            />
            {record.evidence?.length ? (
              <EvidenceInspector
                key={record._id}
                sources={record.evidence}
                report={record.report}
                selected={selectedEvidence}
                select={setSelectedEvidence}
              />
            ) : null}
          </div>
        </>
      ) : data.data?.length ? (
        <Panel>
          <div className="compact-list">
            {data.data.map((item) => (
              <Link
                className="compact-row"
                to={"/investigations?record=" + item._id}
                key={item._id}
              >
                <span className="entity-icon">
                  <Sparkles size={17} />
                </span>
                <span className="row-copy">
                  <strong>Investigation {item._id.slice(0, 8)}</strong>
                  <small>
                    {calendar(item.createdAt)} · {item.mode ?? "Pending analysis"}
                  </small>
                </span>
                <Badge value={item.state} />
              </Link>
            ))}
          </div>
        </Panel>
      ) : (
        <Panel>
          <Empty
            title="No investigations recorded"
            text="Open an incident to request an evidence investigation."
            action={
              <Link className="button secondary" to="/incidents">
                View incidents
              </Link>
            }
          />
        </Panel>
      )}
    </>
  );
}
function EvaluationBenchmarks() {
  const { path } = useWorkspace();
  const data = useRead<EvaluationBenchmark[]>(path("/evaluation-benchmarks"));
  return (
    <Panel
      title="Synthetic benchmarks"
      subtitle="Recorded fixtures. A pass requires a supported diagnosis or an expected abstention."
      className="section-gap"
    >
      {data.error ? (
        <Problem message={apiError(data.error)} retry={() => void data.refetch()} />
      ) : data.isLoading ? (
        <Skeleton />
      ) : data.data?.length ? (
        <div
          className="table-wrap"
          tabIndex={0}
          role="region"
          aria-label="Synthetic evaluation benchmarks"
        >
          <table>
            <thead>
              <tr>
                <th>Configuration</th>
                <th>Provider / model</th>
                <th>Dataset / date</th>
                <th>Passed</th>
                <th>Coverage</th>
                <th>Appropriate abstentions</th>
                <th>Valid citations</th>
                <th>Failures</th>
                <th>p95 latency</th>
              </tr>
            </thead>
            <tbody>
              {data.data.map((row) => (
                <tr key={row.id}>
                  <td>
                    {row.configuration}
                    <small>{titleCase(row.status)}</small>
                  </td>
                  <td>
                    {row.provider}
                    <small>{row.model}</small>
                  </td>
                  <td>
                    {row.dataset}
                    <small>
                      {row.date} · {row.attempted}/{row.cases} attempts
                    </small>
                  </td>
                  <td>
                    {row.recallAt4 === null
                      ? row.passed === null
                        ? "—"
                        : row.passed + "/" + row.attempted
                      : "Recall@4 " + row.recallAt4.toFixed(2)}
                    {row.mrr !== null && <small>MRR {row.mrr.toFixed(2)}</small>}
                    {row.diagnosticBreakdown && (
                      <>
                        <small>
                          {row.diagnosticBreakdown.mechanismsMatched}/
                          {row.diagnosticBreakdown.mechanismsExpected} mechanisms
                        </small>
                        <small>
                          {row.diagnosticBreakdown.multiFaultComplete}/
                          {row.diagnosticBreakdown.multiFaultCases} complete multi-fault
                          {" · "}
                          {row.diagnosticBreakdown.multiFaultPartial} partial
                        </small>
                      </>
                    )}
                  </td>
                  <td>{row.answered === null ? "—" : row.answered + "/" + row.attempted}</td>
                  <td>
                    {row.abstained ?? "—"}
                    {row.diagnosticBreakdown && (
                      <small>{row.diagnosticBreakdown.incorrectAbstentions} incorrect</small>
                    )}
                  </td>
                  <td>
                    {row.validCitations === null ? "—" : row.validCitations + "/" + row.attempted}
                  </td>
                  <td>{row.failed === null ? "—" : row.failed + "/" + row.attempted}</td>
                  <td>
                    {row.p95Ms === null
                      ? "—"
                      : row.p95Ms < 1
                        ? row.p95Ms.toFixed(2) + " ms"
                        : row.p95Ms >= 1000
                          ? (row.p95Ms / 1000).toFixed(2) + " s"
                          : Math.round(row.p95Ms) + " ms"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty title="No synthetic benchmarks recorded" />
      )}
    </Panel>
  );
}

function EvaluationDashboard() {
  const { path } = useWorkspace();
  const data = useRead<InvestigationEvaluationSummary[]>(path("/investigation-evaluations"));
  return (
    <Panel
      title="Investigation evaluation"
      subtitle="Latest 1,000 workspace runs. Provider failures and timeouts count classified terminal failures. Timing, retries and tokens use recorded values."
      className="section-gap"
    >
      {data.error ? (
        <Problem message={apiError(data.error)} retry={() => void data.refetch()} />
      ) : data.isFetching && !data.data ? (
        <Skeleton />
      ) : data.data?.length ? (
        <div
          className="table-wrap"
          tabIndex={0}
          role="region"
          aria-label="Investigation evaluation results"
        >
          <table>
            <thead>
              <tr>
                <th>Configuration / provider / model</th>
                <th>Runs</th>
                <th>Completed</th>
                <th>Failed</th>
                <th>Abstained</th>
                <th>Evidence verification</th>
                <th>Mean queue wait / duration</th>
                <th>Retries</th>
                <th>Provider errors / timeouts</th>
                <th>Tokens in / out</th>
              </tr>
            </thead>
            <tbody>
              {data.data.map((item) => (
                <tr key={JSON.stringify([item.configuration, item.mode, item.model])}>
                  <td>
                    {titleCase(item.configuration)}
                    <small>{item.mode}</small>
                    {item.model && <small>{item.model}</small>}
                  </td>
                  <td>{item.total}</td>
                  <td>{item.completed}</td>
                  <td>{item.failed}</td>
                  <td>{item.abstained}</td>
                  <td>
                    {item.excerptChecked} excerpt checked
                    <small>{item.rejectedHypotheses} hypotheses withheld</small>
                  </td>
                  <td>
                    {item.averageQueueMs === null ? "—" : Math.round(item.averageQueueMs) + " ms"} /{" "}
                    {item.averageMs === null ? "—" : Math.round(item.averageMs) + " ms"}
                  </td>
                  <td>{item.retries ?? "—"}</td>
                  <td>
                    {item.providerFailures} / {item.providerTimeouts}
                  </td>
                  <td>
                    {item.inputTokens?.toLocaleString() ?? "—"} /{" "}
                    {item.outputTokens?.toLocaleString() ?? "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty
          title="No evaluation records yet"
          text="Run an investigation to compare its configuration, provider and verification outcomes."
        />
      )}
    </Panel>
  );
}
