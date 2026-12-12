import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { requireJsonContentType } from "../../src/middleware/require-json-content-type";
import { errorHandler } from "../../src/middleware/error-handler";

describe("request JSON content type", () => {
  const app = express();
  app.use(requireJsonContentType);
  app.use(express.json());
  app.post("/body", (req, res) => res.status(200).json(req.body));
  app.use(errorHandler);

  it("accepts application/json bodies including a charset parameter", async () => {
    await request(app)
      .post("/body")
      .set("Content-Type", "application/json; charset=utf-8")
      .send('{"value":1}')
      .expect(200, { value: 1 });
  });

  it("rejects non-JSON request bodies with the validation envelope", async () => {
    const response = await request(app)
      .post("/body")
      .set("Content-Type", "text/plain")
      .send("value=1");

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("allows bodyless requests without a content type", async () => {
    const bodylessApp = express();
    bodylessApp.use(requireJsonContentType);
    bodylessApp.post("/body", (_req, res) => res.status(204).end());

    await request(bodylessApp).post("/body").expect(204);
  });
});
