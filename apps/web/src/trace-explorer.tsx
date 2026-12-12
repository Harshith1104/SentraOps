import { useState, type CSSProperties } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Search, ChevronRight } from "lucide-react";
import type { Service } from "../../../packages/shared/contracts.js";
import type { TraceDetail, TraceList, TraceSpanView } from "../../../packages/shared/traces.js";
import { apiError, queryString, useRead } from "./state.js";
import {
  Badge,
  Empty,
  Heading,
  Panel,
  Problem,
  Inspector,
  Skeleton,
  form,
  relative,
  stringValue,
  titleCase,
  useWorkspace,
} from "./ui.js";
import "./trace-explorer.css";

export function TraceExplorer() {
  const { path, environment } = useWorkspace();
  const [params, setParams] = useSearchParams();
  const traceId = params.get("traceId") ?? "";
  const serviceId = params.get("serviceId") ?? "";
  const status = params.get("status") ?? "";
  const hours = params.get("hours") ?? "24";
  const services = useRead<Service[]>(path("/services" + queryString({ environment })));
  const collection = useRead<TraceList>(
    path("/traces" + queryString({ serviceId, status, hours, environment })),
  );
  const selected = useRead<TraceDetail>(
    path("/traces/" + encodeURIComponent(traceId) + queryString({ environment })),
    {
      skip: !traceId,
    },
  );
  function update(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next);
  }
  return (
    <>
      <Heading
        title="Traces"
        text="Inspect recorded request paths and the timing of individual spans."
      />
      <div className="trace-filters">
        <form
          className="search-field"
          key={traceId}
          onSubmit={form((values) =>
            update("traceId", stringValue(values, "traceId").trim().toLowerCase()),
          )}
        >
          <Search size={16} />
          <input
            name="traceId"
            aria-label="Trace ID"
            placeholder="Search by trace ID"
            defaultValue={traceId}
            pattern="[a-fA-F0-9]{32}"
            maxLength={32}
          />
          <button className="button small" type="submit">
            Find trace
          </button>
        </form>
        <select
          aria-label="Trace service"
          value={serviceId}
          onChange={(event) => update("serviceId", event.target.value)}
        >
          <option value="">All services</option>
          {services.data?.map((service) => (
            <option value={service._id} key={service._id}>
              {service.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Trace status"
          value={status}
          onChange={(event) => update("status", event.target.value)}
        >
          <option value="">All statuses</option>
          <option value="error">Failed</option>
          <option value="ok">Successful</option>
          <option value="unset">Unset</option>
        </select>
        <select
          aria-label="Trace time range"
          value={hours}
          onChange={(event) => update("hours", event.target.value)}
        >
          <option value="1">Last hour</option>
          <option value="24">Last 24 hours</option>
          <option value="168">Last 7 days</option>
        </select>
      </div>
      {services.error && <Problem message={apiError(services.error)} retry={services.refetch} />}
      <div className="trace-layout">
        <Panel
          title="Recorded traces"
          subtitle={collection.data?.limited ? "Most recent matches shown" : undefined}
        >
          {collection.error ? (
            <Problem message={apiError(collection.error)} retry={collection.refetch} />
          ) : collection.isLoading ? (
            <Skeleton />
          ) : collection.data?.items.length ? (
            <nav className="trace-list" aria-label="Recorded traces">
              {collection.data.items.map((item) => (
                <button
                  key={item.traceId}
                  aria-current={item.traceId === traceId}
                  onClick={() => update("traceId", item.traceId)}
                >
                  <strong className="mono">{item.traceId}</strong>
                  <small>
                    {item.spanCount} spans · {item.serviceCount} services · {relative(item.at)}
                  </small>
                  <Badge
                    value={
                      item.status === "error"
                        ? "critical"
                        : item.status === "ok"
                          ? "healthy"
                          : "unknown"
                    }
                    text={titleCase(item.status)}
                  />
                </button>
              ))}
            </nav>
          ) : (
            <Empty
              title="No matching traces"
              text="Adjust the filters or send an instrumented request."
            />
          )}
        </Panel>
        <div className="trace-detail">
          {selected.error ? (
            <Problem message={apiError(selected.error)} retry={selected.refetch} />
          ) : !traceId ? (
            <Panel title="Request waterfall">
              <Empty title="Select a recorded trace" />
            </Panel>
          ) : selected.data ? (
            <Waterfall key={traceId} detail={selected.data} />
          ) : (
            <Skeleton />
          )}
        </div>
      </div>
    </>
  );
}

function Waterfall({ detail }: { detail: TraceDetail }) {
  const [span, setSpan] = useState<TraceSpanView | null>(null);
  const [collapsed, setCollapsed] = useState(new Set<string>());
  const parents = new Set(
    detail.spans
      .filter((item) => item.relationship === "child")
      .flatMap((item) => item.parentSpanId ?? []),
  );
  let hideBelow = Infinity;
  const visible = detail.spans.filter((item) => {
    if (item.depth > hideBelow) return false;
    hideBelow = collapsed.has(item.spanId) ? item.depth : Infinity;
    return true;
  });
  const axis = Date.parse(detail.at);
  const width = Math.max(detail.elapsedMs, 1);
  function toggle(id: string) {
    setCollapsed((items) => {
      const next = new Set(items);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  return (
    <>
      <Panel
        title="Request waterfall"
        subtitle={
          detail.elapsedMs +
          " ms recorded elapsed · " +
          (detail.complete ? "Connected span tree" : "Partial or inconsistent recording")
        }
        action={
          <Link className="button small" to={"/logs?traceId=" + detail.traceId}>
            Correlated logs
          </Link>
        }
      >
        <div className="trace-meta">
          <code>{detail.traceId}</code>
          {detail.limited && <Badge value="degraded" text="Span limit reached" />}
        </div>
        {detail.spans.length ? (
          <div className="table-wrap" role="region" aria-label="Request waterfall" tabIndex={0}>
            <table className="waterfall">
              <thead>
                <tr>
                  <th>Span / service</th>
                  <th>Time after trace start</th>
                  <th>Duration</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((item) => (
                  <tr key={item.spanId}>
                    <td>
                      <div
                        className="trace-span-name"
                        style={{ "--depth": Math.min(item.depth, 6) } as CSSProperties}
                      >
                        {parents.has(item.spanId) && (
                          <button
                            type="button"
                            className="icon-button"
                            aria-expanded={!collapsed.has(item.spanId)}
                            aria-label={
                              (collapsed.has(item.spanId) ? "Expand " : "Collapse ") + item.name
                            }
                            onClick={() => toggle(item.spanId)}
                          >
                            <ChevronRight size={15} />
                          </button>
                        )}
                        <div>
                          <button type="button" className="plain" onClick={() => setSpan(item)}>
                            {item.name}
                          </button>
                          <small>{item.serviceName}</small>
                        </div>
                      </div>
                    </td>
                    <td>
                      <div className="trace-track" aria-hidden="true">
                        <span
                          data-status={item.status}
                          style={{
                            insetInlineStart: ((Date.parse(item.at) - axis) / width) * 100 + "%",
                            inlineSize: (item.durationMs / width) * 100 + "%",
                          }}
                        />
                      </div>
                      <small className="trace-offset">{Date.parse(item.at) - axis} ms</small>
                    </td>
                    <td>{item.durationMs} ms</td>
                    <td>
                      {item.status === "error"
                        ? "Failed"
                        : item.durationMs >= 500
                          ? "Slow"
                          : titleCase(item.status)}
                      {(item.relationship === "cycle" ||
                        item.relationship === "missing_parent" ||
                        item.timingMismatch) && (
                        <small>
                          {item.timingMismatch
                            ? "Clock mismatch"
                            : titleCase(item.relationship.replaceAll("_", " "))}
                        </small>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty
            title="This trace has legacy observations"
            text="Span relationships are unavailable. Correlated logs are still available."
          />
        )}
      </Panel>
      <Panel title="Correlated logs" subtitle="Matching by recorded trace ID.">
        {detail.logs.length ? (
          <ul className="trace-evidence">
            {detail.logs.map((item) => (
              <li key={item._id}>
                <Link to={"/logs?record=" + item._id}>
                  {item.message ?? "Open log observation"}
                </Link>
                <small>
                  {item.level} · {relative(item.at)}
                </small>
              </li>
            ))}
          </ul>
        ) : (
          <Empty title="No correlated logs recorded" />
        )}
      </Panel>
      <Panel
        title="Related incidents"
        subtitle="Recorded near this trace for participating services."
      >
        {detail.incidents.length ? (
          <ul className="trace-evidence">
            {detail.incidents.map((item) => (
              <li key={item._id}>
                <Link to={"/incidents/" + item._id}>{item.title}</Link>
                <small>
                  {item.serviceName} · {relative(item.detectedAt)}
                </small>
              </li>
            ))}
          </ul>
        ) : (
          <Empty title="No related incidents" />
        )}
      </Panel>
      {span && (
        <Inspector title={span.name} close={() => setSpan(null)}>
          <dl className="trace-span-detail">
            <dt>Service</dt>
            <dd>{span.serviceName}</dd>
            <dt>Span ID</dt>
            <dd>
              <code>{span.spanId}</code>
            </dd>
            <dt>Parent span</dt>
            <dd>
              <code>{span.parentSpanId ?? "—"}</code>
            </dd>
            <dt>Started</dt>
            <dd>{new Date(span.at).toISOString()}</dd>
            <dt>Ended</dt>
            <dd>{new Date(span.endTimestamp).toISOString()}</dd>
            <dt>Duration</dt>
            <dd>{span.durationMs} ms</dd>
            <dt>Time outside direct child spans</dt>
            <dd>{span.exclusiveMs} ms</dd>
            <dt>Status</dt>
            <dd>{titleCase(span.status)}</dd>
          </dl>
          {span.message && <p>{span.message}</p>}
          {Object.entries(span.attributes ?? {}).map(([key, value]) => (
            <p key={key}>
              <strong>{key}</strong> {String(value)}
            </p>
          ))}
          <Link className="text-link" to={"/logs?record=" + span._id}>
            Open source observation
          </Link>
        </Inspector>
      )}
    </>
  );
}
