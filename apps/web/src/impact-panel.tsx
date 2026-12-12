import { Link } from "react-router-dom";
import type { ImpactAnalysis, ImpactPath } from "../../../packages/shared/impact.js";
import { apiError, queryString, useRead } from "./state.js";
import { Badge, Empty, Panel, Problem, Skeleton, useWorkspace } from "./ui.js";

export function ImpactPanel({ serviceId, incidentId }: { serviceId: string; incidentId?: string }) {
  const { path } = useWorkspace();
  const read = useRead<ImpactAnalysis>(
    path("/topology/impact" + queryString({ serviceId, incidentId })),
  );
  if (read.error) return <Problem message={apiError(read.error)} retry={read.refetch} />;
  if (!read.data) return <Skeleton />;
  const data = read.data;
  return (
    <div className="stack padded">
      <Panel
        title="Dependency impact"
        subtitle="Declared paths show which services could be affected. The health column shows their recorded state."
      >
        {data.incident && (
          <p className="padded">
            <Link className="text-link" to={"/incidents/" + data.incident._id}>
              {data.incident.title}
            </Link>
          </p>
        )}
        {data.cycle && (
          <p className="padded muted">
            Circular relationships exist in this environment. Each service appears once per
            traversal.
          </p>
        )}
        {data.limited && (
          <p className="padded muted">
            Some dependency paths extend outside the current graph scope.
          </p>
        )}
        <Paths title="Potentially affected dependents" entries={data.dependents} />
        <Paths title="Reachable dependencies" entries={data.dependencies} />
      </Panel>
      <Panel
        title="Observed trace relationships"
        subtitle={
          data.observedLimited
            ? "Recent sampled trace relationships"
            : "Participating services seen in recorded request spans"
        }
      >
        {data.observed.length ? (
          <ul className="impact-evidence">
            {data.observed.map((edge) => (
              <li key={edge.traceId + edge.caller + edge.callee}>
                <Link className="text-link" to={"/traces?traceId=" + edge.traceId}>
                  {edge.caller} → {edge.callee}
                </Link>
                <small>
                  {edge.declared ? "Also declared in topology" : "Observed in this trace"}
                </small>
              </li>
            ))}
          </ul>
        ) : (
          <Empty title="No matching span relationships recorded" />
        )}
      </Panel>
    </div>
  );
}

function Paths({ title, entries }: { title: string; entries: ImpactPath[] }) {
  return (
    <section className="padded">
      <h3>{title}</h3>
      {entries.length ? (
        <div className="table-wrap" role="region" aria-label={title} tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th>Service</th>
                <th>Declared request path</th>
                <th>Observed health and incidents</th>
              </tr>
            </thead>
            <tbody>
              {entries.map(({ service, path }) => (
                <tr key={service._id}>
                  <td>
                    <Link className="text-link" to={"/services?record=" + service._id}>
                      {service.name}
                    </Link>
                  </td>
                  <td>{path.map((node) => node.name).join(" → ")}</td>
                  <td>
                    <Badge
                      value={service.health}
                      text={service.health === "unknown" ? "Insufficient health data" : undefined}
                    />
                    {service.incident && (
                      <small>
                        <Link className="text-link" to={"/incidents/" + service.incident._id}>
                          {service.incident.title}
                        </Link>
                      </small>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="muted">No declared paths in this scope.</p>
      )}
    </section>
  );
}
