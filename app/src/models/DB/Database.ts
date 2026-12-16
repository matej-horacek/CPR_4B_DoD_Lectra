import { LessonStatus } from "@/enum/LessonStatus";
import { RecordingStatus } from "@/enum/RecordingStatus";
import TranscriptionStatus from "@/enum/TranscriptionStatus";
import * as SQLite from "expo-sqlite";
import { LessonDetailView } from "./LessonDetailView";

export type Subject = {
	id: number;
	name: string;
	color: string;
	createdAt: Date;
	updatedAt: Date;
};

export type User = {
	id: number;
	email: string;
	role: number;
	createdAt: string;
};

export type Session = {
	id: number;
	userId: number;
	expiresAt: string;
	accessToken: string;
};

export type Lesson = {
	id: number;
	subjectId: number | null;
	recordingId: number;
	title: string;
	status: "recorded" | "processing" | "done" | "error";
	errorMessage: string | null;
	createdAt: Date;
	updatedAt: Date;
};

export type RecordingDetail = {
	id: number;
	filePath: string | null;
	remotePath: string | null;
	durationMs: number;
	uploadStatus: RecordingStatus;
	createdAt: Date;
};

export type GeneratedText = {
	id: number;
	recordingId: number;
	text: string | null;
	status: TranscriptionStatus;
	errorMessage: string | null;
	createdAt: Date;
	updatedAt: Date;
};

export type TranscriptionDetail = GeneratedText & {
	filePath: string | null;
};

export type LessonDetail = Lesson & {
	recording: RecordingDetail;
	transcription: TranscriptionDetail | null;
	notes: GeneratedText | null;
	summary: GeneratedText | null;
};

type TimestampInput = Date | string;

export type BulkSubjectInput = Omit<Subject, "id" | "createdAt" | "updatedAt"> & {
	id?: number;
	createdAt: TimestampInput;
	updatedAt: TimestampInput;
};

export type BulkRecordingInput = Omit<
	RecordingDetail,
	"id" | "createdAt" | "uploadStatus" | "remotePath"
> & {
	id?: number;
	remotePath: string | null;
	uploadStatus: RecordingStatus;
	createdAt: TimestampInput;
};

export type BulkGeneratedTextInput = Omit<
	GeneratedText,
	"id" | "recordingId" | "createdAt" | "updatedAt"
> & {
	id?: number;
	recordingId: number;
	createdAt: TimestampInput;
	updatedAt: TimestampInput;
};

export type BulkLessonInput = Omit<
	Lesson,
	"id" | "subjectId" | "recordingId" | "createdAt" | "updatedAt"
> & {
	id?: number;
	subjectId: number | null;
	recordingId: number;
	createdAt: TimestampInput;
	updatedAt: TimestampInput;
};

type SqliteTimestamps = {
	createdAt: string;
	updatedAt: string;
};

type SubjectRow = Omit<Subject, keyof SqliteTimestamps> & SqliteTimestamps;
type LessonRow = Omit<Lesson, keyof SqliteTimestamps> & SqliteTimestamps;

const parseDatabaseDate = (value: string): Date => {
	const sqliteTimestamp = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d+)?$/;
	const normalized = sqliteTimestamp.test(value) ? `${value.replace(" ", "T")}Z` : value;
	const date = new Date(normalized);
	if (Number.isNaN(date.getTime())) {
		throw new Error(`Invalid database timestamp: ${value}`);
	}
	return date;
};

const toDateTimestamps = <T extends SqliteTimestamps>(
	row: T
): Omit<T, keyof SqliteTimestamps> & {createdAt: Date; updatedAt: Date} => ({
	...row,
	createdAt: parseDatabaseDate(row.createdAt),
	updatedAt: parseDatabaseDate(row.updatedAt),
});

const toDatabaseTimestamp = (value: TimestampInput): string =>
	value instanceof Date ? value.toISOString() : value;

export class Database {
	static DB: Database;
	private db: SQLite.SQLiteDatabase;

	constructor(db: SQLite.SQLiteDatabase) {
		this.db = db;
		Database.DB = this;
	}

