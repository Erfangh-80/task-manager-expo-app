import { restorePersonalDataBackup, createPersonalDataBackup, readPersonalDataBackup } from "../../src/features/data-migration/backup-use-cases";
import type { PersonalDataFileAdapter, PickedPersonalDataFile } from "../../src/features/data-migration/backup-use-cases";
import { parsePersonalDataJson } from "../../src/features/data-migration/backup-format";
import { createSqlitePersonalStore } from "../../src/features/local-data/sqlite-personal-store";
import { initializePersonalDatabase } from "../../src/features/local-data/sqlite-database";
import { createInMemorySQLite } from "./in-memory-sqlite";
import { categoryId, personalDataFixture, pendingTaskId } from "./fixtures";

class MemoryPersonalDataFiles implements PersonalDataFileAdapter {
  readonly contents = new Map<string, string>();
  readonly shared: { uri: string; fileName: string }[] = [];
  picked: PickedPersonalDataFile | null = null;

  async pickJsonFile() { return this.picked; }

  async readText(file: PickedPersonalDataFile) {
    if (file.webFile) return file.webFile.text();
    const value = this.contents.get(file.uri);
    if (value === undefined) throw new Error("Missing fake file");
    return value;
  }

  async writeText(fileName: string, text: string) {
    const uri = `memory:///${fileName}`;
    this.contents.set(uri, text);
    return uri;
  }

  async shareFile(uri: string, fileName: string) {
    this.shared.push({ uri, fileName });
  }
}

async function makeStore() {
  const database = createInMemorySQLite();
  await initializePersonalDatabase(database.connection);
  return {
    store: createSqlitePersonalStore(database.connection),
    close: database.close,
  };
}

describe("backup and restore use cases through the file adapter", () => {
  let first: Awaited<ReturnType<typeof makeStore>>;
  let second: Awaited<ReturnType<typeof makeStore>>;
  let files: MemoryPersonalDataFiles;

  beforeEach(async () => {
    first = await makeStore();
    second = await makeStore();
    files = new MemoryPersonalDataFiles();
  });

  afterEach(() => {
    first.close();
    second.close();
  });

  it("writes and shares a versioned backup, then reads and restores it into an empty SQLite store", async () => {
    await first.store.importPersonalData(personalDataFixture, { replaceExisting: false });

    const created = await createPersonalDataBackup(first.store, files);
    expect(created.fileName).toMatch(/^taskflow-backup-.*\.json$/);
    expect(files.shared).toEqual([{ uri: `memory:///${created.fileName}`, fileName: created.fileName }]);
    const serialized = files.contents.get(files.shared[0]!.uri)!;
    const backup = parsePersonalDataJson(serialized);
    expect(backup.exportType).toBe("backup");
    expect(backup.metadata.source).toBe("taskflow-personal");
    expect(backup.metadata.recordCounts).toEqual(personalDataFixture.metadata.recordCounts);

    files.picked = { uri: files.shared[0]!.uri, name: created.fileName };
    const selected = await readPersonalDataBackup(files);
    expect(selected?.document).toEqual(backup);
    expect(selected?.file.name).toBe(created.fileName);

    await restorePersonalDataBackup(second.store, selected!.document, false);
    expect(await second.store.getTask(pendingTaskId)).toMatchObject({ id: pendingTaskId });
    expect(await second.store.getCategory(categoryId)).toMatchObject({ name: "Personal" });
    expect(await second.store.getIntegrityReport()).toMatchObject({ foreignKeyViolations: 0 });
  });

  it("validates selected JSON before touching SQLite and requires replacement consent", async () => {
    const existingCategory = await second.store.createCategory({ name: "Existing" });
    const invalidFile = { ...personalDataFixture, formatVersion: 99 };
    files.contents.set("memory:///bad.json", JSON.stringify(invalidFile));
    files.picked = { uri: "memory:///bad.json", name: "bad.json" };

    await expect(readPersonalDataBackup(files)).rejects.toThrow(/version/i);
    await expect(
      restorePersonalDataBackup(second.store, personalDataFixture, false),
    ).rejects.toMatchObject({ code: "LOCAL_DATA_EXISTS" });
    expect(await second.store.getCategory(existingCategory.id)).toMatchObject({ name: "Existing" });
    expect(await second.store.getTask(pendingTaskId).catch(() => null)).toBeNull();

    await restorePersonalDataBackup(second.store, personalDataFixture, true);
    expect(await second.store.getCategory(existingCategory.id).catch(() => null)).toBeNull();
    expect(await second.store.getTask(pendingTaskId)).toMatchObject({ id: pendingTaskId });
  });

  it("returns null when the user cancels the picker and supports web file text", async () => {
    expect(await readPersonalDataBackup(files)).toBeNull();

    files.picked = {
      uri: "memory:///web.json",
      name: "web.json",
      webFile: { text: async () => JSON.stringify(personalDataFixture) },
    };
    const selected = await readPersonalDataBackup(files);
    expect(selected?.document).toEqual(personalDataFixture);
  });
});
