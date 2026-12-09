import { expect, test } from "vitest";
import { canDecide, remediationBinding } from "../../apps/api/src/remediations.js";
import { remediationDecision, remediationInput } from "../../packages/shared/remediation.js";

test("makes preflight and human approval conditional on state and freshness", () => {
  const expiry = new Date(5000);
  expect(canDecide("proposed", "validate", expiry, new Date(1))).toBe(true);
  expect(canDecide("awaiting_approval", "approve", expiry, new Date(4999))).toBe(true);
  expect(canDecide("awaiting_approval", "approve", expiry, expiry)).toBe(false);
  expect(canDecide("proposed", "approve", expiry, new Date(1))).toBe(false);
  expect(canDecide("approved", "cancel", expiry, new Date(1))).toBe(true);
  expect(canDecide("executing", "cancel", expiry, new Date(1))).toBe(false);
  expect(canDecide("failed", "approve", expiry, new Date(1))).toBe(false);
});

test("approval is bound to the proposed target, action parameters and expiry", () => {
  const plan = {
    _id: "plan",
    orgId: "organization",
    incidentId: "incident",
    investigationId: "investigation",
    appId: "app",
    serviceId: "service",
    action: "restore_simulated_service" as const,
    parameters: { healthyRequests: 32 },
    expiresAt: new Date(5000),
  };
  const binding = remediationBinding(plan);
  expect(binding).toMatch(/^[a-f0-9]{64}$/);
  expect(remediationBinding({ ...plan })).toBe(binding);
  expect(remediationBinding({ ...plan, serviceId: "another" })).not.toBe(binding);
  expect(remediationBinding({ ...plan, expiresAt: new Date(4999) })).not.toBe(binding);
  expect(remediationBinding({ ...plan, parameters: { healthyRequests: 33 } })).not.toBe(binding);
  expect(
    remediationDecision.safeParse({ action: "approve", binding, parameters: plan.parameters })
      .success,
  ).toBe(false);
  expect(remediationInput.safeParse({ ...plan, action: "custom" }).success).toBe(false);
});
