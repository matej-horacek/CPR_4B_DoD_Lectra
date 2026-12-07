import { useCallback, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";
import { Folder } from "@/components/Folders";
import { LessonDetail } from "@/models/DB/Database";
import { loadRecordedItems } from "@/services/RecordedItemsService";
import { useDatabase } from "./useDatabase";

export function useRecordedItems() {
  const database = useDatabase();
  const [folders, setFolders] = useState<Folder[]>([]);
  const [lessons, setLessons] = useState<LessonDetail[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [folderError, setFolderError] = useState("");
  const generation = useRef(0);

  const refresh = useCallback(
    async (silent = false) => {
      const request = ++generation.current;
      if (!silent) setLoading(true);
      const result = await loadRecordedItems(database);
      if (request !== generation.current) return;
      if (result.folders.status === "fulfilled") {
        setFolders(
          result.folders.value.map((group) => ({
            id: String(group.id),
            name: group.name,
            fileCount: group.fileCount,
            detailsUnavailable: group.detailsUnavailable,
            duration: `${Math.round(group.durationMs / 60_000)} mins`,
            color: group.color ?? "#c4c5cb",
            iconBackground: "#27282d",
          })),
        );
        setFolderError("");
      } else {
        console.error("Failed to load folders:", result.folders.reason);
        setFolderError("Could not load your folders. Please try again.");
      }
      if (result.lessons.status === "fulfilled") {
        setLessons(result.lessons.value);
        setError("");
      } else {
        console.error("Failed to load recordings:", result.lessons.reason);
        const message = "Could not load your recordings. Please try again.";
        // Keep the database failure visible during development so it can be diagnosed.
        setError(__DEV__ ? `${message}\n${String(result.lessons.reason)}` : message);
      }
      setLoading(false);
    },
    [database],
  );

  useFocusEffect(
    useCallback(() => {
      void refresh();
      // Refresh processing results while this tab is visible.
      const timer = setInterval(() => {
        void refresh(true);
      }, 30_000);
      return () => {
        clearInterval(timer);
        generation.current++;
      };
    }, [refresh]),
  );

  return { database, folders, lessons, loading, error, folderError, refresh };
}
