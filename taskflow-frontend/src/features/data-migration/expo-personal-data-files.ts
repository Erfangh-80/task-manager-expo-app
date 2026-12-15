import * as DocumentPicker from "expo-document-picker";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";

import type {
  PersonalDataFileAdapter,
  PickedPersonalDataFile,
} from "./backup-use-cases";

export const expoPersonalDataFiles: PersonalDataFileAdapter = {
  async pickJsonFile(): Promise<PickedPersonalDataFile | null> {
    const result = await DocumentPicker.getDocumentAsync({
      type: ["application/json", "text/json", "text/plain"],
      copyToCacheDirectory: true,
      multiple: false,
      base64: false,
    });
    if (result.canceled) return null;
    const asset = result.assets[0];
    if (!asset) return null;
    return {
      uri: asset.uri,
      name: asset.name,
      ...(asset.file ? { webFile: asset.file } : {}),
    };
  },

  async readText(file) {
    if (file.webFile) return file.webFile.text();
    return new File(file.uri).text();
  },

  async writeText(fileName, contents) {
    const file = new File(Paths.cache, fileName);
    file.create({ overwrite: true });
    await file.write(contents);
    return file.uri;
  },

  async shareFile(uri, fileName) {
    if (!(await Sharing.isAvailableAsync())) {
      throw new Error("File sharing is unavailable on this device");
    }
    await Sharing.shareAsync(uri, {
      mimeType: "application/json",
      dialogTitle: fileName,
      UTI: "public.json",
    });
  },
};
