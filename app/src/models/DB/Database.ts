import { LessonStatus } from "@/enum/LessonStatus";
import { RecordingStatus } from "@/enum/RecordingStatus";
import TranscriptionStatus from "@/enum/TranscriptionStatus";
import * as SQLite from "expo-sqlite";
import { Recording } from "../Recording";
import { Transcription } from "../Transcription";
import { LessonDetailView } from "./LessonDetailView";
import { deleteRecordingFile } from "@/utils/StoreFile";
import { migrateRecordingStorage } from "./migrateRecordingStorage";

export type Subject = {
	id: number;
	name: string;
	color: string;
	createdAt: Date;
	updatedAt: Date;
};

export type Lesson = {
	id: number;
	subjectId: number | null;
	recordingId: number;
	transcriptionId: number | null;
	notesId: number | null;
	summaryId: number | null;
	title: string;
	status: "recorded" | "processing" | "done" | "error";
	errorMessage: string | null;
	createdAt: Date;
	updatedAt: Date;
};

export type RecordingDetail = {
	id: number;
	filePath: string | null;
	durationMs: number;
	uploadStatus: "pending" | "uploaded" | "failed";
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

export type LessonDetail = Lesson & {
	recording: RecordingDetail;
	transcription: GeneratedText | null;
	notes: GeneratedText | null;
	summary: GeneratedText | null;
};

type SqliteTimestamps = {
	createdAt: string;
	updatedAt: string;
};

type SqliteCreatedAt = {
	createdAt: string;
};

type SubjectRow = Omit<Subject, keyof SqliteTimestamps> & SqliteTimestamps;
type LessonRow = Omit<Lesson, keyof SqliteTimestamps> & SqliteTimestamps;
type RecordingDetailRow = Omit<RecordingDetail, keyof SqliteCreatedAt> & SqliteCreatedAt;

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

const toDateCreatedAt = <T extends SqliteCreatedAt>(
	row: T
): Omit<T, keyof SqliteCreatedAt> & {createdAt: Date} => ({
	...row,
	createdAt: parseDatabaseDate(row.createdAt),
});

export class Database {
	static DB: Database;
	private db: SQLite.SQLiteDatabase;

	constructor(db: SQLite.SQLiteDatabase) {
		this.db = db;
		Database.DB = this;
	}

	async initialize() {
		await this.db.execAsync(`PRAGMA foreign_keys = ON`);

		await this.db.execAsync(`
			CREATE TABLE IF NOT EXISTS subjects (
				id INTEGER PRIMARY KEY,
				name TEXT NOT NULL,
				color TEXT NOT NULL DEFAULT '#c4c5cb',
				created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
				updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
			);

			CREATE TABLE IF NOT EXISTS recordings (
				id INTEGER PRIMARY KEY,
				file_path TEXT,
				duration_ms INTEGER NOT NULL DEFAULT 0,
				upload_status TEXT NOT NULL DEFAULT 'Not uploaded'
					CHECK (upload_status IN ('Pending', 'Uploaded', 'Failed', 'Not uploaded')),
				created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
			);

			CREATE TABLE IF NOT EXISTS transcriptions (
				id INTEGER PRIMARY KEY,
				recording_id INTEGER NOT NULL UNIQUE,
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
				transcription_id INTEGER,
				notes_id INTEGER,
				summary_id INTEGER,
				title TEXT NOT NULL,
				status TEXT NOT NULL DEFAULT 'recorded'
					CHECK (status IN ('recorded', 'processing', 'done', 'error')),
				error_message TEXT,
				created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
				updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
				FOREIGN KEY (subject_id) REFERENCES subjects(id)
					ON DELETE SET NULL ON UPDATE CASCADE,
				FOREIGN KEY (recording_id) REFERENCES recordings(id)
					ON DELETE CASCADE ON UPDATE CASCADE,
				FOREIGN KEY (transcription_id) REFERENCES transcriptions(id)
					ON DELETE SET NULL ON UPDATE CASCADE,
				FOREIGN KEY (notes_id) REFERENCES lesson_notes(id)
					ON DELETE SET NULL ON UPDATE CASCADE,
				FOREIGN KEY (summary_id) REFERENCES lesson_summaries(id)
					ON DELETE SET NULL ON UPDATE CASCADE
			);
		`);
		await migrateRecordingStorage(this.db);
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
				transcription_id AS transcriptionId, notes_id AS notesId,
				summary_id AS summaryId, title, status,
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
				transcription_id AS transcriptionId, notes_id AS notesId,
				summary_id AS summaryId, title, status,
				error_message AS errorMessage,
				created_at AS createdAt, updated_at AS updatedAt
			FROM lessons WHERE id = ?1
		`,
			id
		);
		return rows[0] ? toDateTimestamps(rows[0]) : null;
	}

	async assignLessonSubject(lessonId: number, subjectId: number | null): Promise<void> {
		await this.db.runAsync(
			`UPDATE lessons SET subject_id = ?1, updated_at = ?2 WHERE id = ?3`,
			subjectId,
			new Date().toISOString(),
			lessonId
		);
	}

	async deleteLesson(id: number): Promise<void> {
		const lesson = await this.getLesson(id);
		if (!lesson) return;
		const recording = await this.db.getFirstAsync<{ filePath: string | null }>(
			`SELECT file_path AS filePath FROM recordings WHERE id = ?1`, lesson.recordingId
		);
		await this.db.runAsync(`DELETE FROM lessons WHERE id = ?1`, id);
		await this.db.runAsync(`DELETE FROM recordings WHERE id = ?1`, lesson.recordingId);
		if (recording?.filePath) {
			try { await deleteRecordingFile(recording.filePath); }
			catch (cause) { console.warn("Could not clean up stored recording audio:", cause); }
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
				l.transcription_id AS transcriptionId,
				l.notes_id AS notesId,
				l.summary_id AS summaryId,
				l.title AS title,
				l.status AS status,
				l.error_message AS errorMessage,
				l.created_at AS createdAt,
				l.updated_at AS updatedAt,
				r.file_path AS recordingFilePath,
				r.duration_ms AS recordingDurationMs,
				r.upload_status AS recordingUploadStatus,
				r.created_at AS recordingCreatedAt,
				t.id AS transcriptionIdResult,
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
				ON t.id = l.transcription_id
				AND t.recording_id = l.recording_id
			LEFT JOIN lesson_notes n
				ON n.id = l.notes_id
				AND n.recording_id = l.recording_id
			LEFT JOIN lesson_summaries s
				ON s.id = l.summary_id
				AND s.recording_id = l.recording_id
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

			return {
				id: row.lessonId,
				subjectId: row.subjectId,
				recordingId: row.recordingId,
				transcriptionId: row.transcriptionId,
				notesId: row.notesId,
				summaryId: row.summaryId,
				title: row.title,
				status: row.status,
				errorMessage: row.errorMessage,
				createdAt: parseDatabaseDate(row.createdAt),
				updatedAt: parseDatabaseDate(row.updatedAt),
				recording: {
					id: row.recordingId,
					filePath: row.recordingFilePath,
					durationMs: row.recordingDurationMs,
					uploadStatus: row.recordingUploadStatus,
					createdAt: parseDatabaseDate(row.recordingCreatedAt),
				},
				transcription: toGeneratedText(
					row.transcriptionIdResult,
					row.transcriptionText,
					row.transcriptionStatus,
					row.transcriptionErrorMessage,
					row.transcriptionCreatedAt,
					row.transcriptionUpdatedAt
				),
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

	async setRecordingUploadStatus(
		recordingId: number,
		status: "pending" | "uploaded" | "failed"
	): Promise<void> {
		await this.db.runAsync(
			`UPDATE recordings SET upload_status = ?1 WHERE id = ?2`,
			status,
			recordingId
		);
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
		errorMessage: string | null = null
	): Promise<void> {
		const lesson = await this.getLesson(lessonId);
		if (!lesson) throw new Error("Lesson was not found");
		const result = await this.db.runAsync(
			`
			INSERT INTO transcriptions
				(recording_id, text, status, error_message)
			VALUES (?1, ?2, ?3, ?4)
			ON CONFLICT(recording_id) DO UPDATE SET
				text = excluded.text,
				status = excluded.status,
				error_message = excluded.error_message,
				updated_at = CURRENT_TIMESTAMP
		`,
			lesson.recordingId,
			text,
			status,
			errorMessage
		);

		const transcription = await this.db.getFirstAsync<{id: number}>(
			`SELECT id FROM transcriptions WHERE recording_id = ?1`,
			lesson.recordingId
		);
		if (!transcription) throw new Error("Failed to save transcription");
		await this.db.runAsync(
			`UPDATE lessons SET transcription_id = ?1, updated_at = ?2 WHERE id = ?3`,
			transcription.id,
			new Date().toISOString(),
			lessonId
		);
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

		const notes = await this.db.getFirstAsync<{id: number}>(
			`SELECT id FROM lesson_notes WHERE recording_id = ?1`,
			lesson.recordingId
		);
		if (!notes) throw new Error("Failed to save lesson notes");
		await this.db.runAsync(
			`UPDATE lessons SET notes_id = ?1, updated_at = ?2 WHERE id = ?3`,
			notes.id,
			new Date().toISOString(),
			lessonId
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

		const summary = await this.db.getFirstAsync<{id: number}>(
			`SELECT id FROM lesson_summaries WHERE recording_id = ?1`,
			lesson.recordingId
		);
		if (!summary) throw new Error("Failed to save lesson summary");
		await this.db.runAsync(
			`UPDATE lessons SET summary_id = ?1, updated_at = ?2 WHERE id = ?3`,
			summary.id,
			new Date().toISOString(),
			lessonId
		);
	}

	async createRecording(
		filePath: string,
		durationMs: number,
		recordingStatus: RecordingStatus
	): Promise<number> {
		const result = await this.db.runAsync(
			`INSERT INTO recordings (file_path, upload_status, duration_ms)
			 VALUES (?1, ?2, ?3)`,
			filePath,
			recordingStatus,
			durationMs
		);
		return result.lastInsertRowId;
	}

	// async getUncategorized(): Promise<Recording[]> {
	// 	const lessons = await this.getUncategorizedLessons();
	// 	const recordings: Recording[] = [];
	// 	for (const lesson of lessons) {
	// 		const detail = await this.getLessonDetail(lesson.id);
	// 		if (!detail) continue;
	// 		const recording = new Recording(
	// 			detail.recording.durationMs,
	// 			detail.title,
	// 			new Date(detail.recording.createdAt),
	// 			detail.recording.filePath ?? undefined
	// 		);
	// 		recording.id = detail.recording.id;
	// 		recordings.push(recording);
	// 	}
	// 	return recordings;
	// }

	async createTranscription(transcription: Transcription, recording: Recording): Promise<void>;
	async createTranscription(_1: Transcription, _2: Recording): Promise<void> {
		if (_2.id == null) throw new Error("Recording id is required");
		await this.saveTranscription(
			(
				await this.db.getFirstAsync<{id: number}>(
					`SELECT id FROM lessons WHERE recording_id = ?1`,
					_2.id
				)
			)?.id ?? 0,
			_1.path,
			_1.status
		);
	}
}
