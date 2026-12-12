import argon2 from "argon2";
import { describe, expect, it } from "vitest";

import { createPasswordService } from "../../src/modules/auth/password";

const lowCostOptions: argon2.Options = {
  type: argon2.argon2id,
  memoryCost: 8_192,
  timeCost: 1,
  parallelism: 1,
  hashLength: 32,
};

describe("password service", () => {
  it("hashes with Argon2id and verifies the original password", async () => {
    const service = createPasswordService(lowCostOptions);
    const hash = await service.hash("correct horse battery");

    expect(hash.startsWith("$argon2id$")).toBe(true);
    await expect(service.verify(hash, "correct horse battery")).resolves.toBe(true);
  });

  it("rejects a wrong password", async () => {
    const service = createPasswordService(lowCostOptions);
    const hash = await service.hash("correct horse battery");

    await expect(service.verify(hash, "wrong password")).resolves.toBe(false);
  });

  it("treats a malformed hash as a failed verification", async () => {
    const service = createPasswordService(lowCostOptions);

    await expect(service.verify("not-a-hash", "anything")).resolves.toBe(false);
  });

  it("detects parameter changes that require a rehash", async () => {
    const service = createPasswordService(lowCostOptions);
    const hash = await service.hash("correct horse battery");

    expect(service.needsRehash(hash)).toBe(false);
    expect(
      createPasswordService({ ...lowCostOptions, memoryCost: 9_216 }).needsRehash(hash),
    ).toBe(true);
  });
});