	async initialize() {
		await this.db.execAsync(`PRAGMA foreign_keys = ON`);

		// await this.db.execAsync(`
		// 	DROP TABLE IF EXISTS subjects;
		// 	DROP TABLE IF EXISTS users;
		// 	DROP TABLE IF EXISTS sessions;
		// 	DROP TABLE IF EXISTS recordings;
		// 	DROP TABLE IF EXISTS transcriptions;
		// 	DROP TABLE IF EXISTS lesson_notes;
		// 	DROP TABLE IF EXISTS lesson_summaries;
		// 	DROP TABLE IF EXISTS lessons;
		// 	DROP TABLE IF EXISTS stashed_recordings;
		// 	DROP TABLE IF EXISTS stashed_lessons;
		// `);

		await this.db.execAsync(`

			
			CREATE TABLE IF NOT EXISTS subjects (
				id INTEGER PRIMARY KEY,
				name TEXT NOT NULL,
				color TEXT NOT NULL DEFAULT '#c4c5cb',
				created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
				updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
			);

			CREATE TABLE IF NOT EXISTS users (
				id INTEGER PRIMARY KEY,
				email TEXT NOT NULL,
				role INTEGER NOT NULL,
				created_at TEXT NOT NULL
			);

			CREATE TABLE IF NOT EXISTS sessions (
				id INTEGER PRIMARY KEY,
				user_id INTEGER NOT NULL,
				expires_at TEXT NOT NULL,
				access_token TEXT NOT NULL,
				FOREIGN KEY (user_id) REFERENCES users(id)
					ON DELETE CASCADE ON UPDATE CASCADE
			);


			CREATE TABLE IF NOT EXISTS recordings (
				id INTEGER PRIMARY KEY,
				remote_path TEXT,
				file_path TEXT,
				duration_ms INTEGER NOT NULL DEFAULT 0,
				upload_status TEXT NOT NULL DEFAULT 'Not uploaded'
					CHECK (upload_status IN ('Pending', 'Uploaded', 'Failed', 'Not uploaded')),
				created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
			);

			CREATE TABLE IF NOT EXISTS transcriptions (
				id INTEGER PRIMARY KEY,
				recording_id INTEGER NOT NULL UNIQUE,
				file_path TEXT,
				text TEXT,
				status TEXT NOT NULL DEFAULT 'Unknown'
					CHECK (status IN ('Ready', 'Processing', 'Not processed', 'Error', 'Unknown')),
				error_message TEXT,
				created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
				updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
				FOREIGN KEY (recording_id) REFERENCES recordings(id)
					ON DELETE CASCADE ON UPDATE CASCADE
			);

			CREATE TABLE IF NOT EXISTS lesson_notes (
				id INTEGER PRIMARY KEY,
				recording_id INTEGER NOT NULL UNIQUE,
				content TEXT,
				status TEXT NOT NULL DEFAULT 'Unknown'
					CHECK (status IN ('Ready', 'Processing', 'Not processed', 'Error', 'Unknown')),
				error_message TEXT,
				created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
				updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
				FOREIGN KEY (recording_id) REFERENCES recordings(id)
					ON DELETE CASCADE ON UPDATE CASCADE
			);

			CREATE TABLE IF NOT EXISTS lesson_summaries (
				id INTEGER PRIMARY KEY,
				recording_id INTEGER NOT NULL UNIQUE,
				content TEXT,
				status TEXT NOT NULL DEFAULT 'Unknown'
					CHECK (status IN ('Ready', 'Processing', 'Not processed', 'Error', 'Unknown')),
				error_message TEXT,
				created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
				updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
				FOREIGN KEY (recording_id) REFERENCES recordings(id)
					ON DELETE CASCADE ON UPDATE CASCADE
			);
						
			CREATE TABLE IF NOT EXISTS lessons (
				id INTEGER PRIMARY KEY,
				subject_id INTEGER,
				recording_id INTEGER NOT NULL,
				title TEXT NOT NULL,
				status TEXT NOT NULL DEFAULT 'recorded'
					CHECK (status IN ('recorded', 'processing', 'done', 'error')),
				error_message TEXT,
				created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
				updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
				FOREIGN KEY (subject_id) REFERENCES subjects(id)
					ON DELETE SET NULL ON UPDATE CASCADE,
				FOREIGN KEY (recording_id) REFERENCES recordings(id)
					ON DELETE CASCADE ON UPDATE CASCADE
			);

			CREATE TABLE IF NOT EXISTS stashed_recordings (
				original_id INTEGER PRIMARY KEY,
				remote_path TEXT,
				file_path TEXT,
				duration_ms INTEGER NOT NULL,
				upload_status TEXT NOT NULL,
				created_at TEXT NOT NULL
			);

			CREATE TABLE IF NOT EXISTS stashed_lessons (
				id INTEGER PRIMARY KEY,
				recording_id INTEGER NOT NULL,
				subject_id INTEGER,
				title TEXT NOT NULL,
				status TEXT NOT NULL,
				error_message TEXT,
				created_at TEXT NOT NULL,
				updated_at TEXT NOT NULL
			);

		`);
	}

	// private async ensureTranscriptionFilePathColumn(): Promise<void> {
	// 	const rows = await this.db.getAllAsync<{name: string}>(`PRAGMA table_info(transcriptions)`);
	// 	const columns = new Set(rows.map(({name}) => name));
	// 	if (!columns.has("file_path")) {
	// 		await this.db.execAsync(`ALTER TABLE transcriptions ADD COLUMN file_path TEXT`);
	// 	}
	// }

	private async insertMany<T>(
		items: readonly T[],
		insertOne: (item: T) => Promise<number>
	): Promise<number[]> {
		const ids: number[] = [];
		if (items.length === 0) return ids;

		await this.db.withTransactionAsync(async () => {
			for (const item of items) {
				ids.push(await insertOne(item));
			}
		});
		return ids;
	}

	async bulkCreateSubjects(subjects: BulkSubjectInput[]): Promise<number[]> {
		return this.insertMany(subjects, async (subject) => {
			const result = await this.db.runAsync(
				`INSERT INTO subjects (id, name, color, created_at, updated_at)
				 VALUES (?1, ?2, ?3, ?4, ?5)
				 ON CONFLICT(id) DO UPDATE SET
					name = excluded.name,
					updated_at = excluded.updated_at`,
				subject.id ?? null,
				subject.name,
				subject.color,
				toDatabaseTimestamp(subject.createdAt),
				toDatabaseTimestamp(subject.updatedAt)
			);
			return subject.id ?? result.lastInsertRowId;
		});
	}

