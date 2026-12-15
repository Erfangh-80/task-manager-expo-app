import { SQLiteProvider, useSQLiteContext } from "expo-sqlite";
import { createContext, useContext, useMemo } from "react";
import type { PropsWithChildren } from "react";

import { createSqlitePersonalStore } from "./sqlite-personal-store";
import { createSQLiteConnection, initializePersonalDatabase } from "./sqlite-database";
import type { PersonalStore } from "./personal-store";

const PersonalStoreContext = createContext<PersonalStore | null>(null);

function SQLiteStoreBridge({ children }: PropsWithChildren) {
  const database = useSQLiteContext();
  const store = useMemo(
    () => createSqlitePersonalStore(createSQLiteConnection(database)),
    [database],
  );
  return <PersonalStoreContext.Provider value={store}>{children}</PersonalStoreContext.Provider>;
}

export function PersonalStoreProvider({
  children,
  store,
}: PropsWithChildren<{ store?: PersonalStore }>) {
  if (store) {
    return <PersonalStoreContext.Provider value={store}>{children}</PersonalStoreContext.Provider>;
  }
  return (
    <SQLiteProvider
      databaseName="taskflow-personal.db"
      onInit={initializePersonalDatabase}
      useSuspense={false}
    >
      <SQLiteStoreBridge>{children}</SQLiteStoreBridge>
    </SQLiteProvider>
  );
}

export function usePersonalStore(): PersonalStore {
  const store = useContext(PersonalStoreContext);
  if (!store) throw new Error("usePersonalStore must be used inside PersonalStoreProvider");
  return store;
}

export function useOptionalPersonalStore(): PersonalStore | null {
  return useContext(PersonalStoreContext);
}
