import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { can, type Incident } from "../../../packages/shared/contracts.js";
import type { Remediation } from "../../../packages/shared/remediation.js";
import { apiError, useRead, useWrite } from "./state.js";
import {
  Badge,
  calendar,
  Dialog,
  Panel,
  Problem,
  Skeleton,
  titleCase,
  useWorkspace,
} from "./ui.js";

export function RemediationPanel({
  incident,
  investigationId,
}: {
  incident: Incident;
  investigationId?: string;
}) {
  const { org, path } = useWorkspace();
  const resource = path("/incidents/" + incident._id + "/remediations");
  const read = useRead<Remediation[]>(resource, { pollingInterval: 4000 });
  const current = read.data?.find((item) => item.active) ?? read.data?.[0];
  const [write, state] = useWrite();
  const [confirmation, setConfirmation] = useState<Remediation | null>(null);
  const nextRequest = useRef<string | undefined>(undefined);
  const expired = current && Date.parse(current.expiresAt) <= Date.now();
  async function propose() {
    nextRequest.current ??= crypto.randomUUID();
    try {
      await write({
        url: resource,
        method: "POST",
        body: {
          action: "restore_simulated_service",
          requestId: nextRequest.current,
          investigationId,
        },
      }).unwrap();
      nextRequest.current = undefined;
    } catch {
      // The mutation state supplies the error shown below.
    }
  }
  async function decide(action: "validate" | "approve" | "reject" | "cancel") {
    const plan = action === "approve" ? confirmation : current;
    if (!plan) return;
    try {
      await write({
        url: path("/remediations/" + plan._id),
        method: "PATCH",
        body: { action, ...(action === "approve" ? { binding: plan.binding } : {}) },
      }).unwrap();
      setConfirmation(null);
    } catch {
      // The mutation state supplies the error shown in the dialog or panel.
    }
  }
  const canPropose =
    can(org.role, "engineer") &&
    incident.status !== "resolved" &&
    !!investigationId &&
    !read.isLoading &&
    !read.error &&
    !current?.active &&
    current?.state !== "succeeded";
  const review = current?.state === "awaiting_approval" && !expired && can(org.role, "admin");
  return (
    <Panel title="Demo remediation" subtitle="Human-approved recovery in this simulated workspace">
      <div className="padded form">
        {read.error ? (
          <Problem message={apiError(read.error)} retry={read.refetch} />
        ) : read.isLoading ? (
          <Skeleton lines={2} />
        ) : current ? (
          <>
            <Badge
              value={
                current.state === "succeeded"
                  ? "healthy"
                  : current.state === "failed"
                    ? "critical"
                    : "unknown"
              }
              text={
                current.state === "succeeded"
                  ? "Healthy requests verified"
                  : titleCase(current.state)
              }
            />
            <strong>Restore {current.serviceName}</strong>
            <small>{current.parameters.healthyRequests} simulated healthy requests</small>
            <p>{current.expectedEffect}</p>
            <small className="muted">{current.risk}</small>
            {current.active && current.state !== "executing" && (
              <small className="muted">
                {expired ? "Approval expired" : "Approval expires " + calendar(current.expiresAt)}
              </small>
            )}
            {current.verification && (
              <div className="data-pair">
                <span>Stored healthy requests</span>
                <strong>{current.verification.healthyRequests}</strong>
              </div>
            )}
            {current.verification && (
              <small className="muted">
                {current.verification.signalRecovered
                  ? "Incident signal recovered."
                  : "Detector status at verification: " +
                    titleCase(current.verification.serviceHealth) +
                    "."}
              </small>
            )}
            <details>
              <summary>Supporting records and history</summary>
              <div className="form form-gap">
                {current.evidence.map((item) => (
                  <Link key={item.id} className="text-link" to={item.href}>
                    {item.title}
                  </Link>
                ))}
                {current.history.map((item, index) => (
                  <small key={index}>
                    {titleCase(item.state)} · {calendar(item.at)}{" "}
                    {item.detail && "· " + item.detail}
                  </small>
                ))}
              </div>
            </details>
            <div className="actions">
              {current.state === "proposed" && !expired && can(org.role, "engineer") && (
                <button
                  className="button"
                  disabled={state.isLoading}
                  onClick={() => void decide("validate")}
                >
                  Validate proposal
                </button>
              )}
              {review && (
                <>
                  <button
                    className="button primary"
                    disabled={state.isLoading}
                    onClick={() => setConfirmation(current)}
                  >
                    Review recovery
                  </button>
                  <button
                    className="button"
                    disabled={state.isLoading}
                    onClick={() => void decide("reject")}
                  >
                    Reject proposal
                  </button>
                </>
              )}
              {current.active && current.state !== "executing" && can(org.role, "engineer") && (
                <button
                  className="button ghost"
                  disabled={state.isLoading}
                  onClick={() => void decide("cancel")}
                >
                  Cancel proposal
                </button>
              )}
            </div>
          </>
        ) : (
          <small className="muted">
            {investigationId
              ? "No recovery proposal yet."
              : "Complete an investigation to propose recovery."}
          </small>
        )}
        {canPropose && (
          <button
            className="button secondary"
            disabled={state.isLoading}
            onClick={() => void propose()}
          >
            Propose recovery
          </button>
        )}
        {state.error && !confirmation && <Problem message={apiError(state.error)} />}
      </div>
      {confirmation && (
        <Dialog title="Approve simulated recovery" close={() => setConfirmation(null)}>
          <div className="form">
            <p>
              Approve {confirmation.parameters.healthyRequests} healthy requests for{" "}
              {confirmation.serviceName}.
            </p>
            <p className="muted">{confirmation.risk}</p>
            {state.error && <Problem message={apiError(state.error)} />}
            <button
              className="button primary"
              disabled={state.isLoading}
              onClick={() => void decide("approve")}
            >
              Approve and execute recovery
            </button>
          </div>
        </Dialog>
      )}
    </Panel>
  );
}