	async bulkCreateRecordings(recordings: BulkRecordingInput[]): Promise<number[]> {
		return this.insertMany(recordings, async (recording) => {
			const result = await this.db.runAsync(
				`INSERT INTO recordings
					(id, remote_path, file_path, duration_ms, upload_status, created_at)
				 VALUES (?1, ?2, ?3, ?4, ?5, ?6)
				 ON CONFLICT(remote_path) DO UPDATE SET
					id = COALESCE(excluded.id, recordings.id),
					file_path = COALESCE(excluded.file_path, recordings.file_path),
					duration_ms = CASE
						WHEN excluded.duration_ms > 0 THEN excluded.duration_ms
						ELSE recordings.duration_ms
					END,
					upload_status = excluded.upload_status,
					created_at = excluded.created_at`,
				recording.id ?? null,
				recording.remotePath,
				recording.filePath,
				recording.durationMs,
				recording.uploadStatus,
				toDatabaseTimestamp(recording.createdAt)
			);
			if (recording.remotePath == null) return result.lastInsertRowId;

			const existing = await this.db.getFirstAsync<{id: number}>(
				`SELECT id FROM recordings WHERE remote_path = ?1`,
				recording.remotePath
			);
			if (!existing) throw new Error("Failed to retrieve the upserted recording");
			return existing.id;
		});
	}

	async bulkCreateTranscriptions(transcriptions: BulkGeneratedTextInput[]): Promise<number[]> {
		return this.insertMany(transcriptions, async (transcription) => {
			await this.db.runAsync(
				`INSERT INTO transcriptions
					(recording_id, text, status, error_message, created_at, updated_at)
				 VALUES (?1, ?2, ?3, ?4, ?5, ?6)
				 ON CONFLICT(recording_id) DO UPDATE SET
					text = excluded.text,
					status = excluded.status,
					error_message = excluded.error_message,
					created_at = excluded.created_at,
					updated_at = excluded.updated_at`,
				transcription.recordingId,
				transcription.text,
				transcription.status,
				transcription.errorMessage,
				toDatabaseTimestamp(transcription.createdAt),
				toDatabaseTimestamp(transcription.updatedAt)
			);
			const row = await this.db.getFirstAsync<{id: number}>(
				`SELECT id FROM transcriptions WHERE recording_id = ?1`,
				transcription.recordingId
			);
			if (!row) throw new Error("Failed to retrieve the upserted transcription");
			return row.id;
		});
	}

	async bulkCreateLessonNotes(notes: BulkGeneratedTextInput[]): Promise<number[]> {
		return this.insertMany(notes, async (note) => {
			await this.db.runAsync(
				`INSERT INTO lesson_notes
					(recording_id, content, status, error_message, created_at, updated_at)
				 VALUES (?1, ?2, ?3, ?4, ?5, ?6)
				 ON CONFLICT(recording_id) DO UPDATE SET
					content = excluded.content,
					status = excluded.status,
					error_message = excluded.error_message,
					created_at = excluded.created_at,
					updated_at = excluded.updated_at`,
				note.recordingId,
				note.text,
				note.status,
				note.errorMessage,
				toDatabaseTimestamp(note.createdAt),
				toDatabaseTimestamp(note.updatedAt)
			);
			const row = await this.db.getFirstAsync<{id: number}>(
				`SELECT id FROM lesson_notes WHERE recording_id = ?1`,
				note.recordingId
			);
			if (!row) throw new Error("Failed to retrieve the upserted lesson notes");
			return row.id;
		});
	}

	async bulkCreateLessonSummaries(summaries: BulkGeneratedTextInput[]): Promise<number[]> {
		return this.insertMany(summaries, async (summary) => {
			await this.db.runAsync(
				`INSERT INTO lesson_summaries
					(recording_id, content, status, error_message, created_at, updated_at)
				 VALUES (?1, ?2, ?3, ?4, ?5, ?6)
				 ON CONFLICT(recording_id) DO UPDATE SET
					content = excluded.content,
					status = excluded.status,
					error_message = excluded.error_message,
					created_at = excluded.created_at,
					updated_at = excluded.updated_at`,
				summary.recordingId,
				summary.text,
				summary.status,
				summary.errorMessage,
				toDatabaseTimestamp(summary.createdAt),
				toDatabaseTimestamp(summary.updatedAt)
			);
			const row = await this.db.getFirstAsync<{id: number}>(
				`SELECT id FROM lesson_summaries WHERE recording_id = ?1`,
				summary.recordingId
			);
			if (!row) throw new Error("Failed to retrieve the upserted lesson summary");
			return row.id;
		});
	}

	async bulkCreateLessons(lessons: BulkLessonInput[]): Promise<number[]> {
		return this.insertMany(lessons, async (lesson) => {
			const result = await this.db.runAsync(
				`INSERT INTO lessons
					(subject_id, recording_id, title, status, error_message, created_at, updated_at)
				 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`,
				lesson.subjectId,
				lesson.recordingId,
				lesson.title,
				lesson.status,
				lesson.errorMessage,
				toDatabaseTimestamp(lesson.createdAt),
				toDatabaseTimestamp(lesson.updatedAt)
			);
			return result.lastInsertRowId;
		});
	}

