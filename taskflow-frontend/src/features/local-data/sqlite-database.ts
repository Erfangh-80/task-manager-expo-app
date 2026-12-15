import type { SQLiteDatabase } from "expo-sqlite";
import { Platform } from "react-native";

export type SQLiteValue = string | number | null | boolean;

export interface SQLiteRunResult {
  changes: number;
  lastInsertRowId: number;
}

export interface SQLiteExecutor {
  execAsync(source: string): Promise<void>;
  runAsync(source: string, ...params: SQLiteValue[]): Promise<SQLiteRunResult>;
  getFirstAsync<T>(source: string, ...params: SQLiteValue[]): Promise<T | null>;
  getAllAsync<T>(source: string, ...params: SQLiteValue[]): Promise<T[]>;
}

export interface SQLiteConnection extends SQLiteExecutor {
  transaction(callback: (transaction: SQLiteExecutor) => Promise<void>): Promise<void>;
}

/** Initialize the only app database; no migrations or remote services are used. */
export async function initializePersonalDatabase(database: SQLiteExecutor): Promise<void> {
  await database.execAsync("PRAGMA foreign_keys = ON;");
  await database.execAsync(`
    CREATE TABLE IF NOT EXISTS app_preferences (
      singleton_id INTEGER PRIMARY KEY CHECK (singleton_id = 1),
      timezone TEXT NOT NULL,
      locale TEXT CHECK (locale IS NULL OR locale IN ('en', 'fa')),
      theme_mode TEXT CHECK (theme_mode IS NULL OR theme_mode IN ('system', 'light', 'dark')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      has_user_changes INTEGER NOT NULL DEFAULT 0 CHECK (has_user_changes IN (0, 1))
    );

    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      name_key TEXT NOT NULL UNIQUE,
      color TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY NOT NULL,
      title TEXT NOT NULL CHECK (length(trim(title)) > 0),
      description TEXT,
      status TEXT NOT NULL CHECK (status IN ('TODO', 'IN_PROGRESS', 'DONE')),
      priority TEXT NOT NULL CHECK (priority IN ('LOW', 'MEDIUM', 'HIGH', 'URGENT')),
      completed_at TEXT,
      due_date TEXT CHECK (due_date IS NULL OR (length(due_date) = 10 AND date(due_date) = due_date)),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT,
      CHECK ((status = 'DONE' AND completed_at IS NOT NULL) OR (status <> 'DONE' AND completed_at IS NULL))
    );

    CREATE TABLE IF NOT EXISTS task_categories (
      task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      PRIMARY KEY (task_id, category_id)
    );

    CREATE TABLE IF NOT EXISTS notification_preferences (
      singleton_id INTEGER PRIMARY KEY CHECK (singleton_id = 1),
      task_reminders_enabled INTEGER NOT NULL CHECK (task_reminders_enabled IN (0, 1)),
      reminder_time TEXT NOT NULL CHECK (reminder_time GLOB '[01][0-9]:[0-5][0-9]' OR reminder_time GLOB '2[0-3]:[0-5][0-9]'),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notification_inbox_items (
      id TEXT PRIMARY KEY NOT NULL,
      type TEXT NOT NULL CHECK (type = 'TASK_REMINDER'),
      task_id TEXT NOT NULL,
      task_title TEXT NOT NULL,
      due_date TEXT NOT NULL CHECK (length(due_date) = 10 AND date(due_date) = due_date),
      created_at TEXT NOT NULL,
      read_at TEXT,
      UNIQUE (task_id, due_date)
    );

    CREATE INDEX IF NOT EXISTS tasks_active_created_idx ON tasks(deleted_at, created_at DESC, id DESC);
    CREATE INDEX IF NOT EXISTS tasks_active_due_idx ON tasks(deleted_at, due_date, status);
    CREATE INDEX IF NOT EXISTS task_categories_category_idx ON task_categories(category_id, task_id);
    CREATE INDEX IF NOT EXISTS notification_inbox_created_idx ON notification_inbox_items(created_at DESC, id DESC);
    CREATE INDEX IF NOT EXISTS notification_inbox_read_idx ON notification_inbox_items(read_at);
  `);

  const currentTimestamp = new Date().toISOString();
  let timezone = "Asia/Tehran";
  try {
    timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || timezone;
  } catch {
    // Keep the product default on runtimes without Intl timezone support.
  }
  await database.runAsync(
    `INSERT OR IGNORE INTO app_preferences (singleton_id, timezone, locale, theme_mode, created_at, updated_at)
     VALUES (1, ?, NULL, NULL, ?, ?)`,
    timezone,
    currentTimestamp,
    currentTimestamp,
  );
}

export function createSQLiteConnection(database: SQLiteDatabase): SQLiteConnection {
  return {
    execAsync: (source) => database.execAsync(source),
    runAsync: (source, ...params) => database.runAsync(source, ...params),
    getFirstAsync: <T>(source: string, ...params: SQLiteValue[]) =>
      database.getFirstAsync<T>(source, ...params),
    getAllAsync: <T>(source: string, ...params: SQLiteValue[]) =>
      database.getAllAsync<T>(source, ...params),
    async transaction(callback) {
      if (Platform.OS === "web") {
        await database.withTransactionAsync(async () => callback(database));
        return;
      }
      await database.withExclusiveTransactionAsync(async (transaction) => {
        await callback(transaction);
      });
    },
  };
}
