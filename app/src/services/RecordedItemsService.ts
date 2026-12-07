import type { Database } from "@/models/DB/Database";

/** A recording failure must not discard folders that loaded successfully. */
export async function loadRecordedItems(database: Database) {
  const [folders, lessons] = await Promise.allSettled([
    (async () => {
      const subjects = await database.getSubjects();
      try {
        return (await database.getSubjectOverviews()).map((folder) => ({
          ...folder,
          detailsUnavailable: false,
        }));
      } catch (cause) {
        console.error("Failed to load folder recording counts:", cause);
        return subjects.map((folder) => ({
          ...folder,
          fileCount: 0,
          durationMs: 0,
          detailsUnavailable: true,
        }));
      }
    })(),
    (async () => {
      const [subjects, uncategorized] = await Promise.all([
        database.getSubjects(),
        database.getUncategorizedLessons(),
      ]);
      const categorized = await Promise.all(
        subjects.map(async (subject) => {
          const rows = await database.getLessons(subject.id);
          return database.getLessonDetails(rows.map((row) => row.id));
        }),
      );
      return [...uncategorized, ...categorized.flat()];
    })(),
  ]);
  return { folders, lessons };
}
