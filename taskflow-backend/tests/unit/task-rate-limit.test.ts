import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { createTaskRateLimit, TASK_MUTATION_LIMIT, TASK_MUTATION_WINDOW_MS } from "../../src/middleware/task-rate-limit";

function makeApp(now: () => number) {
  const app = express();
  const limiter = createTaskRateLimit({ max: 2, windowMs: 60_000, now });

  app.use((req, _res, next) => {
    req.auth = { userId: req.get("x-user-id") ?? "user-a", sessionId: "session" };
    next();
  });
  app.post("/tasks", limiter, (_req, res) => res.status(201).json({ ok: true }));
  app.patch("/tasks/:id", limiter, (_req, res) => res.status(200).json({ ok: true }));

  return app;
}

describe("optional task mutation rate-limit helper", () => {
  it("exposes its fixed-window defaults", () => {
    expect(TASK_MUTATION_LIMIT).toBe(60);
    expect(TASK_MUTATION_WINDOW_MS).toBe(60_000);
  });

  it("shares a fixed-window budget across mutation routes for one user", async () => {
    let now = 1_000;
    const app = makeApp(() => now);

    await request(app).post("/tasks").expect(201);
    await request(app).patch("/tasks/task-1").expect(200);
    const limited = await request(app).post("/tasks");

    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe("TOO_MANY_REQUESTS");
    expect(Number(limited.headers["retry-after"])).toBeGreaterThan(0);

    await request(app).post("/tasks").set("x-user-id", "user-b").expect(201);

    now += 60_000;
    await request(app).patch("/tasks/task-1").expect(200);
  });

  it("does not consume a user's budget when authentication context is missing", async () => {
    const app = express();
    app.post("/tasks", createTaskRateLimit({ max: 1 }), (_req, res) => {
      res.status(200).end();
    });

    const response = await request(app).post("/tasks");

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHORIZED");
  });
});
