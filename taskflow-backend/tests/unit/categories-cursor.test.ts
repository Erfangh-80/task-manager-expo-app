import crypto from "node:crypto";

import { describe, expect, it } from "vitest";

import { decodeCursor, encodeCursor } from "../../src/modules/categories/cursor";

describe("category cursor", () => {
  it("round-trips a category id", () => {
    const id = crypto.randomUUID();

    expect(decodeCursor(encodeCursor(id))).toBe(id);
  });

  it("produces an opaque base64url string", () => {
    const encoded = encodeCursor(crypto.randomUUID());

    expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(encoded).not.toContain("=");
  });

  it.each([
    ["empty", ""],
    ["garbage", "not-a-cursor"],
    ["JSON scalar", Buffer.from("1").toString("base64url")],
    ["missing version", Buffer.from(JSON.stringify({ id: crypto.randomUUID() })).toString("base64url")],
    ["wrong version", Buffer.from(JSON.stringify({ v: 2, id: crypto.randomUUID() })).toString("base64url")],
    ["non-uuid id", Buffer.from(JSON.stringify({ v: 1, id: "123" })).toString("base64url")],
    ["missing id", Buffer.from(JSON.stringify({ v: 1 })).toString("base64url")],
  ])("rejects a malformed cursor: %s", (_label, raw) => {
    expect(decodeCursor(raw)).toBeNull();
  });

  it("rejects a cursor whose id is a non-v4 UUID variant", () => {
    const raw = Buffer.from(
      JSON.stringify({ v: 1, id: "11111111-1111-1111-1111-111111111111" }),
    ).toString("base64url");

    expect(decodeCursor(raw)).toBeNull();
  });
});
