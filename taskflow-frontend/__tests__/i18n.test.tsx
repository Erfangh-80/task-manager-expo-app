import { translate } from "../src/i18n";

describe("Personal Edition localization", () => {
  it("provides Persian and English task-management copy", () => {
    expect(translate("fa", "more.title")).toBe("بیشتر");
    expect(translate("en", "more.title")).toBe("More");
    expect(translate("en", "more.data.title")).toBe("Personal data");
  });

  it("interpolates backup counts", () => {
    expect(translate("en", "more.data.backupSuccess", { tasks: 12, categories: 3 })).toBe(
      "Backup ready: 12 tasks and 3 categories.",
    );
  });
});
