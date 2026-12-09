import { Link } from "react-router-dom";
import type { Deployment } from "../../../packages/shared/contracts.js";
import type { DeploymentImpact } from "../../../packages/shared/change.js";
import { apiError, queryString, useRead } from "./state.js";
import { Badge, calendar, Panel, Problem, Skeleton, useWorkspace } from "./ui.js";

const decimal = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });
const measure = (value: number | null, unit: string) =>
  value === null ? "—" : decimal.format(value) + unit;

export function DeploymentComparison({ deployment }: { deployment: Deployment }) {
  const { path } = useWorkspace();
  const read = useRead<DeploymentImpact>(path("/deployments/" + deployment._id + "/impact"));
  const data = read.data;
  if (read.error) return <Problem message={apiError(read.error)} retry={read.refetch} />;
  if (!data) return <Skeleton />;
  if (data.state === "commit_only")
    return (
      <p className="muted">
        This GitHub event records a commit. Comparison begins when a deployment is recorded.
      </p>
    );
  return (
    <Panel
      title="Release comparison"
      subtitle="Thirty-minute windows in the recorded service and environment."
    >
      <div className="padded stack">
        <div className="actions">
          <Badge
            value={data.state === "possible_regression" ? "degraded" : "unknown"}
            text={
              data.state === "possible_regression"
                ? "Possible regression"
                : data.state === "insufficient_data"
                  ? "Insufficient data"
                  : "No threshold crossed"
            }
          />
          {!data.postWindowComplete && (
            <span className="muted">Post-release window collecting</span>
          )}
        </div>
        <div
          className="table-wrap"
          role="region"
          aria-label="Release comparison measurements"
          tabIndex={0}
        >
          <table>
            <thead>
              <tr>
                <th>Signal</th>
                <th>Before</th>
                <th>After</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Eligible requests</td>
                <td>{data.before.requests}</td>
                <td>{data.after.requests}</td>
              </tr>
              <tr>
                <td>HTTP 5xx rate</td>
                <td>{measure(data.before.errorRatePercent, "%")}</td>
                <td>{measure(data.after.errorRatePercent, "%")}</td>
              </tr>
              <tr>
                <td>Mean latency</td>
                <td>{measure(data.before.averageLatencyMs, " ms")}</td>
                <td>{measure(data.after.averageLatencyMs, " ms")}</td>
              </tr>
            </tbody>
          </table>
        </div>
        {data.state === "insufficient_data" && (
          <small className="muted">
            Each window requires at least {data.minRequests} eligible requests.
          </small>
        )}
        {data.signals.length > 0 && (
          <small className="muted">
            Threshold crossed for{" "}
            {data.signals
              .map((signal) =>
                signal === "error_rate"
                  ? "error rate (" + measure(data.errorChangePoints, " percentage points") + ")"
                  : "latency (" + measure(data.latencyChangeMs, " ms") + ")",
              )
              .join(" and ")}
            . Review the evidence before assigning cause.
          </small>
        )}
        <Link
          className="text-link"
          to={
            "/observability" +
            queryString({ appId: deployment.appId, serviceId: deployment.serviceId })
          }
        >
          Open telemetry chart
        </Link>
        {data.incidents.map((item) => (
          <Link key={item._id} className="text-link" to={"/incidents/" + item._id}>
            {item.title} · {calendar(item.detectedAt)}
          </Link>
        ))}
        {!!data.overlappingChanges.length && (
          <small className="muted">Other changes occurred in these windows.</small>
        )}
        {data.overlappingChanges.map((item) => (
          <Link className="text-link" key={item._id} to={"/deployments?record=" + item._id}>
            {item.version} · {calendar(item.at)}
          </Link>
        ))}
      </div>
    </Panel>
  );
}
