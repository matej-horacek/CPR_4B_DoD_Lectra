import { RecordingStatus } from "@/enum/RecordingStatus";
import TranscriptionStatus from "@/enum/TranscriptionStatus";
import type { LessonDetail } from "@/models/DB/Database";
import { Recording } from "@/models/Recording";
import useLessonService from "@/services/useLessonService";
import useTranscriptionService from "@/services/useTranscriptionService";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
    KeyboardAvoidingView,
    Platform,
    Pressable,
    ScrollView,
    Text,
    TextInput,
    View,
} from "react-native";
import { useDatabase } from "../../hooks/useDatabase";

interface EditLessonPageProps {
	lessonId: number;
	subjectId?: number;
}

function getErrorMessage(error: unknown): string {
	return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}

export default function EditLessonPage({lessonId, subjectId}: EditLessonPageProps) {
	const database = useDatabase();
	const router = useRouter();
	const lessonService = useLessonService();
	const transcriptionService = useTranscriptionService();

	const [title, setTitle] = useState("");
	const [lesson, setLesson] = useState<LessonDetail | null>(null);
	const [loadedSubject, setLoadedSubject] = useState<{id: number; name: string} | null>(null);
	const [isLoading, setIsLoading] = useState(true);
	const [loadError, setLoadError] = useState("");
	const [saveError, setSaveError] = useState("");
	const [message, setMessage] = useState("");
	const [isSaving, setIsSaving] = useState(false);
	const [loadAttempt, setLoadAttempt] = useState(0);
	const selectedSubjectId = subjectId ?? lesson?.subjectId ?? null;
	const subjectName = loadedSubject?.id === selectedSubjectId ? loadedSubject.name : "";

	useEffect(() => {
		let active = true;

		database
			.getLessonDetail(lessonId)
			.then((detail) => {
				if (!active) return;
				if (!detail) throw new Error("Lesson was not found");
				setLesson(detail);
				setTitle(detail.title);
				setIsLoading(false);
			})
			.catch((error: unknown) => {
				if (!active) return;
				setLoadError(getErrorMessage(error));
				setIsLoading(false);
			});

		return () => {
			active = false;
		};
	}, [database, lessonId, loadAttempt]);

	useEffect(() => {
		if (selectedSubjectId == null) return;

		let active = true;
		database
			.getSubject(selectedSubjectId)
			.then((subject) => {
				if (active) {
					setLoadedSubject({
						id: selectedSubjectId,
						name: subject?.name ?? "",
					});
				}
			})
			.catch((error: unknown) => {
				if (active) setSaveError(getErrorMessage(error));
			});
		return () => {
			active = false;
		};
	}, [database, selectedSubjectId]);

	const saveLesson = async (transcribeAfterSave: boolean): Promise<boolean> => {
		const cleanTitle = title.trim();
		if (!cleanTitle) {
			setSaveError("Enter a lesson name.");
			return false;
		}
		if (selectedSubjectId == null) {
			setSaveError("Choose a folder for this lesson.");
			return false;
		}

		setIsSaving(true);
		setSaveError("");
		setMessage("");
		let lessonWasSaved = false;

		console.log("Error");

		try {
			const currentLesson = await database.getLesson(lessonId);
			if (!currentLesson) throw new Error("Lesson was not found");
			const recording = await database.getRecordingUploadDetails(currentLesson.recordingId);
			if (recording.uploadStatus === RecordingStatus.Pending) {
				throw new Error("The recording is still uploading. Please try again shortly.");
			}

			console.log("No error");

			if (recording.uploadStatus === RecordingStatus.Uploaded) {
				if (currentLesson.title !== cleanTitle) {
					await lessonService.updateLessonTitle(lessonId, cleanTitle);
				}
				if (currentLesson.subjectId !== selectedSubjectId) {
					await lessonService.assignLessonSubject(lessonId, selectedSubjectId);
				}
			} else {
				console.log("Upload");
				await database.updateLessonTitle(lessonId, cleanTitle);
				await database.assignLessonSubject(lessonId, selectedSubjectId);
				console.log("Update");

				const detail = await database.getLessonDetail(lessonId);
				console.log("getDetail");

				if (!detail) throw new Error("Lesson was not found after saving");
				const recordingToUpload = new Recording(
					detail.recording.durationMs,
					cleanTitle,
					detail.recording.createdAt,
					detail.recording.filePath ?? undefined,
					detail.recording.remotePath
				);

				recordingToUpload.id = detail.recordingId;
				console.log("Create");
				await lessonService.createLesson(
					cleanTitle,
					selectedSubjectId,
					recordingToUpload,
					true
				);

				console.log("Created");
			}

			const savedLesson = await database.getLessonDetail(lessonId);
			if (!savedLesson) throw new Error("Lesson could not be loaded after saving");
			lessonWasSaved = true;
			setLesson(savedLesson);
			setTitle(savedLesson.title);

			if (transcribeAfterSave) {
				const savedRecording = new Recording(
					savedLesson.recording.durationMs,
					savedLesson.title,
					savedLesson.recording.createdAt,
					savedLesson.recording.filePath ?? undefined,
					savedLesson.recording.remotePath
				);
				savedRecording.id = savedLesson.recordingId;
				await transcriptionService.transcribeRecording(savedRecording);
				setMessage("Lesson saved. Transcription started.");
			} else {
				router.back();
			}
		} catch (error) {
			setSaveError(
				transcribeAfterSave && lessonWasSaved ?
					`Lesson saved, but transcription could not be started: ${getErrorMessage(error)}`
				:	getErrorMessage(error)
			);
			return false;
		} finally {
			setIsSaving(false);
		}

		return true;
	};

	const canSave =
		!isLoading &&
		!loadError &&
		!isSaving &&
		!transcriptionService.isTranscribing &&
		title.trim().length > 0 &&
		selectedSubjectId != null;

	return (
		<KeyboardAvoidingView
			className="flex-1 bg-[#111215]"
			behavior={Platform.OS === "ios" ? "padding" : undefined}
		>
			{isLoading ?
				<View className="flex-1 items-center justify-center px-6">
					<Text className="text-[14px] text-[#c5c5ce]">Loading lesson…</Text>
				</View>
			: loadError ?
				<View className="flex-1 items-center justify-center gap-3 px-6">
					<Text
						className="text-center text-[14px] text-[#f4a0a0]"
						accessibilityRole="alert"
					>
						{loadError}
					</Text>
					<Pressable
						accessibilityRole="button"
						onPress={() => {
							setIsLoading(true);
							setLoadError("");
							setLoadAttempt((attempt) => attempt + 1);
						}}
						className="min-h-[44px] justify-center px-4"
					>
						<Text className="text-[14px] font-semibold text-[#c5c4ff]">Try again</Text>
					</Pressable>
				</View>
			:	<>
					<ScrollView
						className="flex-1"
						contentContainerClassName="w-full max-w-[440px] self-center gap-6 px-6 pt-8 pb-6"
						keyboardShouldPersistTaps="handled"
					>
						<View>
							<Text
								nativeID="lesson-name-label"
								className="mb-2 text-[13px] font-medium text-[#c5c5ce]"
							>
								Lesson name
							</Text>
							<TextInput
								accessibilityLabel="Lesson name"
								accessibilityLabelledBy="lesson-name-label"
								value={title}
								onChangeText={(value) => {
									setTitle(value);
									setSaveError("");
									setMessage("");
								}}
								placeholder="Enter a lesson name"
								placeholderTextColor="#85858c"
								selectionColor="#ededf0"
								maxLength={120}
								returnKeyType="done"
								className="min-h-[52px] rounded-[10px] border border-[#35363e] bg-[#1a1b20] px-4 py-3 text-[16px] text-[#f5f5f7]"
							/>
						</View>

						<View>
							<Text className="mb-2 text-[13px] font-medium text-[#c5c5ce]">
								Folder
							</Text>
							<Pressable
								accessibilityRole="button"
								accessibilityLabel={
									subjectName ?
										`Selected folder: ${subjectName}. Tap to choose another folder.`
									:	"Choose a folder"
								}
								disabled={isSaving}
								onPress={() =>
									router.push({
										pathname: "/select-folder",
										params: {lessonId: String(lessonId)},
									})
								}
								className="min-h-[52px] flex-row items-center justify-between rounded-[10px] border border-[#35363e] bg-[#1a1b20] px-4 py-3 active:opacity-70 disabled:opacity-50"
							>
								<Text
									numberOfLines={1}
									className={`flex-1 text-[15px] ${subjectName ? "text-[#f5f5f7]" : "text-[#85858c]"}`}
								>
									{subjectName || "Choose a folder"}
								</Text>
								<Text className="ml-3 text-[20px] text-[#c5c4ff]">›</Text>
							</Pressable>
						</View>

						{saveError ?
							<Text
								className="text-[13px] leading-5 text-[#f4a0a0]"
								accessibilityRole="alert"
								accessibilityLiveRegion="polite"
							>
								{saveError}
							</Text>
						:	null}
						{message ?
							<Text
								className="text-[13px] leading-5 text-[#c5c4ff]"
								accessibilityLiveRegion="polite"
							>
								{message}
							</Text>
						:	null}
						{transcriptionService.isTranscribing ?
							<Text
								className="text-[13px] leading-5 text-[#c5c5ce]"
								accessibilityLiveRegion="polite"
							>
								Transcription in progress…
							</Text>
						:	null}
						{transcriptionService.transcription?.status === TranscriptionStatus.Ready ?
							<Text
								className="text-[13px] leading-5 text-[#c5c4ff]"
								accessibilityLiveRegion="polite"
							>
								Transcription complete.
							</Text>
						:	null}
						{transcriptionService.transcriptionError ?
							<Text
								className="text-[13px] leading-5 text-[#f4a0a0]"
								accessibilityRole="alert"
								accessibilityLiveRegion="polite"
							>
								Transcription failed: {transcriptionService.transcriptionError}
							</Text>
						:	null}
					</ScrollView>

					<View className="w-full max-w-[440px] self-center gap-3 px-6 pt-3 pb-6">
						<Pressable
							accessibilityRole="button"
							disabled={!canSave}
							onPress={async () => {
								const res = await saveLesson(true);
								if (res) {
									await router.dismissAll();
								}
							}}
							className="min-h-[52px] items-center justify-center rounded-[10px] bg-[#ededf0] px-4 py-3 active:opacity-70 disabled:opacity-40"
						>
							<Text className="text-[15px] font-semibold text-[#17181c]">
								{isSaving ? "Saving…" : "Save"}
							</Text>
						</Pressable>
						<Pressable
							accessibilityRole="button"
							disabled={!canSave}
							onPress={async () => {
								const res = await saveLesson(true);
								if (res) {
									await router.dismissAll();
								}
							}}
							className="min-h-[52px] items-center justify-center rounded-[10px] border border-[#7774c9] bg-[#29283b] px-4 py-3 active:opacity-70 disabled:opacity-40"
						>
							<Text className="text-[15px] font-semibold text-[#d3d1ff]">
								{isSaving ? "Saving…" : "Save & transcribe"}
							</Text>
						</Pressable>
					</View>
				</>
			}
		</KeyboardAvoidingView>
	);
}
