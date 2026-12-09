import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { replayFrames, type Replay } from "../../../packages/shared/replay.js";
import { apiError, useRead } from "./state.js";
import {
  calendar,
  Empty,
  Inspector,
  Panel,
  Problem,
  Skeleton,
  titleCase,
  useWorkspace,
} from "./ui.js";
import "./incident-replay.css";

export function IncidentReplay({ incidentId }: { incidentId: string }) {
  const { path } = useWorkspace();
  const read = useRead<Replay>(path("/incidents/" + incidentId + "/replay"));
  const [eventId, setEventId] = useState<string>();
  const [inspect, setInspect] = useState(false);
  const replay = read.data;
  const sequence = useMemo(() => {
    const events = replay?.events ?? [];
    return {
      events,
      frames: replayFrames(events),
      position: new Map(events.map((event, index) => [event.id, index])),
    };
  }, [replay]);
  const index =
    (eventId ? sequence.position.get(eventId) : undefined) ?? sequence.events.length - 1;
  const current = sequence.events[index];
  const state = sequence.frames[index];
  const sample =
    state?.sample && current && Date.parse(current.at) - Date.parse(state.sample.at) <= 5 * 60_000
      ? state.sample
      : undefined;
  const signal = state?.signal?.signal;
  const select = (position: number) => setEventId(sequence.events[position]?.id);
  return (
    <Panel
      title="Incident replay"
      subtitle="Recorded events and reconstructed incident state at the selected time."
    >
      {read.error ? (
        <Problem message={apiError(read.error)} retry={read.refetch} />
      ) : !replay ? (
        <Skeleton />
      ) : !current || !state ? (
        <Empty title="No recorded events to replay" />
      ) : (
        <div className="padded form">
          <div className="replay-cursor">
            <button
              className="icon-button"
              type="button"
              aria-label="Previous event"
              disabled={index <= 0}
              onClick={() => select(index - 1)}
            >
              <ChevronLeft size={18} />
            </button>
            <input
              type="range"
              min={0}
              max={sequence.events.length - 1}
              step={1}
              value={index}
              aria-label="Replay position"
              aria-valuetext={calendar(current.at) + " · " + current.title}
              onChange={(event) => select(Number(event.target.value))}
            />
            <button
              className="icon-button"
              type="button"
              aria-label="Next event"
              disabled={index >= sequence.events.length - 1}
              onClick={() => select(index + 1)}
            >
              <ChevronRight size={18} />
            </button>
          </div>
          <label className="field">
            <span>Recorded event</span>
            <select value={current.id} onChange={(event) => setEventId(event.target.value)}>
              {sequence.events.map((event) => (
                <option key={event.id} value={event.id}>
                  {calendar(event.at)} · {event.title}
                </option>
              ))}
            </select>
          </label>
          <div className="replay-event">
            <div>
              <small>
                {titleCase(current.kind)} · {calendar(current.at)}
              </small>
              <h3>{current.title}</h3>
            </div>
            <button className="button small" onClick={() => setInspect(true)}>
              Inspect event
            </button>
          </div>
          <dl className="replay-state" aria-label="Reconstructed incident state">
            <div>
              <dt>Incident status</dt>
              <dd>{state.status ? titleCase(state.status) : "Unavailable"}</dd>
            </div>
            <div>
              <dt>Last recorded incident signal</dt>
              <dd>
                {signal === "fault"
                  ? "Fault detected"
                  : signal === "recovered"
                    ? "Signal recovered"
                    : "Unavailable"}
              </dd>
            </div>
            <div>
              <dt>Last recovery action event</dt>
              <dd>{state.remediation ? titleCase(state.remediation) : "No recorded action"}</dd>
            </div>
          </dl>
          <div className="replay-event">
            <div>
              <h3>Recent recorded requests</h3>
              <p className="muted">
                {sample?.requests
                  ? sample.requests.failures +
                    " HTTP failures of " +
                    sample.requests.total +
                    " observed requests · " +
                    Math.round(sample.requests.meanLatencyMs) +
                    " ms mean latency · " +
                    calendar(sample.at)
                  : "No request sample within five minutes of this event."}
              </p>
            </div>
            {sample?.href && (
              <Link className="text-link" to={sample.href}>
                Open observation
              </Link>
            )}
          </div>
          {(replay.limited || replay.telemetryLimited) && (
            <small className="muted">
              The replay has reached its history or observation limit. More recent requests may
              appear only in Logs Explorer.
            </small>
          )}
          {inspect && (
            <Inspector title={current.title} close={() => setInspect(false)}>
              <div className="form">
                <p>
                  {titleCase(current.kind)} · {calendar(current.at)}
                </p>
                {current.detail && <p>{current.detail}</p>}
                {current.actorId && (
                  <small className="muted">Recorded actor ID · {current.actorId}</small>
                )}
                {current.requests && (
                  <p>
                    {current.requests.total} requests · {current.requests.failures} HTTP failures
                  </p>
                )}
                {current.href && (
                  <Link className="text-link" to={current.href}>
                    Open source record
                  </Link>
                )}
              </div>
            </Inspector>
          )}
        </div>
      )}
    </Panel>
  );
}