	async stashUnuploadedRecordings(): Promise<void> {
		await this.db.withTransactionAsync(async () => {
			const existingStash = await this.db.getFirstAsync<{
				recordingCount: number;
				lessonCount: number;
			}>(`
				SELECT
					(SELECT COUNT(*) FROM stashed_recordings) AS recordingCount,
					(SELECT COUNT(*) FROM stashed_lessons) AS lessonCount
			`);
			if ((existingStash?.recordingCount ?? 0) > 0 || (existingStash?.lessonCount ?? 0) > 0) {
				throw new Error(
					"Cannot stash recordings while a previous stash is pending restoration"
				);
			}

			await this.db.runAsync(
				`INSERT INTO stashed_recordings
					(original_id, remote_path, file_path, duration_ms, upload_status, created_at)
				 SELECT id, remote_path, file_path, duration_ms, upload_status, created_at
				 FROM recordings
				 WHERE upload_status != ?1`,
				RecordingStatus.Uploaded
			);
			const generatedText = await this.db.getFirstAsync<{hasGeneratedText: number}>(`
				SELECT EXISTS(SELECT 1 FROM transcriptions WHERE recording_id IN (SELECT original_id FROM stashed_recordings))
					OR EXISTS(SELECT 1 FROM lesson_notes WHERE recording_id IN (SELECT original_id FROM stashed_recordings))
					OR EXISTS(SELECT 1 FROM lesson_summaries WHERE recording_id IN (SELECT original_id FROM stashed_recordings))
					AS hasGeneratedText
			`);
			if (generatedText?.hasGeneratedText) {
				throw new Error("Cannot stash unuploaded recordings that have generated text");
			}

			await this.db.execAsync(`
				INSERT INTO stashed_lessons
					(recording_id, subject_id, title, status, error_message, created_at, updated_at)
				SELECT recording_id, subject_id, title, status, error_message, created_at, updated_at
				FROM lessons
				WHERE recording_id IN (SELECT original_id FROM stashed_recordings);
				DELETE FROM lessons
				WHERE recording_id IN (SELECT original_id FROM stashed_recordings);
				DELETE FROM recordings
				WHERE id IN (SELECT original_id FROM stashed_recordings);
			`);
		});
	}

	async restoreStashedRecordings(): Promise<void> {
		await this.db.withTransactionAsync(async () => {
			const stashedRecordings = await this.db.getAllAsync<{
				originalId: number;
				remotePath: string | null;
				filePath: string | null;
				durationMs: number;
				uploadStatus: RecordingStatus;
				createdAt: string;
			}>(`
				SELECT
					original_id AS originalId,
					remote_path AS remotePath,
					file_path AS filePath,
					duration_ms AS durationMs,
					upload_status AS uploadStatus,
					created_at AS createdAt
				FROM stashed_recordings
				ORDER BY original_id
			`);
			const stashedLessons = await this.db.getAllAsync<{
				recordingId: number;
				subjectId: number | null;
				title: string;
				status: Lesson["status"];
				errorMessage: string | null;
				createdAt: string;
				updatedAt: string;
			}>(`
				SELECT
					recording_id AS recordingId,
					subject_id AS subjectId,
					title,
					status,
					error_message AS errorMessage,
					created_at AS createdAt,
					updated_at AS updatedAt
				FROM stashed_lessons
				ORDER BY id
			`);
			if (stashedRecordings.length === 0) {
				if (stashedLessons.length > 0) {
					throw new Error("Stashed records exist without their recordings");
				}
				return;
			}

			const recordingIdMap = new Map<number, number>();
			for (const recording of stashedRecordings) {
				const result = await this.db.runAsync(
					`INSERT INTO recordings
						(remote_path, file_path, duration_ms, upload_status, created_at)
					 VALUES (?1, ?2, ?3, ?4, ?5)
					 ON CONFLICT(remote_path) DO UPDATE SET
						file_path = COALESCE(excluded.file_path, recordings.file_path),
						duration_ms = CASE
							WHEN excluded.duration_ms > 0 THEN excluded.duration_ms
							ELSE recordings.duration_ms
						END`,
					recording.remotePath,
					recording.filePath,
					recording.durationMs,
					recording.uploadStatus,
					recording.createdAt
				);
				if (recording.remotePath == null) {
					recordingIdMap.set(recording.originalId, result.lastInsertRowId);
					continue;
				}
				const restored = await this.db.getFirstAsync<{id: number}>(
					`SELECT id FROM recordings WHERE remote_path = ?1`,
					recording.remotePath
				);
				if (!restored) throw new Error("Failed to retrieve a restored recording");
				recordingIdMap.set(recording.originalId, restored.id);
			}

			for (const lesson of stashedLessons) {
				const recordingId = recordingIdMap.get(lesson.recordingId);
				if (recordingId == null) {
					throw new Error(
						`Stashed lesson references missing recording ${lesson.recordingId}`
					);
				}
				await this.db.runAsync(
					`INSERT INTO lessons
						(subject_id, recording_id, title, status, error_message, created_at, updated_at)
					 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`,
					lesson.subjectId,
					recordingId,
					lesson.title,
					lesson.status,
					lesson.errorMessage,
					lesson.createdAt,
					lesson.updatedAt
				);
			}

			await this.db.runAsync(`DELETE FROM stashed_lessons`);
			await this.db.runAsync(`DELETE FROM stashed_recordings`);
		});
	}

	async deleteAllDataExceptUsersAndSessions(): Promise<void> {
		await this.db.withTransactionAsync(async () => {
			await this.db.runAsync(`DELETE FROM lessons`);
			await this.db.runAsync(`DELETE FROM transcriptions`);
			await this.db.runAsync(`DELETE FROM lesson_notes`);
			await this.db.runAsync(`DELETE FROM lesson_summaries`);
			await this.db.runAsync(`DELETE FROM recordings`);
			await this.db.runAsync(`DELETE FROM subjects`);
			await this.db.runAsync(`DELETE FROM stashed_lessons`);
			await this.db.runAsync(`DELETE FROM stashed_recordings`);
		});
	}

