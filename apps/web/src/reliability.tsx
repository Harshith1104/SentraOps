import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Plus } from "lucide-react";
import { can, type Service } from "../../../packages/shared/contracts.js";
import type {
  ReliabilityObjective,
  ReliabilitySnapshot,
} from "../../../packages/shared/reliability.js";
import { apiError, queryString, useRead, useWrite } from "./state.js";
import {
  Badge,
  Dialog,
  Empty,
  Field,
  Heading,
  Panel,
  Problem,
  Skeleton,
  Submit,
  form,
  relative,
  stringValue,
  titleCase,
  useToast,
  useWorkspace,
} from "./ui.js";
import "./reliability.css";

const detail = "/reliability/objectives";
const number = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });
const format = (value: number | null, suffix = "") =>
  value === null ? "—" : number.format(value) + suffix;

export function Reliability() {
  const { org, path, environment } = useWorkspace();
  const [params, setParams] = useSearchParams();
  const [editing, setEditing] = useState<ReliabilityObjective | "new" | null>(null);
  const definitions = useRead<ReliabilityObjective[]>(
    path(detail + queryString({ environment: environment || undefined })),
  );
  const objectives = definitions.data ?? [];
  const selected = objectives.find((item) => item._id === params.get("objective")) ?? objectives[0];
  const snapshot = useRead<ReliabilitySnapshot>(path(detail + "/" + selected?._id), {
    skip: !selected,
    pollingInterval: 30000,
  });
  const editable = can(org.role, "engineer");
  return (
    <>
      <Heading
        title="Reliability"
        text="Track service objectives and error budgets from recorded requests."
        action={
          editable && (
            <button className="button primary" onClick={() => setEditing("new")}>
              <Plus size={16} /> Create objective
            </button>
          )
        }
      />
      {definitions.error ? (
        <Problem message={apiError(definitions.error)} retry={definitions.refetch} />
      ) : definitions.isLoading ? (
        <Skeleton />
      ) : !selected ? (
        <Panel title="Service objectives">
          <Empty
            title="No objectives in this scope"
            text="Define an availability or latency target for a registered service."
          />
        </Panel>
      ) : (
        <div className="reliability-layout">
          <Panel title="Service objectives" className="objective-directory">
            <nav aria-label="Service objectives">
              {objectives.map((item) => (
                <button
                  key={item._id}
                  className="objective-choice"
                  aria-current={item._id === selected._id}
                  onClick={() => setParams({ objective: item._id })}
                >
                  <strong>{item.name}</strong>
                  <span>
                    {item.serviceName} · {titleCase(item.environment)}
                  </span>
                  <small>
                    {format(item.targetPercent, "%")} · {titleCase(item.indicator)} ·{" "}
                    {item.windowHours}h
                  </small>
                </button>
              ))}
            </nav>
          </Panel>
          <div className="reliability-main">
            {snapshot.error ? (
              <Problem message={apiError(snapshot.error)} retry={snapshot.refetch} />
            ) : snapshot.data ? (
              <ObjectiveDetail
                data={snapshot.data}
                edit={editable ? () => setEditing(selected) : undefined}
              />
            ) : (
              <Skeleton />
            )}
          </div>
        </div>
      )}
      {editing && (
        <ObjectiveForm
          objective={editing === "new" ? undefined : editing}
          close={() => setEditing(null)}
          saved={(id) => {
            setParams({ objective: id });
            setEditing(null);
          }}
        />
      )}
    </>
  );
}

