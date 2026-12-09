import TranscriptionStatus from "@/enum/TranscriptionStatus";
import { isAxiosError } from "axios";
import { api } from "../../api/axios";
import { useDatabase } from "../../hooks/useDatabase";

const summaryEndpoint = process.env.EXPO_PUBLIC_ENDPNT_SUMMARY_GEMINI ?? "/summary-gemini";
const summaryModel = process.env.EXPO_PUBLIC_SUMMARY_MODEL ?? "gemini-2.5-flash";

function parseSummaryResponse(data: unknown): string {
	if (typeof data === "string" && data.trim()) return data;
	if (typeof data === "object" && data !== null) {
		const summary = (data as Record<string, unknown>).summary;
		if (typeof summary === "string" && summary.trim()) return summary;
	}
	throw new Error("Summary API returned no text");
}

export function apiErrorMessage(error: unknown, fallback: string): string {
	if (isAxiosError(error)) {
		const data = error.response?.data;
		if (typeof data === "string" && data.trim()) return data;
		if (typeof data === "object" && data !== null) {
			const {title, error: message, detail} = data as Record<string, unknown>;
			for (const value of [detail, message, title]) {
				if (typeof value === "string" && value.trim()) return value;
			}
		}
		return error.message;
	}
	return error instanceof Error ? error.message : fallback;
}

export default function useSummaryService() {
	const database = useDatabase();

	/** Generates the summary + notes for a lesson's uploaded recording and stores them. */
	const generateSummary = async (lessonId: number, forceNew = false): Promise<string> => {
		const lesson = await database.getLesson(lessonId);
		if (!lesson) throw new Error("Lesson was not found");

		await database.saveSummary(lessonId, null, TranscriptionStatus.Processing);
		await database.saveNotes(lessonId, null, TranscriptionStatus.Processing);
		try {
			const response = await api.post<unknown>(summaryEndpoint, null, {
				params: {recordingId: lesson.recordingId, model: summaryModel, forceNew},
			});
			const text = parseSummaryResponse(response.data);
			// The text holds both parts; the pages pick <summary> or <notes> out of it.
			await database.saveSummary(lessonId, text, TranscriptionStatus.Ready);
			await database.saveNotes(lessonId, text, TranscriptionStatus.Ready);
			return text;
		} catch (error) {
			const message = apiErrorMessage(error, "Generating the summary failed");
			await database.saveSummary(lessonId, null, TranscriptionStatus.Error, message);
			await database.saveNotes(lessonId, null, TranscriptionStatus.Error, message);
			throw new Error(message);
		}
	};

	return {generateSummary};
}
