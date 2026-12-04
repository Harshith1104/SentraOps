import request from "supertest";
import { expect, test } from "vitest";
import { createApp } from "../../apps/api/src/app.js";
import { closeRuntime } from "../../apps/api/src/runtime.js";

test("credential throttling preserves the independent refresh and public capability routes", async () => {
  const client = request(createApp());
  try {
    for (let count = 0; count < 45; count++)
      await client.post("/api/v1/auth/login").send({}).expect(400);
    const limited = await client.post("/api/v1/auth/login").send({}).expect(429);
    expect(limited.headers["retry-after"]).toBeDefined();
    await client.get("/api/v1/auth/github/availability").expect(200);
    const refresh = await client.post("/api/v1/auth/refresh").expect(401);
    expect(refresh.headers.ratelimit).toContain("r=89");
  } finally {
    await closeRuntime();
  }
});