	async createUser(user: User): Promise<void> {
		await this.db.runAsync(
			`INSERT INTO users (id, email, role, created_at)
			 VALUES (?1, ?2, ?3, ?4)
			 ON CONFLICT(id) DO UPDATE SET
				email = excluded.email,
				role = excluded.role,
				created_at = excluded.created_at`,
			user.id,
			user.email,
			user.role,
			user.createdAt
		);
	}

	async userExists(userId: number): Promise<boolean> {
		const user = await this.db.getFirstAsync<{id: number}>(
			`SELECT id FROM users WHERE id = ?1`,
			userId
		);
		return user !== null;
	}

	async deleteUser(userId: number): Promise<void> {
		await this.db.runAsync(`DELETE FROM users WHERE id = ?1`, userId);
	}

	async createSession(userId: number, expiresAt: string, accessToken: string): Promise<number> {
		const result = await this.db.runAsync(
			`INSERT INTO sessions (user_id, expires_at, access_token)
			 VALUES (?1, ?2, ?3)`,
			userId,
			expiresAt,
			accessToken
		);
		return result.lastInsertRowId;
	}

	async getFirstActiveSession(): Promise<Session | null> {
		return this.db.getFirstAsync<Session>(`
			SELECT
				id,
				user_id AS userId,
				expires_at AS expiresAt,
				access_token AS accessToken
			FROM sessions
			WHERE julianday(expires_at) > julianday('now')
			ORDER BY id ASC
			LIMIT 1
		`);
	}

	async deleteSession(sessionId: number): Promise<void> {
		await this.db.runAsync(`DELETE FROM sessions WHERE id = ?1`, sessionId);
	}

	async deactivateSession(sessionId: number): Promise<void> {
		await this.db.runAsync(
			`UPDATE sessions SET expires_at = ?1 WHERE id = ?2`,
			new Date().toISOString(),
			sessionId
		);
	}

	async deactivateUserSessions(userId: number): Promise<void> {
		await this.db.runAsync(
			`UPDATE sessions SET expires_at = ?1 WHERE user_id = ?2`,
			new Date().toISOString(),
			userId
		);
	}

	async deactivateAllUserSessions(): Promise<void> {
		await this.db.runAsync(
			`UPDATE sessions SET expires_at = ?1 WHERE 1 = 1`,
			new Date().toISOString()
		);
	}

	async getSubjectOverviews() {
		const subjects = await this.getSubjects();
		return Promise.all(
			subjects.map(async (subject) => {
				const lessons = await this.getLessons(subject.id);
				const duration = await this.db.getAllAsync<{durationMs: number}>(
					`
				SELECT COALESCE(SUM(r.duration_ms), 0) AS durationMs
				FROM lessons l
				JOIN recordings r ON r.id = l.recording_id
				WHERE l.subject_id = ?1
			`,
					subject.id
				);
				return {
					id: subject.id,
					name: subject.name,
					color: subject.color,
					fileCount: lessons.length,
					durationMs: duration[0]?.durationMs ?? 0,
				};
			})
		);
	}

	async getSubjects(): Promise<Subject[]> {
		const rows = await this.db.getAllAsync<SubjectRow>(`
			SELECT id, name, color,
				created_at AS createdAt, updated_at AS updatedAt
			FROM subjects
			ORDER BY name COLLATE NOCASE;
		`);
		return rows.map(toDateTimestamps);
	}

	async createSubject(name: string, color = "#c4c5cb"): Promise<Subject> {
		const cleanName = name.trim();
		if (!cleanName) throw new Error("Subject name cannot be empty");
		const result = await this.db.runAsync(
			`INSERT INTO subjects (name, color) VALUES (?1, ?2)`,
			cleanName,
			color
		);
		return (await this.getSubject(result.lastInsertRowId))!;
	}

	async getSubject(id: number): Promise<Subject | null> {
		const rows = await this.db.getAllAsync<SubjectRow>(
			`
			SELECT id, name, color,
				created_at AS createdAt, updated_at AS updatedAt
			FROM subjects WHERE id = ?1
		`,
			id
		);
		return rows[0] ? toDateTimestamps(rows[0]) : null;
	}

	async renameSubject(id: number, name: string): Promise<void> {
		const cleanName = name.trim();
		if (!cleanName) throw new Error("Subject name cannot be empty");
		await this.db.runAsync(
			`UPDATE subjects SET name = ?1, updated_at = ?2 WHERE id = ?3`,
			cleanName,
			new Date().toISOString(),
			id
		);
	}

	async deleteSubject(id: number): Promise<void> {
		await this.db.runAsync(`DELETE FROM subjects WHERE id = ?1`, id);
	}

	async getLessons(subjectId: number): Promise<Lesson[]> {
		const rows = await this.db.getAllAsync<LessonRow>(
			`
			SELECT id, subject_id AS subjectId, recording_id AS recordingId,
				title, status,
				error_message AS errorMessage,
				created_at AS createdAt, updated_at AS updatedAt
			FROM lessons
			WHERE subject_id = ?1
			ORDER BY created_at DESC
		`,
			subjectId
		);
		return rows.map(toDateTimestamps);
	}

	async getUncategorizedLessons(): Promise<LessonDetail[]> {
		const rows = await this.db.getAllAsync<{id: number}>(`
			SELECT id
			FROM lessons
			WHERE subject_id IS NULL
			ORDER BY created_at DESC
		`);

		const details = this.getLessonDetails(rows.map((x) => x.id));

		return details;
	}

