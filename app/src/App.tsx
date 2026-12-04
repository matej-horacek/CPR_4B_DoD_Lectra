import "@/assets/css/main.css";
import { SQLiteProvider, useSQLiteContext } from "expo-sqlite";
import { type PropsWithChildren, useMemo } from "react";
import { Database } from "./models/DB/Database";

export function useDatabase() {
  const sqlite = useSQLiteContext();
  return useMemo(() => new Database(sqlite), [sqlite]);
}

export default function App({ children }: PropsWithChildren) {
  return (
    <SQLiteProvider
      databaseName="lectra.db"
      onInit={async (sqlite) => {
        await new Database(sqlite).initialize();
      }}
    >
      {children}
    </SQLiteProvider>
  );
}
