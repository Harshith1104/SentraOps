import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { expect, test } from "vitest";
import { Apps, Members, Orgs, Telemetry, Users } from "../../apps/api/src/db.js";
import { purgeExpiredPublicDemos } from "../../apps/api/src/demo-retention.js";
import { env } from "../../packages/config/env.js";

test("removes expired isolated demo records in bounded batches and preserves other workspaces", async () => {
  await mongoose.connect(env.MONGO_URL, { dbName: "sentra_demo_retention_" + randomUUID() });
  try {
    const now = new Date();
    const expired = new Date(now.getTime() - 11 * 60 * 1000);
    const recent = new Date(now.getTime() - 60 * 1000);
    async function fixture(demo: boolean, publicDemoExpiresAt?: Date) {
      const user = await Users.create({
        name: "Simulated retention fixture",
        email: randomUUID() + "@example.test",
        passwordHash: "disabled",
        publicDemoExpiresAt,
      });
      const workspace = await Orgs.create({
        name: "Simulated retention fixture",
        ownerId: user._id,
        demo,
        publicDemoExpiresAt,
      });
      await Members.create({ userId: user._id, orgId: workspace._id, role: "owner" });
      const app = await Apps.create({ orgId: workspace._id, name: "Fixture", demo });
      return { user, workspace, app };
    }
    const stale = await fixture(true, expired);
    const keeping = await Promise.all([
      fixture(false, expired),
      fixture(true),
      fixture(true, recent),
    ]);
    const observations = Array.from({ length: 1201 }, () => ({
      orgId: stale.workspace._id,
      appId: stale.app._id,
      eventId: randomUUID(),
    }));
    await Telemetry.collection.insertMany(observations);

    await purgeExpiredPublicDemos(now);
    expect(await Telemetry.countDocuments({ orgId: stale.workspace._id })).toBe(1);
    expect(await Orgs.findById(stale.workspace._id)).toBeTruthy();
    await purgeExpiredPublicDemos(now);
    expect(await Telemetry.countDocuments({ orgId: stale.workspace._id })).toBe(0);
    expect(await Orgs.findById(stale.workspace._id)).toBeNull();
    expect(await Apps.findById(stale.app._id)).toBeNull();
    expect(await Users.findById(stale.user._id)).toBeNull();
    for (const { user, workspace, app } of keeping) {
      expect(await Orgs.findById(workspace._id)).toBeTruthy();
      expect(await Apps.findById(app._id)).toBeTruthy();
      expect(await Users.findById(user._id)).toBeTruthy();
    }
  } finally {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});
