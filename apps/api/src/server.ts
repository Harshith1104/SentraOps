import { createServer } from "node:http";
import { Server } from "socket.io";
import { env, origins } from "../../../packages/config/env.js";
import { id } from "../../../packages/shared/contracts.js";
import { createApp } from "./app.js";
import { authenticate } from "./auth.js";
import { connectDb, disconnectDb, Members, Sessions } from "./db.js";
import {
  channel,
  closeRuntime,
  eventSchema,
  logger,
  redisConnection,
  redisPing,
} from "./runtime.js";

await connectDb();
await redisPing();
const server = createServer(createApp());
const io = new Server(server, {
  cors: { origin: origins, credentials: true },
  maxHttpBufferSize: 4096,
  allowRequest: (request, done) =>
    done(null, !request.headers.origin || origins.includes(request.headers.origin)),
});
const connection = redisConnection(true);
connection.on("error", (error) =>
  logger.warn({ error: error.message }, "Live event connection lost"),
);
await connection.subscribe(channel);
io.use(async (socket, next) => {
  try {
    const auth = await authenticate(socket.handshake.auth?.accessToken);
    const scope = id.parse(socket.handshake.auth?.orgId);
    if (!(await Members.exists({ orgId: scope, userId: auth.userId })))
      return next(new Error("Workspace unavailable"));
    socket.data = { ...auth, orgId: scope };
    next();
  } catch {
    next(new Error("Session unavailable"));
  }
});
io.on("connection", (socket) => {
  void socket.join(String(socket.data.orgId));
  const timer = setTimeout(
    () => socket.disconnect(),
    Math.max(0, Number(socket.data.expiresAt) - Date.now()),
  );
  socket.once("disconnect", () => clearTimeout(timer));
});
connection.on("message", (_channel, raw) => {
  void (async () => {
    const event = eventSchema.parse(JSON.parse(raw));
    const room = io.sockets.adapter.rooms.get(event.orgId);
    if (!room) return;
    await Promise.all(
      [...room].map(async (socketId) => {
        const socket = io.sockets.sockets.get(socketId);
        if (!socket) return;
        const { orgId, userId, sessionId } = socket.data;
        const [member, session] = await Promise.all([
          Members.exists({ orgId, userId }),
          Sessions.exists({ _id: sessionId, userId, expiresAt: { $gt: new Date() } }),
        ]);
        if (!member || !session) {
          socket.disconnect();
          return;
        }
        socket.emit("workspace:update", { topic: event.topic });
      }),
    );
  })().catch(() => logger.warn("Could not deliver workspace update"));
});
server.listen(env.PORT, env.HOST, () => logger.info({ port: env.PORT }, "SentraOps API ready"));
let shuttingDown = false;
async function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  const limit = setTimeout(() => process.exit(1), 12000);
  limit.unref();
  await io.close();
  connection.disconnect();
  await closeRuntime();
  await disconnectDb();
  clearTimeout(limit);
}
process.once("SIGINT", () => void shutdown());
process.once("SIGTERM", () => void shutdown());
