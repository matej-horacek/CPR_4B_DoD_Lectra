
import { RecordingStatus } from "@/enum/RecordingStatus";
import TranscriptionStatus from "@/enum/TranscriptionStatus";
import type { LessonDetail } from "@/models/DB/Database";
import { Recording } from "@/models/Recording";
import { useEffect, useRef, useState } from "react";
import { useDatabase } from "../../hooks/useDatabase";
import useRecordingService from "./useRecordingService";
import useSummaryService, { apiErrorMessage } from "./useSummaryService";
import useTranscriptionService from "./useTranscriptionService";

export type ProcessingStage =
	| "idle"
	| "uploading"
	| "transcribing"
	| "summarizing"
	| "done"
	| "error";

export default function useLessonProcessing(onChanged: () => void) {
	const database = useDatabase();
	const recordingService = useRecordingService();
	const transcriptionService = useTranscriptionService();
	const summaryService = useSummaryService();
	const [stage, setStage] = useState<ProcessingStage>("idle");
	const [error, setError] = useState<string | null>(null);
	// Lesson waiting for its transcript before the summary step can run.
	const waitingForTranscript = useRef<number | null>(null);

	const fail = (cause: unknown) => {
		setStage("error");
		setError(apiErrorMessage(cause, "Processing failed"));
		onChanged();
	};

	const summarize = async (lessonId: number) => {
		setStage("summarizing");
		onChanged();
		await summaryService.generateSummary(lessonId);
		setStage("done");
		onChanged();
	};

	// The transcription service polls on its own; continue once it reports a result.
	const {transcriptionStatus} = transcriptionService;
	useEffect(() => {
		const lessonId = waitingForTranscript.current;
		if (lessonId == null) return;
		if (transcriptionStatus === TranscriptionStatus.Ready) {
			waitingForTranscript.current = null;
			summarize(lessonId).catch(fail);
		} else if (transcriptionStatus === TranscriptionStatus.Error) {
			waitingForTranscript.current = null;
			fail(new Error(transcriptionService.transcriptionError ?? "Transcription failed"));
		}
		// summarize/fail only use stable setters and services.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [transcriptionStatus]);

	const process = async (lesson: LessonDetail) => {
		if (stage === "uploading" || stage === "transcribing" || stage === "summarizing") return;
		setError(null);
		try {
			let recordingId = lesson.recordingId;
			if (lesson.recording.uploadStatus !== RecordingStatus.Uploaded) {
				setStage("uploading");
				const uploaded = await recordingService.uploadRecording(recordingId, lesson.title);
				recordingId = uploaded.id;
				onChanged();
			}

			const current = await database.getLessonDetail(lesson.id);
			if (current?.transcription?.status !== TranscriptionStatus.Ready) {
				setStage("transcribing");
				const recording = new Recording(
					lesson.recording.durationMs,
					lesson.title,
					lesson.recording.createdAt,
					lesson.recording.filePath ?? undefined
				);
				recording.id = recordingId;
				waitingForTranscript.current = lesson.id;
				await transcriptionService.transcribeRecording(recording);
				onChanged();
				return; // the effect above continues when the transcript arrives
			}

			await summarize(lesson.id);
		} catch (cause) {
			waitingForTranscript.current = null;
			fail(cause);
		}
	};

	return {
		process,
		stage,
		error,
		busy: stage === "uploading" || stage === "transcribing" || stage === "summarizing",
	};
}