	async createLesson(
		subjectId: number | null,
		title: string,
		recordingId: number
	): Promise<Lesson> {
		const cleanTitle = title.trim();
		if (!cleanTitle) throw new Error("Lesson title cannot be empty");
		const recording = await this.db.getFirstAsync<{id: number}>(
			`SELECT id FROM recordings WHERE id = ?1`,
			recordingId
		);
		if (!recording) throw new Error("Recording was not found");
		const lesson = await this.db.runAsync(
			`INSERT INTO lessons (subject_id, recording_id, title)
			 VALUES (?1, ?2, ?3)`,
			subjectId,
			recordingId,
			cleanTitle
		);
		return (await this.getLesson(lesson.lastInsertRowId))!;
	}

	async getLesson(id: number): Promise<Lesson | null> {
		const rows = await this.db.getAllAsync<LessonRow>(
			`
			SELECT id, subject_id AS subjectId, recording_id AS recordingId,
				title, status,
				error_message AS errorMessage,
				created_at AS createdAt, updated_at AS updatedAt
			FROM lessons WHERE id = ?1
		`,
			id
		);
		return rows[0] ? toDateTimestamps(rows[0]) : null;
	}

	async getLessonByRecordingId(recordingId: number): Promise<Lesson | null> {
		const lesson = await this.db.getFirstAsync<LessonRow>(
			`
			SELECT id, subject_id AS subjectId, recording_id AS recordingId,
				title, status,
				error_message AS errorMessage,
				created_at AS createdAt, updated_at AS updatedAt
			FROM lessons
			WHERE recording_id = ?1
			ORDER BY id
			LIMIT 1
			`,
			recordingId
		);
		return lesson ? toDateTimestamps(lesson) : null;
	}

	async assignLessonSubject(lessonId: number, subjectId: number | null): Promise<void> {
		const result = await this.db.runAsync(
			`UPDATE lessons SET subject_id = ?1, updated_at = ?2 WHERE id = ?3`,
			subjectId,
			new Date().toISOString(),
			lessonId
		);
		if (result.changes === 0) throw new Error("Lesson was not found");
	}

	async updateLessonTitle(lessonId: number, title: string): Promise<void> {
		const cleanTitle = title.trim();
		if (!cleanTitle) throw new Error("Lesson title cannot be empty");

		const result = await this.db.runAsync(
			`UPDATE lessons SET title = ?1, updated_at = ?2 WHERE id = ?3`,
			cleanTitle,
			new Date().toISOString(),
			lessonId
		);
		if (result.changes === 0) throw new Error("Lesson was not found");
	}

	async deleteLesson(id: number): Promise<void> {
		await this.db.withTransactionAsync(async () => {
			const lesson = await this.getLesson(id);
			if (!lesson) return;
			await this.assertLessonCanBeDeleted(id);
			await this.db.runAsync(`DELETE FROM lessons WHERE id = ?1`, id);
			await this.db.runAsync(`DELETE FROM recordings WHERE id = ?1`, lesson.recordingId);
		});
	}

	async assertLessonCanBeDeleted(lessonId: number): Promise<void> {
		const lesson = await this.getLesson(lessonId);
		if (!lesson) throw new Error("Lesson was not found");

		const otherLesson = await this.db.getFirstAsync<{id: number}>(
			`SELECT id FROM lessons WHERE recording_id = ?1 AND id != ?2 LIMIT 1`,
			lesson.recordingId,
			lessonId
		);
		if (otherLesson) {
			throw new Error("Cannot delete a lesson while other lessons reference its recording");
		}
	}