function ObjectiveDetail({ data, edit }: { data: ReliabilitySnapshot; edit?: () => void }) {
  const { objective, summary, trend, signals, episodes, incidents } = data;
  const state =
    summary.sliPercent === null
      ? "Insufficient data"
      : summary.sliPercent >= objective.targetPercent
        ? "Within objective"
        : "Below objective";
  return (
    <>
      <Panel
        title={objective.name}
        subtitle={
          objective.serviceName +
          " · " +
          objective.windowHours +
          "h rolling · Revision " +
          objective.revision
        }
        action={
          edit && (
            <button className="button" onClick={edit}>
              Edit objective
            </button>
          )
        }
      >
        <div className="reliability-body">
          <div className="reliability-status">
            <Badge
              value={
                summary.sliPercent === null
                  ? "unknown"
                  : summary.sliPercent >= objective.targetPercent
                    ? "healthy"
                    : "degraded"
              }
              text={state}
            />
            <Link to={"/logs?serviceId=" + objective.serviceId}>Supporting observations</Link>
          </div>
          <dl className="slo-metrics">
            <div>
              <dt>Observed SLI</dt>
              <dd>
                {format(summary.sliPercent, "%")}
                <small>Target {format(objective.targetPercent, "%")}</small>
              </dd>
            </div>
            <div>
              <dt>Error budget used</dt>
              <dd>
                {format(summary.budgetConsumed === null ? null : summary.budgetConsumed * 100, "%")}
                <small>
                  {summary.bad} bad of {summary.total} eligible
                </small>
              </dd>
            </div>
            <div>
              <dt>Remaining budget</dt>
              <dd>
                {format(summary.remainingBad)}
                <small>Allowed {format(summary.allowedBad)} bad requests</small>
              </dd>
            </div>
          </dl>
          {summary.budgetConsumed === null ? (
            <p className="muted">
              Requires {objective.minSamples} eligible requests. This window has {summary.total}.
            </p>
          ) : (
            <progress
              className="slo-budget"
              max={1}
              value={Math.min(1, summary.budgetConsumed)}
              aria-label="Error budget used"
              aria-valuetext={format(summary.budgetConsumed * 100, "%")}
            />
          )}
          <p className="muted">
            {objective.indicator === "latency"
              ? "Requests at or below " + objective.latencyMs + " ms count toward the objective."
              : "HTTP responses below 500 count toward the objective."}{" "}
            Measuring since {new Date(data.from).toLocaleString()}.
          </p>
        </div>
      </Panel>
      <Panel
        title="Burn rates"
        subtitle={
          objective.alertsEnabled
            ? "Both windows must cross their threshold to alert."
            : "Alerts are disabled for this objective."
        }
      >
        <div className="table-wrap" role="region" aria-label="Burn-rate windows" tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th>Signal</th>
                <th>Short window</th>
                <th>Long window</th>
                <th>Threshold</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {signals.map((signal) => (
                <tr key={signal.name}>
                  <td>{titleCase(signal.name)}</td>
                  <td>
                    {format(signal.short.burnRate, "×")} <small>{signal.short.minutes} min</small>
                  </td>
                  <td>
                    {format(signal.long.burnRate, "×")} <small>{signal.long.minutes} min</small>
                  </td>
                  <td>{format(signal.threshold, "×")}</td>
                  <td>{titleCase(signal.state.replaceAll("_", " "))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
      <Panel title="Reliability trend" subtitle="The latest measurement is at the right.">
        <div className="reliability-body">
          <ol className="slo-trend" aria-label="Budget burn by time interval">
            {trend.map(({ at, sample }) => (
              <li
                key={at}
                data-observed={sample.burnRate !== null}
                aria-label={
                  new Date(at).toLocaleString() +
                  " · " +
                  (sample.burnRate === null ? "Insufficient data" : format(sample.burnRate, "×"))
                }
                title={new Date(at).toLocaleString() + " · " + format(sample.burnRate, "×")}
                style={
                  {
                    "--bar-height": Math.min(100, 8 + (sample.burnRate ?? 0) * 12) + "%",
                  } as React.CSSProperties
                }
              />
            ))}
          </ol>
          <small className="muted">Striped intervals have insufficient data.</small>
        </div>
      </Panel>
      <Panel title="Violation history">
        {episodes.length ? (
          <ul className="slo-events">
            {episodes.map((episode) => (
              <li key={episode._id}>
                <strong>
                  {episode.shortMinutes}m / {episode.longMinutes}m burn
                </strong>
                <span>
                  {format(episode.shortBurn, "×")} / {format(episode.longBurn, "×")} ·{" "}
                  {relative(episode.openedAt)} · {episode.closedAt ? "Closed" : "Active"}
                </span>
                {episode.incidentId && (
                  <Link to={"/incidents/" + episode.incidentId}>Open related incident</Link>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <Empty title="No burn alerts recorded" />
        )}
      </Panel>
      <Panel
        title="Related incidents"
        subtitle="Incidents recorded for the same service and environment in the rolling window."
      >
        {incidents.length ? (
          <ul className="slo-events">
            {incidents.map((incident) => (
              <li key={incident._id}>
                <Link to={"/incidents/" + incident._id}>{incident.title}</Link>
                <span>
                  {titleCase(incident.status)} · {relative(incident.detectedAt)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <Empty title="No related incidents" />
        )}
      </Panel>
    </>
  );
}

function ObjectiveForm({
  objective,
  close,
  saved,
}: {
  objective?: ReliabilityObjective;
  close: () => void;
  saved: (id: string) => void;
}) {
  const { path, environment } = useWorkspace();
  const services = useRead<Service[]>(path("/services"), { skip: !!objective });
  const [indicator, setIndicator] = useState(objective?.indicator ?? "availability");
  const [write, state] = useWrite();
  const toast = useToast();
  async function submit(values: FormData) {
    const body = {
      name: stringValue(values, "name"),
      indicator,
      latencyMs: indicator === "latency" ? Number(values.get("latencyMs")) : null,
      targetPercent: Number(values.get("targetPercent")),
      windowHours: Number(values.get("windowHours")),
      minSamples: Number(values.get("minSamples")),
      alertsEnabled: values.get("alertsEnabled") === "on",
      ...(objective ? { revision: objective.revision } : { serviceId: values.get("serviceId") }),
    };
    try {
      const result = (await write({
        url: path(detail + (objective ? "/" + objective._id : "")),
        method: objective ? "PUT" : "POST",
        body,
      }).unwrap()) as ReliabilityObjective;
      toast(objective ? "Objective revised" : "Objective created");
      saved(result._id);
    } catch {
      // The mutation state displays the actionable server message.
    }
  }
  const scopedServices =
    services.data?.filter((service) => !environment || service.environment === environment) ?? [];
  return (
    <Dialog
      title={objective ? "Edit reliability objective" : "Create reliability objective"}
      close={close}
    >
      <form className="form" onSubmit={form((values) => void submit(values))}>
        {!objective && (
          <Field label="Service">
            <select name="serviceId" required defaultValue="">
              <option value="" disabled>
                {services.isLoading ? "Loading services…" : "Choose a service"}
              </option>
              {scopedServices.map((item) => (
                <option key={item._id} value={item._id}>
                  {item.name} · {item.environment}
                </option>
              ))}
            </select>
          </Field>
        )}
        {services.error && <Problem message={apiError(services.error)} retry={services.refetch} />}
        <Field label="Objective name">
          <input name="name" minLength={2} maxLength={80} required defaultValue={objective?.name} />
        </Field>
        <Field label="Indicator">
          <select
            name="indicator"
            value={indicator}
            onChange={(event) => setIndicator(event.target.value as typeof indicator)}
          >
            <option value="availability">Request availability</option>
            <option value="latency">Request latency</option>
          </select>
        </Field>
        {indicator === "latency" && (
          <Field label="Latency threshold (ms)">
            <input
              name="latencyMs"
              type="number"
              min="1"
              max="60000"
              required
              defaultValue={objective?.latencyMs ?? 300}
            />
          </Field>
        )}
        <Field label="Target (%)">
          <input
            name="targetPercent"
            type="number"
            min="50"
            max="99.999"
            step="0.001"
            required
            defaultValue={objective?.targetPercent ?? 99}
          />
        </Field>
        <Field label="Rolling window">
          <select name="windowHours" defaultValue={objective?.windowHours ?? 24}>
            <option value="1">1 hour</option>
            <option value="24">24 hours</option>
            <option value="168">7 days</option>
            <option value="672">28 days</option>
          </select>
        </Field>
        <Field label="Minimum requests per window">
          <input
            name="minSamples"
            type="number"
            min="5"
            max="1000"
            required
            defaultValue={objective?.minSamples ?? 20}
          />
        </Field>
        <label>
          <input
            name="alertsEnabled"
            type="checkbox"
            defaultChecked={objective?.alertsEnabled ?? true}
          />{" "}
          Alert on sustained budget burn
        </label>
        {objective && (
          <small className="muted">
            Saving starts a fresh measurement revision and preserves existing alert history.
          </small>
        )}
        {state.error && <Problem message={apiError(state.error)} />}
        <Submit busy={state.isLoading}>{objective ? "Save revision" : "Create objective"}</Submit>
      </form>
    </Dialog>
  );
}
