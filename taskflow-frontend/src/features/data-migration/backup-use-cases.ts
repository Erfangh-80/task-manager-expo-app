import { PersonalStoreError } from "../../lib/personal-store-error";
import type { PersonalStore } from "../local-data/personal-store";
import { parsePersonalDataJson, serializePersonalData } from "./backup-format";
import type { PersonalDataDocument } from "./backup-format";

export interface PickedPersonalDataFile {
  uri: string;
  name: string;
  webFile?: { text(): Promise<string> };
}

export interface PersonalDataFileAdapter {
  pickJsonFile(): Promise<PickedPersonalDataFile | null>;
  readText(file: PickedPersonalDataFile): Promise<string>;
  writeText(fileName: string, contents: string): Promise<string>;
  shareFile(uri: string, fileName: string): Promise<void>;
}

export async function createPersonalDataBackup(
  store: PersonalStore,
  files: PersonalDataFileAdapter,
): Promise<{ document: PersonalDataDocument; fileName: string }> {
  const document = await store.exportPersonalData("backup");
  const contents = serializePersonalData(document);
  const fileName = `taskflow-backup-${document.exportedAt.replace(/[:.]/g, "-")}.json`;
  const uri = await files.writeText(fileName, contents);
  await files.shareFile(uri, fileName);
  return { document, fileName };
}

export async function readPersonalDataBackup(
  files: PersonalDataFileAdapter,
): Promise<{ document: PersonalDataDocument; file: PickedPersonalDataFile } | null> {
  const file = await files.pickJsonFile();
  if (!file) return null;
  const contents = await files.readText(file);
  return { document: parsePersonalDataJson(contents), file };
}

export async function restorePersonalDataBackup(
  store: PersonalStore,
  document: PersonalDataDocument,
  replaceExisting: boolean,
): Promise<void> {
  const hasExistingData = await store.hasLocalData();
  if (hasExistingData && !replaceExisting) {
    throw new PersonalStoreError(
      409,
      "LOCAL_DATA_EXISTS",
      "Confirm replacement before overwriting existing local data.",
    );
  }
  await store.importPersonalData(document, { replaceExisting });
}
