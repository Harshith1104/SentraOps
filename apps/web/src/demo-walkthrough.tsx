import { CheckCircle2, Circle } from "lucide-react";
import { useState } from "react";
import type { Incident, Investigation } from "../../../packages/shared/contracts.js";
import type { ImpactAnalysis } from "../../../packages/shared/impact.js";
import type { Remediation } from "../../../packages/shared/remediation.js";
import type { TraceList } from "../../../packages/shared/traces.js";
import { queryString, useRead } from "./state.js";
import { TextLink, useWorkspace } from "./ui.js";

type WalkthroughContext = {
  storedAt?: string;
  incident?: Incident;
  serviceId?: string;
};

export function DemoWalkthrough(props: WalkthroughContext) {
  const [opened, setOpened] = useState(false);
  return (
    <details className="demo-walkthrough" onToggle={(event) => setOpened(event.currentTarget.open)}>
      <summary>
        <strong>Guided incident walkthrough</strong>
        <small>
          {props.storedAt ? "Progress from workspace records" : "Start with Database timeout"}
        </small>
      </summary>
      {opened && <WalkthroughSteps {...props} />}
    </details>
  );
}

function WalkthroughSteps({ storedAt, incident, serviceId }: WalkthroughContext) {
  const { path } = useWorkspace();
  const incidentUrl = "/incidents/" + (incident?._id ?? "");
  const details = useRead<{ incident: Incident; investigations: Investigation[] }>(
    path(incidentUrl),
    { skip: !incident },
  );
  const remediations = useRead<Remediation[]>(path(incidentUrl + "/remediations"), {
    skip: !incident,
  });
  const traces = useRead<TraceList>(
    path("/traces" + queryString({ serviceId, status: "error", hours: 1 })),
    { skip: !storedAt },
  );
  const impact = useRead<ImpactAnalysis>(
    path("/topology/impact" + queryString({ serviceId, incidentId: incident?._id })),
    { skip: !incident },
  );
  const trace = traces.data?.items.find(({ at }) => storedAt && at >= storedAt);
  const completed = details.data?.investigations.find(
    ({ state, report }) => state === "completed" && report,
  );
  const approved = remediations.data?.find(({ approvedBy }) => Boolean(approvedBy));
  const recovered = remediations.data?.find(
    ({ state, verification }) => state === "succeeded" && verification,
  );
  const resolved = details.data?.incident.status === "resolved";
  const investigationUrl = incidentUrl + "?tab=investigation";
  const steps = [
    {
      name: "Observe",
      detail: storedAt ? "Simulated observations stored" : "Trigger a fault below",
      done: Boolean(storedAt),
      href: storedAt ? "/observability?serviceId=" + serviceId : undefined,
      link: "Open telemetry",
    },
    {
      name: "Detect",
      detail: incident?.title ?? "Waiting for a detected incident",
      done: Boolean(incident),
      href: incident ? incidentUrl : undefined,
      link: "Open incident",
    },
    {
      name: "Trace",
      detail: trace ? "Failed request recorded" : "Waiting for a recorded span",
      done: Boolean(trace),
      href: trace ? "/traces?traceId=" + trace.traceId : undefined,
      link: "Open waterfall",
    },
    {
      name: "Analyze impact",
      detail: impact.data
        ? `${impact.data.dependents.length} potential dependents`
        : "Dependency paths follow the incident",
      done: Boolean(impact.data),
      href: impact.data
        ? "/services" + queryString({ impact: serviceId, incident: incident?._id })
        : undefined,
      link: "Open topology",
    },
    {
      name: "Investigate",
      detail: completed ? "Evidence report saved" : "Run an evidence investigation",
      done: Boolean(completed),
      href: incident ? investigationUrl : undefined,
      link: "Open investigation",
    },
    {
      name: "Approve",
      detail: approved ? "Approval recorded" : "Validate and approve the simulated action",
      done: Boolean(approved),
      href: completed ? investigationUrl : undefined,
      link: "Open remediation",
    },
    {
      name: "Recover",
      detail: recovered
        ? `${recovered.verification?.healthyRequests} healthy requests verified`
        : "Wait for the worker to verify recovery",
      done: Boolean(recovered),
      href: approved ? investigationUrl : undefined,
      link: "Inspect recovery",
    },
    {
      name: "Resolve",
      detail: resolved ? "Resolution recorded" : "Record the incident resolution",
      done: resolved,
      href: incident ? incidentUrl : undefined,
      link: "Open incident status",
    },
    {
      name: "Replay",
      detail: resolved ? "Recorded lifecycle available" : "Revisit the sequence after resolution",
      done: resolved,
      href: resolved ? incidentUrl + "?tab=replay" : undefined,
      link: "Open replay",
    },
  ];
  const next = steps.find(({ done }) => !done)?.name;
  return (
    <>
      {(details.error || remediations.error || traces.error || impact.error) && (
        <p className="muted" role="status">
          Some progress could not be loaded. Open the linked workspace to check its record.
        </p>
      )}
      <ol>
        {steps.map(({ name, detail, done, href, link }) => {
          const Icon = done ? CheckCircle2 : Circle;
          return (
            <li key={name} data-recorded={done} aria-current={name === next ? "step" : undefined}>
              <Icon size={17} aria-hidden="true" />
              <div>
                <strong>{name}</strong>
                <small>{detail}</small>
                {href && <TextLink to={href}>{link}</TextLink>}
              </div>
            </li>
          );
        })}
      </ol>
    </>
  );
}
