import type { PersonalStore } from "../local-data/personal-store";
import { cancelAllTaskReminders, syncTaskReminders } from "./reminder-scheduler";

/** Reconcile native scheduled reminders with the active tasks and saved local preferences. */
export async function syncStoredTaskReminders(
  store: Pick<PersonalStore, "getNotificationPreferences" | "listTasks">,
): Promise<void> {
  const preferences = await store.getNotificationPreferences();
  if (!preferences.taskRemindersEnabled) {
    await cancelAllTaskReminders();
    return;
  }

  const tasks = [];
  let page = 1;
  let total = 0;
  do {
    const result = await store.listTasks({ page, pageSize: 100 });
    tasks.push(...result.items);
    total = result.total;
    page += 1;
  } while (tasks.length < total && page <= 100);

  await syncTaskReminders(tasks, preferences);
}
