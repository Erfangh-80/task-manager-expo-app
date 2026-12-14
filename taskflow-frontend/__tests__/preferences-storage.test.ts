import * as SecureStore from "expo-secure-store";

import { createPreferencesStorage } from "../src/features/auth/storage/preferences";

const secureStoreValues = (globalThis as {
  __secureStore?: Map<string, string>;
}).__secureStore;

beforeEach(() => {
  jest.clearAllMocks();
  secureStoreValues?.clear();
});

describe("local preference storage", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each(["ios", "android"])(
    "persists locale and theme on %s without involving the backend",
    async (platform) => {
      const preferences = createPreferencesStorage(platform);

      await preferences.setLocale("en");
      await preferences.setThemeMode("dark");

      await expect(preferences.getLocale()).resolves.toBe("en");
      await expect(preferences.getThemeMode()).resolves.toBe("dark");
      expect(secureStoreValues?.get("taskflow.locale")).toBe("en");
      expect(secureStoreValues?.get("taskflow.theme")).toBe("dark");
    },
  );

  it("keeps web preferences in the existing in-memory preview store", async () => {
    const firstInstance = createPreferencesStorage("web");
    await firstInstance.setLocale("en");
    await firstInstance.setThemeMode("dark");

    const nextInstance = createPreferencesStorage("web");
    await expect(nextInstance.getLocale()).resolves.toBe("en");
    await expect(nextInstance.getThemeMode()).resolves.toBe("dark");
    expect(SecureStore.setItemAsync).not.toHaveBeenCalled();
  });

  it("ignores unknown or corrupted stored preference values", async () => {
    secureStoreValues?.set("taskflow.locale", "fr");
    secureStoreValues?.set("taskflow.theme", "sepia");

    const preferences = createPreferencesStorage("android");

    await expect(preferences.getLocale()).resolves.toBeNull();
    await expect(preferences.getThemeMode()).resolves.toBeNull();
  });

  it("falls back to defaults when native preference reads fail", async () => {
    jest.spyOn(SecureStore, "getItemAsync").mockRejectedValue(
      new Error("secure storage unavailable"),
    );
    const preferences = createPreferencesStorage("ios");

    await expect(preferences.getLocale()).resolves.toBeNull();
    await expect(preferences.getThemeMode()).resolves.toBeNull();
  });
});
