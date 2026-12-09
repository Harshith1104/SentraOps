import type { IncidentStatus } from "./contracts.js";
import type { RemediationState } from "./remediation.js";

export interface ReplayEvent {
  id: string;
  at: string;
  kind: "incident" | "deployment" | "telemetry" | "investigation" | "review" | "remediation";
  title: string;
  detail?: string;
  href?: string;
  actorId?: string;
  status?: IncidentStatus;
  remediation?: RemediationState;
  signal?: "fault" | "recovered";
  requests?: { total: number; failures: number; meanLatencyMs: number };
}
export interface Replay {
  events: ReplayEvent[];
  limited: boolean;
  telemetryLimited: boolean;
  telemetryFrom: string;
  telemetryUntil: string;
}

const ordering: Record<ReplayEvent["kind"], number> = {
  deployment: 0,
  telemetry: 1,
  incident: 2,
  investigation: 3,
  review: 4,
  remediation: 5,
};
export function orderReplay(events: ReplayEvent[]) {
  return [...events].sort(
    (a, b) =>
      Date.parse(a.at) - Date.parse(b.at) ||
      ordering[a.kind] - ordering[b.kind] ||
      a.id.localeCompare(b.id),
  );
}

export function replayFrames(events: ReplayEvent[]) {
  let status: IncidentStatus | undefined;
  let signal: ReplayEvent | undefined;
  let sample: ReplayEvent | undefined;
  let remediation: RemediationState | undefined;
  return events.map((event) => {
    if (event.status) status = event.status;
    if (event.signal) signal = event;
    if (event.requests) sample = event;
    if (event.remediation) remediation = event.remediation;
    return { status, signal, sample, remediation };
  });
}
