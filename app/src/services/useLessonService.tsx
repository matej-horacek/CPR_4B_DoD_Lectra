import { RecordingStatus } from "@/enum/RecordingStatus";
import type { Lesson } from "@/models/DB/Database";
import type { Recording } from "@/models/Recording";
import { useMutation } from "@tanstack/react-query";
import { api } from "../../api/axios";
import { useDatabase } from "../../hooks/useDatabase";
import useRecordingService from "./useRecordingService";

type UpdateLessonTitleInput = {
	lessonId: number;
	title: string;
};

type CreateLessonInput = {
	title: string;
	recording: Recording;
	subjectId: number;
	upload: boolean;
};

type AssignLessonSubjectInput = {
	lessonId: number;
	subjectId: number;
};

const recordingsEndpoint = process.env.EXPO_PUBLIC_ENDPNT_RCRDNGS ?? "";
const titleEndpoint = process.env.EXPO_PUBLIC_ENDPNT_RCRDNGS_TITLE ?? "";
const subjectEndpoint = process.env.EXPO_PUBLIC_ENDPNT_RCRDNGS_SUBJECT ?? "";
const jsonHeaders = {headers: {"Content-Type": "application/json"}};

function getRecordingEndpoint(recordingId: number, operationEndpoint: string): string {
	if (!recordingsEndpoint || !operationEndpoint) {
		throw new Error("Recording endpoint is not configured");
	}
	if (!Number.isSafeInteger(recordingId) || recordingId <= 0) {
		throw new Error("Recording ID must be a positive safe integer");
	}

	const base = recordingsEndpoint.replace(/\/+$/, "");
	const operation =
		operationEndpoint.startsWith("/") ? operationEndpoint : `/${operationEndpoint}`;
	return `${base}/${recordingId}${operation}`;
}

export default function useLessonService() {
	const database = useDatabase();
	const recordingService = useRecordingService();

	const createLessonMutation = useMutation({
		mutationFn: async ({
			title,
			subjectId,
			recording,
			upload,
		}: CreateLessonInput): Promise<Lesson> => {
			if (!title.trim()) throw new Error("Title cannot be empty");

			const recordingId = recording.id;
			if (recordingId == null) throw new Error("Recording ID is required");
			const details = await database.getRecordingUploadDetails(recordingId);
			let resolvedRecordingId = recordingId;
			let resolvedTitle = title;
			let didUpload = false;

			if (upload && details.uploadStatus === RecordingStatus.Pending) {
				throw new Error(
					"Recording upload is pending; wait for it to finish before creating a lesson"
				);
			}
			if (upload && details.uploadStatus !== RecordingStatus.Uploaded) {
				console.log("Upload");
				const uploadedRecording = await recordingService.uploadRecording(
					recordingId,
					title
				);
				resolvedRecordingId = uploadedRecording.id;
				resolvedTitle = uploadedRecording.title;
				recording.id = uploadedRecording.id;
				recording.remotePath = uploadedRecording.filePath;
				didUpload = true;
				console.log("Uploaded");
			}

			const existingLesson = await database.getLessonByRecordingId(resolvedRecordingId);
			if (existingLesson) {
				if (didUpload && existingLesson.title !== resolvedTitle) {
					await database.updateLessonTitle(existingLesson.id, resolvedTitle);
				}
				return (await database.getLesson(existingLesson.id)) ?? existingLesson;
			}

			return database.createLesson(subjectId, resolvedTitle, resolvedRecordingId);
		},
	});

	const updateLessonTitleMutation = useMutation({
		mutationFn: async ({lessonId, title}: UpdateLessonTitleInput) => {
			const cleanTitle = title.trim();
			if (!cleanTitle) throw new Error("Lesson title cannot be empty");

			const lesson = await database.getLesson(lessonId);
			if (!lesson) throw new Error("Lesson was not found");

			const endpoint = getRecordingEndpoint(lesson.recordingId, titleEndpoint);
			await api.patch<void>(endpoint, JSON.stringify(cleanTitle), jsonHeaders);
			await database.updateLessonTitle(lessonId, cleanTitle);
		},
	});

	const assignLessonSubjectMutation = useMutation({
		mutationFn: async ({lessonId, subjectId}: AssignLessonSubjectInput) => {
			if (!Number.isSafeInteger(subjectId) || subjectId <= 0) {
				throw new Error("Subject ID must be a positive safe integer");
			}

			const lesson = await database.getLesson(lessonId);
			if (!lesson) throw new Error("Lesson was not found");
			if (!(await database.getSubject(subjectId))) {
				throw new Error("Subject was not found");
			}

			const endpoint = getRecordingEndpoint(lesson.recordingId, subjectEndpoint);
			await api.patch<void>(endpoint, JSON.stringify(subjectId), jsonHeaders);
			await database.assignLessonSubject(lessonId, subjectId);
		},
	});

	const deleteLessonMutation = useMutation({
		mutationFn: async (lessonId: number) => {
			const lesson = await database.getLesson(lessonId);
			if (!lesson) throw new Error("Lesson was not found");
			await database.assertLessonCanBeDeleted(lessonId);

			const recording = await database.getRecordingUploadDetails(lesson.recordingId);
			if (recording.uploadStatus === RecordingStatus.Pending) {
				throw new Error("Cannot delete a lesson while its recording upload is pending");
			}
			if (recording.uploadStatus === RecordingStatus.Uploaded) {
				await recordingService.deleteRecordingFromApi(lesson.recordingId);
			}

			await database.deleteLesson(lessonId);
		},
	});

	return {
		createLesson: (title: string, subjectId: number, recording: Recording, upload: boolean) =>
			createLessonMutation.mutateAsync({title, subjectId, recording, upload}),
		isCreatingLesson: createLessonMutation.isPending,
		deleteLesson: (lessonId: number) => deleteLessonMutation.mutateAsync(lessonId),
		isDeletingLesson: deleteLessonMutation.isPending,
		updateLessonTitle: (lessonId: number, title: string) =>
			updateLessonTitleMutation.mutateAsync({lessonId, title}),
		isUpdatingLessonTitle: updateLessonTitleMutation.isPending,
		assignLessonSubject: (lessonId: number, subjectId: number) =>
			assignLessonSubjectMutation.mutateAsync({lessonId, subjectId}),
		isAssigningLessonSubject: assignLessonSubjectMutation.isPending,
	};
}