	async getLessonDetails(ids: number[]): Promise<LessonDetail[]> {
		if (ids.length === 0) return [];

		const placeholders = ids.map((_, index) => `?${index + 1}`).join(", ");
		const rows = await this.db.getAllAsync<LessonDetailView>(
			`
			SELECT
				l.id AS lessonId,
				l.subject_id AS subjectId,
				l.recording_id AS recordingId,
				l.title AS title,
				l.status AS status,
				l.error_message AS errorMessage,
				l.created_at AS createdAt,
				l.updated_at AS updatedAt,
				r.file_path AS recordingFilePath,
				r.remote_path AS recordingRemotePath,
				r.duration_ms AS recordingDurationMs,
				r.upload_status AS recordingUploadStatus,
				r.created_at AS recordingCreatedAt,
				t.id AS transcriptionIdResult,
				t.file_path AS transcriptionFilePath,
				t.text AS transcriptionText,
				t.status AS transcriptionStatus,
				t.error_message AS transcriptionErrorMessage,
				t.created_at AS transcriptionCreatedAt,
				t.updated_at AS transcriptionUpdatedAt,
				n.id AS notesIdResult,
				n.content AS notesText,
				n.status AS notesStatus,
				n.error_message AS notesErrorMessage,
				n.created_at AS notesCreatedAt,
				n.updated_at AS notesUpdatedAt,
				s.id AS summaryIdResult,
				s.content AS summaryText,
				s.status AS summaryStatus,
				s.error_message AS summaryErrorMessage,
				s.created_at AS summaryCreatedAt,
				s.updated_at AS summaryUpdatedAt
			FROM lessons l
			INNER JOIN recordings r ON r.id = l.recording_id
			LEFT JOIN transcriptions t
				ON t.recording_id = l.recording_id
			LEFT JOIN lesson_notes n
				ON n.recording_id = l.recording_id
			LEFT JOIN lesson_summaries s
				ON s.recording_id = l.recording_id
			WHERE l.id IN (${placeholders})
		`,
			...ids
		);

		const toStatus = (status: string | null): TranscriptionStatus => {
			const values = Object.values(TranscriptionStatus);
			return status != null && values.includes(status as TranscriptionStatus) ?
					(status as TranscriptionStatus)
				:	TranscriptionStatus.Unknown;
		};

		const details = rows.map((row): LessonDetail => {
			const toGeneratedText = (
				resultId: number | null,
				text: string | null,
				status: string | null,
				errorMessage: string | null,
				createdAt: string | null,
				updatedAt: string | null
			): GeneratedText | null => {
				if (resultId == null) return null;
				return {
					id: resultId,
					recordingId: row.recordingId,
					text,
					status: toStatus(status),
					errorMessage,
					createdAt: parseDatabaseDate(createdAt ?? row.recordingCreatedAt),
					updatedAt: parseDatabaseDate(updatedAt ?? row.recordingCreatedAt),
				};
			};

			const transcription = toGeneratedText(
				row.transcriptionIdResult,
				row.transcriptionText,
				row.transcriptionStatus,
				row.transcriptionErrorMessage,
				row.transcriptionCreatedAt,
				row.transcriptionUpdatedAt
			);

			return {
				id: row.lessonId,
				subjectId: row.subjectId,
				recordingId: row.recordingId,
				title: row.title,
				status: row.status,
				errorMessage: row.errorMessage,
				createdAt: parseDatabaseDate(row.createdAt),
				updatedAt: parseDatabaseDate(row.updatedAt),
				recording: {
					id: row.recordingId,
					filePath: row.recordingFilePath,
					remotePath: row.recordingRemotePath,
					durationMs: row.recordingDurationMs,
					uploadStatus: row.recordingUploadStatus,
					createdAt: parseDatabaseDate(row.recordingCreatedAt),
				},
				transcription:
					transcription ? {...transcription, filePath: row.transcriptionFilePath} : null,
				notes: toGeneratedText(
					row.notesIdResult,
					row.notesText,
					row.notesStatus,
					row.notesErrorMessage,
					row.notesCreatedAt,
					row.notesUpdatedAt
				),
				summary: toGeneratedText(
					row.summaryIdResult,
					row.summaryText,
					row.summaryStatus,
					row.summaryErrorMessage,
					row.summaryCreatedAt,
					row.summaryUpdatedAt
				),
			};
		});
		const detailsById = new Map(details.map((detail) => [detail.id, detail]));
		return ids.flatMap((id) => {
			const detail = detailsById.get(id);
			return detail ? [detail] : [];
		});
	}

	async getLessonDetail(id: number): Promise<LessonDetail | null> {
		const [detail] = await this.getLessonDetails([id]);
		return detail ?? null;
	}

	async setRecordingUploadStatus(recordingId: number, status: RecordingStatus): Promise<void> {
		const result = await this.db.runAsync(
			`UPDATE recordings SET upload_status = ?1 WHERE id = ?2`,
			status,
			recordingId
		);
		if (result.changes === 0) throw new Error("Recording was not found");
	}

	async getRecordingUploadDetails(recordingId: number): Promise<{
		filePath: string | null;
		title: string | null;
		subjectId: number | null;
		uploadStatus: RecordingStatus;
	}> {
		const details = await this.db.getFirstAsync<{
			filePath: string | null;
			title: string | null;
			subjectId: number | null;
			uploadStatus: RecordingStatus;
		}>(
			`SELECT r.file_path AS filePath, r.upload_status AS uploadStatus,
				(SELECT l.title FROM lessons l
				 WHERE l.recording_id = r.id ORDER BY l.id LIMIT 1) AS title,
				(SELECT l.subject_id FROM lessons l
				 WHERE l.recording_id = r.id ORDER BY l.id LIMIT 1) AS subjectId
			 FROM recordings r
			 WHERE r.id = ?1`,
			recordingId
		);
		if (!details) throw new Error("Recording was not found");
		return details;
	}

	async updateUploadedRecording(
		recordingId: number,
		remoteId: number,
		remotePath: string
	): Promise<void> {
		if (!Number.isSafeInteger(remoteId) || remoteId <= 0) {
			throw new Error("Remote recording ID must be a positive safe integer");
		}
		if (!remotePath.trim()) throw new Error("Remote recording path cannot be empty");

		await this.db.withTransactionAsync(async () => {
			const recording = await this.db.getFirstAsync<{id: number}>(
				`SELECT id FROM recordings WHERE id = ?1`,
				recordingId
			);
			if (!recording) throw new Error("Recording was not found");

			const conflictingId = await this.db.getFirstAsync<{id: number}>(
				`SELECT id FROM recordings WHERE id = ?1 AND id != ?2`,
				remoteId,
				recordingId
			);
			if (conflictingId) {
				throw new Error(`Recording ID ${remoteId} is already in use`);
			}

			const conflictingPath = await this.db.getFirstAsync<{id: number}>(
				`SELECT id FROM recordings WHERE remote_path = ?1 AND id != ?2`,
				remotePath,
				recordingId
			);
			if (conflictingPath) {
				throw new Error(
					"Remote recording path is already associated with another recording"
				);
			}

			const result = await this.db.runAsync(
				`UPDATE recordings
				 SET id = ?1, remote_path = ?2, upload_status = ?3
				 WHERE id = ?4`,
				remoteId,
				remotePath,
				RecordingStatus.Uploaded,
				recordingId
			);
			if (result.changes === 0) throw new Error("Recording was not found");
		});
	}

