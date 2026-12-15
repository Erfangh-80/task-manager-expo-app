import { DatabaseSync } from "node:sqlite";
import type { SQLInputValue } from "node:sqlite";

import type { SQLiteConnection, SQLiteExecutor, SQLiteValue } from "../../src/features/local-data/sqlite-database";

export function createInMemorySQLite(): { connection: SQLiteConnection; close(): void } {
  const database = new DatabaseSync(":memory:");
  database.exec("PRAGMA foreign_keys = ON");

  const executor: SQLiteExecutor = {
    async execAsync(source) {
      database.exec(source);
    },
    async runAsync(source, ...params: SQLiteValue[]) {
      const result = database.prepare(source).run(...(params as SQLInputValue[]));
      return {
        changes: Number(result.changes),
        lastInsertRowId: Number(result.lastInsertRowid),
      };
    },
    async getFirstAsync<T>(source: string, ...params: SQLiteValue[]) {
      const row = database.prepare(source).get(...(params as SQLInputValue[]));
      return row === undefined ? null : row as T;
    },
    async getAllAsync<T>(source: string, ...params: SQLiteValue[]) {
      return database.prepare(source).all(...(params as SQLInputValue[])) as T[];
    },
  };

  const connection: SQLiteConnection = {
    ...executor,
    async transaction(callback) {
      database.exec("BEGIN IMMEDIATE");
      try {
        await callback(executor);
        database.exec("COMMIT");
      } catch (error) {
        database.exec("ROLLBACK");
        throw error;
      }
    },
  };
  return { connection, close: () => database.close() };
}
