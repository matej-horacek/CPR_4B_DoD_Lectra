import type { RecordingStatus } from "@/enum/RecordingStatus";

export type LessonDetailView = {
	lessonId: number;
	subjectId: number | null;
	recordingId: number;
	title: string;
	status: "recorded" | "processing" | "done" | "error";
	errorMessage: string | null;
	createdAt: string;
	updatedAt: string;

	recordingFilePath: string | null;
	recordingRemotePath: string | null;
	recordingDurationMs: number;
	recordingUploadStatus: RecordingStatus;
	recordingCreatedAt: string;

	transcriptionIdResult: number | null;
	transcriptionFilePath: string | null;
	transcriptionText: string | null;
	transcriptionStatus: string | null;
	transcriptionErrorMessage: string | null;
	transcriptionCreatedAt: string | null;
	transcriptionUpdatedAt: string | null;

	notesIdResult: number | null;
	notesText: string | null;
	notesStatus: string | null;
	notesErrorMessage: string | null;
	notesCreatedAt: string | null;
	notesUpdatedAt: string | null;

	summaryIdResult: number | null;
	summaryText: string | null;
	summaryStatus: string | null;
	summaryErrorMessage: string | null;
	summaryCreatedAt: string | null;
	summaryUpdatedAt: string | null;
};
