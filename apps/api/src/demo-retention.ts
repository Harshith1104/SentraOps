import {
  Apps,
  Audit,
  Chunks,
  Deployments,
  Documents,
  DurableJobs,
  Incidents,
  Investigations,
  Invites,
  Keys,
  Members,
  Messages,
  Notifications,
  Objectives,
  Orgs,
  ReliabilityEpisodes,
  Remediations,
  Reports,
  Resets,
  Rules,
  Services,
  Sessions,
  Telemetry,
  Timeline,
  Users,
  Versions,
} from "./db.js";

const workspaceCollections = [
  Telemetry,
  Apps,
  Audit,
  Chunks,
  Deployments,
  Documents,
  DurableJobs,
  Incidents,
  Investigations,
  Invites,
  Keys,
  Messages,
  Notifications,
  Objectives,
  ReliabilityEpisodes,
  Remediations,
  Reports,
  Rules,
  Services,
  Timeline,
  Versions,
  Members,
].map(({ collection }) => collection);

const workspacesPerTick = 2;
const recordsPerCollection = 1200;
// Already-running jobs and requests can finish before their workspace is removed.
const drainMs = 10 * 60 * 1000;

export async function purgeExpiredPublicDemos(now = new Date()) {
  const publicDemoExpiresAt = { $lte: new Date(now.getTime() - drainMs) };
  const expiredScope = { demo: true, publicDemoExpiresAt };
  const expired = await Orgs.find(expiredScope)
    .sort({ publicDemoExpiresAt: 1 })
    .limit(workspacesPerTick)
    .select("_id")
    .lean();
  for (const { _id: orgId } of expired) {
    let more = false;
    for (const collection of workspaceCollections) {
      const records = await collection
        .find({ orgId }, { projection: { _id: 1 }, limit: recordsPerCollection })
        .toArray();
      if (records.length) {
        await collection.deleteMany({ orgId, _id: { $in: records.map(({ _id }) => _id) } });
        if (records.length === recordsPerCollection) more = true;
      }
    }
    if (!more) await Orgs.deleteOne({ _id: orgId, ...expiredScope });
  }

  const expiredGuests = await Users.find({ publicDemoExpiresAt, passwordHash: "disabled" })
    .sort({ publicDemoExpiresAt: 1 })
    .limit(workspacesPerTick * 2)
    .select("_id")
    .lean();
  for (const { _id: userId } of expiredGuests) {
    if ((await Orgs.exists({ ownerId: userId })) || (await Members.exists({ userId }))) continue;
    await Sessions.deleteMany({ userId, expiresAt: { $lte: now } });
    await Resets.deleteMany({ userId, expiresAt: { $lte: now } });
    await Users.deleteOne({ _id: userId, publicDemoExpiresAt, passwordHash: "disabled" });
  }
}
