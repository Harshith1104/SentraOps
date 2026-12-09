export interface DeploymentWindow {
  from: string;
  to: string;
  requests: number;
  failures: number;
  errorRatePercent: number | null;
  averageLatencyMs: number | null;
}
export interface DeploymentImpact {
  state: "possible_regression" | "no_threshold_crossed" | "insufficient_data" | "commit_only";
  before: DeploymentWindow;
  after: DeploymentWindow;
  postWindowComplete: boolean;
  minRequests: number;
  errorChangePoints: number | null;
  latencyChangeMs: number | null;
  signals: Array<"error_rate" | "latency">;
  incidents: Array<{ _id: string; title: string; detectedAt: string }>;
  overlappingChanges: Array<{ _id: string; version: string; at: string }>;
}
import { z } from "zod";
import { environment, id } from "./contracts.js";

export const deploymentInput = z
  .object({
    appId: id,
    serviceId: id.optional(),
    environment,
    version: z.string().trim().min(1).max(120),
    commit: z
      .string()
      .regex(/^[a-f0-9]{7,64}$/i)
      .optional(),
    message: z.string().max(600).default(""),
    files: z.array(z.string().max(240)).max(100).default([]),
  })
  .strict();
