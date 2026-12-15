import { preferencesStorage } from "../src/features/local-data/preferences-storage";

describe("isolated provider preference fallback", () => {
  beforeEach(async () => {
    await preferencesStorage.setLocale("fa");
    await preferencesStorage.setThemeMode("system");
  });

  it("keeps locale and theme values in memory when a PersonalStore is not injected", async () => {
    await preferencesStorage.setLocale("en");
    await preferencesStorage.setThemeMode("dark");

    await expect(preferencesStorage.getLocale()).resolves.toBe("en");
    await expect(preferencesStorage.getThemeMode()).resolves.toBe("dark");
  });
});
