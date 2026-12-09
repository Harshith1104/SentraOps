import { z } from "zod";
import { id, type Evidence } from "./contracts.js";

export const remediationAction = z.literal("restore_simulated_service");
export const remediationState = z.enum([
  "proposed",
  "validated",
  "awaiting_approval",
  "approved",
  "executing",
  "succeeded",
  "failed",
  "rejected",
  "cancelled",
]);
export type RemediationState = z.infer<typeof remediationState>;
export const remediationInput = z
  .object({
    action: remediationAction,
    requestId: id,
    investigationId: id,
  })
  .strict();
export const remediationDecision = z.discriminatedUnion("action", [
  z.object({ action: z.literal("validate") }).strict(),
  z.object({ action: z.literal("approve"), binding: z.string().regex(/^[a-f0-9]{64}$/) }).strict(),
  z.object({ action: z.literal("reject") }).strict(),
  z.object({ action: z.literal("cancel") }).strict(),
]);
export interface RemediationEntry {
  state: RemediationState;
  at: string;
  actorId?: string;
  detail?: string;
}
export interface Remediation {
  _id: string;
  incidentId: string;
  investigationId: string;
  serviceId: string;
  serviceName: string;
  action: z.infer<typeof remediationAction>;
  parameters: { healthyRequests: number };
  state: RemediationState;
  active: boolean;
  binding: string;
  expiresAt: string;
  proposedBy: string;
  approvedBy?: string;
  evidence: Evidence[];
  expectedEffect: string;
  risk: string;
  history: RemediationEntry[];
  verification?: { healthyRequests: number; serviceHealth: string; signalRecovered: boolean };
}
