import { randomUUID } from "node:crypto";
import { createServer, type AddressInfo } from "node:net";
import request from "supertest";
import { expect, test } from "vitest";

test("emails a single-use password reset link and revokes old credentials", async () => {
  const deliveries: string[] = [];
  const smtp = createServer((socket) => {
    socket.setEncoding("utf8");
    socket.write("220 localhost SentraOps test SMTP\r\n");
    let buffer = "";
    let message: string[] | null = null;
    socket.on("data", (chunk) => {
      buffer += chunk;
      while (buffer.includes("\r\n")) {
        const index = buffer.indexOf("\r\n");
        const line = buffer.slice(0, index);
        buffer = buffer.slice(index + 2);
        if (message && line === ".") {
          deliveries.push(message.join("\r\n"));
          message = null;
          socket.write("250 OK\r\n");
        } else if (message) message.push(line);
        else if (/^(EHLO|HELO)/.test(line)) socket.write("250 localhost\r\n");
        else if (line === "DATA") {
          message = [];
          socket.write("354 Send mail\r\n");
        } else if (line === "QUIT") socket.end("221 Bye\r\n");
        else socket.write("250 OK\r\n");
      }
    });
  });
  await new Promise<void>((resolve, reject) => {
    smtp.once("error", reject);
    smtp.listen(0, "127.0.0.1", resolve);
  });
  process.env.SMTP_URL = "smtp://127.0.0.1:" + (smtp.address() as AddressInfo).port;
  const { createApp } = await import("../../apps/api/src/app.js");
  const { connectDb, disconnectDb } = await import("../../apps/api/src/db.js");
  const { closeRuntime } = await import("../../apps/api/src/runtime.js");
  try {
    await connectDb();
    const client = request(createApp());
    const email = randomUUID() + "@example.test";
    const password = "Temporary reset fixture password";
    const replacement = "A different strong reset password";
    const registration = await client
      .post("/api/v1/auth/register")
      .send({ name: "Reset Fixture", email, password })
      .expect(201);
    await client.post("/api/v1/auth/password/request").send({ email }).expect(202);
    await client
      .post("/api/v1/auth/password/request")
      .send({ email: randomUUID() + "@example.test" })
      .expect(202);
    expect(deliveries).toHaveLength(1);
    const decoded = deliveries[0].replace(/=\r\n/g, "").replace(/=3D/g, "=");
    const token = decoded.match(/#token=([A-Za-z0-9_-]{43})/)?.[1];
    expect(token).toHaveLength(43);
    await client
      .post("/api/v1/auth/password/reset")
      .send({ token, password: replacement })
      .expect(204);
    await client
      .post("/api/v1/auth/password/reset")
      .send({ token, password: replacement })
      .expect(400);
    await client
      .get("/api/v1/auth/me")
      .set("Authorization", "Bearer " + registration.body.accessToken)
      .expect(401);
    await client.post("/api/v1/auth/login").send({ email, password }).expect(401);
    await client.post("/api/v1/auth/login").send({ email, password: replacement }).expect(200);
  } finally {
    delete process.env.SMTP_URL;
    await Promise.all([
      disconnectDb(),
      closeRuntime(),
      new Promise<void>((resolve) => smtp.close(() => resolve())),
    ]);
  }
});
