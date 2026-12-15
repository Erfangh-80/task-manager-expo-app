import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { parseExportCommandArgs, runPersonalExport, writeNewPersonalExport } from "../../tools/postgres-export/cli";
import { personalDataFixture } from "./fixtures";

const USER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

describe("developer PostgreSQL export CLI safety", () => {
  it("requires an explicit UUID and a new output path", () => {
    expect(() => parseExportCommandArgs([])).toThrow(/--user-id/i);
    expect(() => parseExportCommandArgs(["--user-id", "not-a-uuid", "--output", "data.json"])).toThrow(/UUID/i);
    expect(() => parseExportCommandArgs(["--user-id", USER_ID])).toThrow(/--output/i);
    expect(parseExportCommandArgs(["--user-id", USER_ID, "--output", "data.json"])).toEqual({
      userId: USER_ID,
      outputPath: "data.json",
    });
  });

  it("refuses to connect without an explicitly supplied connection string", async () => {
    await expect(
      runPersonalExport(["--user-id", USER_ID, "--output", "data.json"], undefined),
    ).rejects.toThrow(/TASKFLOW_EXPORT_DATABASE_URL/);
  });

  it("creates a new export but refuses to overwrite an existing output file", async () => {
    const directory = await mkdtemp(join(tmpdir(), "taskflow-export-"));
    const path = join(directory, "personal-data.json");
    try {
      expect(await writeNewPersonalExport(path, personalDataFixture)).toBe(path);
      const original = await readFile(path, "utf8");
      expect(JSON.parse(original)).toEqual(personalDataFixture);
      await expect(writeNewPersonalExport(path, personalDataFixture)).rejects.toMatchObject({ code: "EEXIST" });
      expect(await readFile(path, "utf8")).toBe(original);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
