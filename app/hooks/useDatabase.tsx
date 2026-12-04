import { Database } from "@/models/DB/Database";
import { useSQLiteContext } from "expo-sqlite";
import { useMemo } from "react";

export function useDatabase() {
  const sqlite = useSQLiteContext();
  return useMemo(() => new Database(sqlite), [sqlite]);
}
