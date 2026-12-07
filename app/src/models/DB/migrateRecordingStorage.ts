import type { SQLiteDatabase } from "expo-sqlite";

/** Add the fields used by the current recorder without replacing legacy tables. */
export async function migrateRecordingStorage(db: SQLiteDatabase) {
  await db.withTransactionAsync(async () => {
    const recordingColumns = await db.getAllAsync<{ name: string }>("PRAGMA table_info(recordings)");
    const hasRecordingColumn = (name: string) => recordingColumns.some((column) => column.name === name);
    if (!hasRecordingColumn("duration_ms")) {
      await db.execAsync("ALTER TABLE recordings ADD COLUMN duration_ms INTEGER NOT NULL DEFAULT 0");
      if (hasRecordingColumn("length")) {
        await db.execAsync("UPDATE recordings SET duration_ms = COALESCE(length, 0)");
      }
    }
    if (!hasRecordingColumn("upload_status")) {
      await db.execAsync("ALTER TABLE recordings ADD COLUMN upload_status TEXT NOT NULL DEFAULT 'Not uploaded'");
    }
    if (!hasRecordingColumn("created_at")) {
      await db.execAsync("ALTER TABLE recordings ADD COLUMN created_at TEXT");
      await db.execAsync("UPDATE recordings SET created_at = CURRENT_TIMESTAMP WHERE created_at IS NULL");
    }

    // The recording list joins these fields even for recordings without a transcript.
    const transcriptionColumns = await db.getAllAsync<{ name: string }>("PRAGMA table_info(transcriptions)");
    if (!transcriptionColumns.some((column) => column.name === "status")) {
      await db.execAsync("ALTER TABLE transcriptions ADD COLUMN status TEXT NOT NULL DEFAULT 'Unknown'");
    }
    for (const name of ["text", "error_message", "created_at", "updated_at"]) {
      if (!transcriptionColumns.some((column) => column.name === name)) {
        await db.execAsync(`ALTER TABLE transcriptions ADD COLUMN ${name} TEXT`);
      }
    }
    await db.execAsync(`UPDATE transcriptions SET
      created_at = COALESCE(created_at, CURRENT_TIMESTAMP),
      updated_at = COALESCE(updated_at, CURRENT_TIMESTAMP)
      WHERE created_at IS NULL OR updated_at IS NULL`);
  });
}
