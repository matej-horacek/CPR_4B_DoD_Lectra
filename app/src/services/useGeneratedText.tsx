import {RecordingStatus} from "@/enum/RecordingStatus";
import TranscriptionStatus from "@/enum/TranscriptionStatus";
import type {GeneratedText} from "@/models/DB/Database";
import {api} from "../../api/axios";
import {useDatabase} from "../../hooks/useDatabase";

type ParsedGeneratedText = {
	notes: string;
	summary: string;
};

const summaryEndpoint = process.env.EXPO_PUBLIC_ENDPNT_SUMMARY ?? "";

function isObject(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

function parseGeneratedTextResponse(value: unknown): ParsedGeneratedText {
	const responseText =
		typeof value === "string" ? value
		: isObject(value) && typeof value.summary === "string" ? value.summary
		: null;

	if (responseText == null) {
		throw new Error("Summary API returned an invalid response");
	}

	const notes = responseText.match(/<notes>([\s\S]*?)<\/notes>/i)?.[1]?.trim();
	const summary = responseText.match(/<summary>([\s\S]*?)<\/summary>/i)?.[1]?.trim();
	if (!notes || !summary) {
		throw new Error("Summary API response did not contain both notes and summary");
	}

	return {notes, summary};
}

function useGeneratedText() {
	const database = useDatabase();

	const fetchGenerated = async (lessonId: number): Promise<void> => {
		if (!summaryEndpoint) throw new Error("Summary API endpoint is not configured");
		if (!Number.isSafeInteger(lessonId) || lessonId <= 0) {
			throw new Error("Lesson ID must be a positive safe integer");
		}

		const lesson = await database.getLesson(lessonId);
		if (!lesson) throw new Error("Lesson was not found");
		const recording = await database.getRecordingUploadDetails(lesson.recordingId);
		if (recording.uploadStatus !== RecordingStatus.Uploaded) {
			throw new Error("Recording must be uploaded before generating notes and summary");
		}

		const response = await api.post<unknown>(summaryEndpoint, null, {
			params: {recordingId: lesson.recordingId},
		});
		const generatedText = parseGeneratedTextResponse(response.data);

		await database.saveNotes(
			lessonId,
			generatedText.notes,
			TranscriptionStatus.Ready
		);
		await database.saveSummary(
			lessonId,
			generatedText.summary,
			TranscriptionStatus.Ready
		);
	};

	const getLessonNotes = async (lessonId: number): Promise<GeneratedText | null> => {
		const lesson = await database.getLessonDetail(lessonId);
		return lesson?.notes ?? null;
	};

	const getLessonSummary = async (lessonId: number): Promise<GeneratedText | null> => {
		const lesson = await database.getLessonDetail(lessonId);
		return lesson?.summary ?? null;
	};

	return {fetchGenerated, getLessonNotes, getLessonSummary};
}

export default useGeneratedText;