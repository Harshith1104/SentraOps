import { z } from "zod";
import { id, name } from "./contracts.js";

export const objectiveHours = [1, 24, 168, 672] as const;
const objectiveSettings = z
  .object({
    name,
    indicator: z.enum(["availability", "latency"]),
    latencyMs: z.number().int().min(1).max(60_000).nullable(),
    targetPercent: z.number().min(50).max(99.999),
    windowHours: z.literal(objectiveHours),
    minSamples: z.number().int().min(5).max(1000),
    alertsEnabled: z.boolean(),
  })
  .strict();
function validateThreshold(
  settings: Pick<z.infer<typeof objectiveSettings>, "indicator" | "latencyMs">,
) {
  return (settings.indicator === "latency") === (settings.latencyMs !== null);
}
const thresholdMessage = {
  path: ["latencyMs"],
  message: "Set a threshold only for latency objectives.",
};
export const objectiveInput = objectiveSettings
  .extend({ serviceId: id })
  .refine(validateThreshold, thresholdMessage);
export const objectiveUpdate = objectiveSettings
  .extend({ revision: z.number().int().positive() })
  .refine(validateThreshold, thresholdMessage);
export type ObjectiveSettings = z.infer<typeof objectiveSettings>;
export interface ReliabilityObjective extends ObjectiveSettings {
  _id: string;
  serviceId: string;
  serviceName: string;
  environment: string;
  revision: number;
  effectiveAt: string;
}
export interface ReliabilityWindow {
  minutes: number;
  total: number;
  bad: number;
  sliPercent: number | null;
  allowedBad: number | null;
  budgetConsumed: number | null;
  remainingBad: number | null;
  burnRate: number | null;
}
export interface BurnSignal {
  name: "fast" | "slow";
  threshold: number;
  short: ReliabilityWindow;
  long: ReliabilityWindow;
  state: "breached" | "normal" | "insufficient" | "outside_window";
}
export interface ReliabilityEpisode {
  _id: string;
  revision: number;
  openedAt: string;
  closedAt?: string;
  shortMinutes: number;
  longMinutes: number;
  shortBurn: number;
  longBurn: number;
  incidentId?: string;
}
export interface ReliabilitySnapshot {
  objective: ReliabilityObjective;
  measuredAt: string;
  from: string;
  summary: ReliabilityWindow;
  trend: Array<{ at: string; sample: ReliabilityWindow }>;
  signals: BurnSignal[];
  episodes: ReliabilityEpisode[];
  incidents: Array<{ _id: string; title: string; status: string; detectedAt: string }>;
}