	async assertRecordingCanBeDeleted(recordingId: number): Promise<void> {
		const recording = await this.db.getFirstAsync<{id: number}>(
			`SELECT id FROM recordings WHERE id = ?1`,
			recordingId
		);
		if (!recording) throw new Error("Recording was not found");

		const children = await this.db.getFirstAsync<{hasChildren: number}>(
			`SELECT
				EXISTS(SELECT 1 FROM lessons WHERE recording_id = ?1)
				OR EXISTS(SELECT 1 FROM transcriptions WHERE recording_id = ?1)
				OR EXISTS(SELECT 1 FROM lesson_notes WHERE recording_id = ?1)
				OR EXISTS(SELECT 1 FROM lesson_summaries WHERE recording_id = ?1)
				AS hasChildren`,
			recordingId
		);
		if (children?.hasChildren) {
			throw new Error("Cannot delete a recording that has dependent records");
		}
	}

	async deleteRecording(recordingId: number): Promise<void> {
		await this.db.withTransactionAsync(async () => {
			await this.assertRecordingCanBeDeleted(recordingId);
			const result = await this.db.runAsync(
				`DELETE FROM recordings WHERE id = ?1`,
				recordingId
			);
			if (result.changes === 0) throw new Error("Recording was not found");
		});
	}

	async setLessonStatus(
		lessonId: number,
		status: LessonStatus,
		errorMessage: string | null = null
	): Promise<void> {
		await this.db.runAsync(
			`UPDATE lessons SET status = ?1, error_message = ?2,
				updated_at = ?3 WHERE id = ?4`,
			status,
			errorMessage,
			new Date().toISOString(),
			lessonId
		);
	}

	async saveTranscription(
		lessonId: number,
		text: string | null,
		status: TranscriptionStatus,
		errorMessage: string | null = null,
		filePath: string | null = null
	): Promise<void> {
		const lesson = await this.getLesson(lessonId);
		if (!lesson) throw new Error("Lesson was not found");
		await this.saveTranscriptionForRecording(
			lesson.recordingId,
			text,
			status,
			errorMessage,
			filePath
		);
	}

	async saveTranscriptionForRecording(
		recordingId: number,
		text: string | null,
		status: TranscriptionStatus,
		errorMessage: string | null = null,
		filePath: string | null = null
	): Promise<number> {
		let transcriptionId: number | null = null;
		await this.db.withTransactionAsync(async () => {
			await this.db.runAsync(
				`INSERT INTO transcriptions
					(recording_id, file_path, text, status, error_message)
				 VALUES (?1, ?2, ?3, ?4, ?5)
				 ON CONFLICT(recording_id) DO UPDATE SET
					file_path = excluded.file_path,
					text = excluded.text,
					status = excluded.status,
					error_message = excluded.error_message,
					updated_at = CURRENT_TIMESTAMP`,
				recordingId,
				filePath,
				text,
				status,
				errorMessage
			);

			const transcription = await this.db.getFirstAsync<{id: number}>(
				`SELECT id FROM transcriptions WHERE recording_id = ?1`,
				recordingId
			);
			if (!transcription) throw new Error("Failed to save transcription");
			transcriptionId = transcription.id;
		});

		if (transcriptionId == null) throw new Error("Failed to save transcription");
		return transcriptionId;
	}

	async saveNotes(
		lessonId: number,
		content: string | null,
		status: TranscriptionStatus,
		errorMessage: string | null = null
	): Promise<void> {
		const lesson = await this.getLesson(lessonId);
		if (!lesson) throw new Error("Lesson was not found");
		await this.db.runAsync(
			`
			INSERT INTO lesson_notes
				(recording_id, content, status, error_message)
			VALUES (?1, ?2, ?3, ?4)
			ON CONFLICT(recording_id) DO UPDATE SET
				content = excluded.content,
				status = excluded.status,
				error_message = excluded.error_message,
				updated_at = CURRENT_TIMESTAMP
		`,
			lesson.recordingId,
			content,
			status,
			errorMessage
		);
	}

	async saveSummary(
		lessonId: number,
		content: string | null,
		status: TranscriptionStatus,
		errorMessage: string | null = null
	): Promise<void> {
		const lesson = await this.getLesson(lessonId);
		if (!lesson) throw new Error("Lesson was not found");
		await this.db.runAsync(
			`
			INSERT INTO lesson_summaries
				(recording_id, content, status, error_message)
			VALUES (?1, ?2, ?3, ?4)
			ON CONFLICT(recording_id) DO UPDATE SET
				content = excluded.content,
				status = excluded.status,
				error_message = excluded.error_message,
				updated_at = CURRENT_TIMESTAMP
		`,
			lesson.recordingId,
			content,
			status,
			errorMessage
		);
	}

	async createRecording(
		filePath: string,
		durationMs: number,
		recordingStatus: RecordingStatus,
		remotePath: string | null = null
	): Promise<number> {
		const result = await this.db.runAsync(
			`INSERT INTO recordings (file_path, upload_status, duration_ms, remote_path)
			 VALUES (?1, ?2, ?3, ?4)`,
			filePath,
			recordingStatus,
			durationMs,
			remotePath
		);
		return result.lastInsertRowId;
	}

	// async createTranscription(transcription: Transcription, recording: Recording): Promise<void>;
	// async createTranscription(_1: Transcription, _2: Recording): Promise<void> {
	// 	if (_2.id == null) throw new Error("Recording id is required");
	// 	await this.saveTranscriptionForRecording(_2.id, null, _1.status, null, _1.path);
	// }
}
