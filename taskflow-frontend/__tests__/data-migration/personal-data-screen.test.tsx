import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import type { PropsWithChildren } from "react";

import { PersonalStoreProvider } from "../../src/features/local-data/PersonalStoreProvider";
import type { AppPreferences, PersonalStore } from "../../src/features/local-data/personal-store";
import { PersonalDataScreen } from "../../src/features/data-migration/PersonalDataScreen";
import type { PersonalDataFileAdapter, PickedPersonalDataFile } from "../../src/features/data-migration/backup-use-cases";
import { I18nProvider } from "../../src/i18n/I18nProvider";
import { ThemeProvider } from "../../src/theme/ThemeProvider";
import { personalDataFixture } from "./fixtures";

jest.mock("../../src/features/data-migration/expo-personal-data-files", () => ({
  expoPersonalDataFiles: {},
}));

jest.mock("../../src/features/notifications/sync-stored-task-reminders", () => ({
  syncStoredTaskReminders: jest.fn().mockResolvedValue(undefined),
}));

let preferences: AppPreferences;
let store: PersonalStore;
let files: jest.Mocked<PersonalDataFileAdapter>;

function Providers({ children }: PropsWithChildren) {
  return (
    <PersonalStoreProvider store={store}>
      <ThemeProvider>
        <I18nProvider>{children}</I18nProvider>
      </ThemeProvider>
    </PersonalStoreProvider>
  );
}

beforeEach(() => {
  preferences = { timezone: "Europe/Amsterdam", locale: "fa", themeMode: "light" };
  store = {
    getAppPreferences: jest.fn(async () => ({ ...preferences })),
    getNotificationPreferences: jest.fn(async () => ({ taskRemindersEnabled: true, reminderTime: "08:30" })),
    listTasks: jest.fn(async () => ({ items: [], page: 1, pageSize: 100, total: 0 })),
    updateAppPreferences: jest.fn(async (patch: Partial<AppPreferences>) => {
      preferences = { ...preferences, ...patch };
      return { ...preferences };
    }),
    hasLocalData: jest.fn(async () => true),
    exportPersonalData: jest.fn(async () => personalDataFixture),
    importPersonalData: jest.fn(async () => {
      preferences = {
        timezone: personalDataFixture.preferences.timezone,
        locale: personalDataFixture.preferences.locale,
        themeMode: personalDataFixture.preferences.themeMode,
      };
    }),
  } as unknown as PersonalStore;

  files = {
    pickJsonFile: jest.fn<Promise<PickedPersonalDataFile | null>, []>().mockResolvedValue({
      uri: "memory:///backup.json",
      name: "backup.json",
    }),
    readText: jest.fn<Promise<string>, [PickedPersonalDataFile]>().mockResolvedValue(JSON.stringify(personalDataFixture)),
    writeText: jest.fn<Promise<string>, [string, string]>().mockResolvedValue("memory:///created-backup.json"),
    shareFile: jest.fn<Promise<void>, [string, string]>().mockResolvedValue(undefined),
  };
});

describe("PersonalDataScreen", () => {
  it("exports through an injected file adapter", async () => {
    await render(<PersonalDataScreen files={files} />, { wrapper: Providers });

    await fireEvent.press(screen.getByTestId("personal-data-export"));

    await waitFor(() => expect(files.shareFile).toHaveBeenCalledWith(
      "memory:///created-backup.json",
      expect.stringMatching(/^taskflow-backup-.*\.json$/),
    ));
    expect(files.writeText).toHaveBeenCalledWith(
      expect.stringMatching(/^taskflow-backup-.*\.json$/),
      expect.stringContaining('"formatVersion": 1'),
    );
  });

  it("requires explicit confirmation before replacing an existing local store", async () => {
    await render(<PersonalDataScreen files={files} />, { wrapper: Providers });

    await fireEvent.press(screen.getByTestId("personal-data-restore"));
    await waitFor(() => expect(screen.getByTestId("personal-data-replace-confirm")).toBeTruthy());
    expect(store.importPersonalData).not.toHaveBeenCalled();
    expect(files.readText).toHaveBeenCalledWith({ uri: "memory:///backup.json", name: "backup.json" });

    await fireEvent.press(screen.getByTestId("personal-data-replace-confirm-confirm"));
    await waitFor(() => expect(store.importPersonalData).toHaveBeenCalledWith(
      personalDataFixture,
      { replaceExisting: true },
    ));
    expect(screen.queryByTestId("personal-data-replace-confirm")).toBeNull();
    await waitFor(() => expect(store.updateAppPreferences).toHaveBeenCalledWith({ locale: "en" }));
    await waitFor(() => expect(store.updateAppPreferences).toHaveBeenCalledWith({ themeMode: "dark" }));
    expect(screen.getByText("Personal data")).toBeTruthy();
    const { syncStoredTaskReminders } = jest.requireMock("../../src/features/notifications/sync-stored-task-reminders");
    await waitFor(() => expect(syncStoredTaskReminders).toHaveBeenCalledWith(store));
  });
});
