import { RecordingStatus } from "@/enum/RecordingStatus";
import type { Recording } from "@/models/Recording";
import { getRecordingFile } from "@/utils/StoreFile";
import { AxiosError } from "axios";
import { File } from "expo-file-system";
import { api } from "../../api/axios";
import { useDatabase } from "../../hooks/useDatabase";

type GetRecordingsSuccessResponse = {
	id: number;
	userId?: number | null;
	subjectId?: number | null;
	title: string;
	filePath: string;
	notePath: string | null;
	createdAt: string;
};

const recordingsEndpoint = process.env.EXPO_PUBLIC_ENDPNT_RCRDNGS ?? "";
const uploadEndpoint = process.env.EXPO_PUBLIC_ENDPNT_RCRDNGS_UPLOAD ?? "";

function isObject(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

function parseOptionalId(value: unknown, field: string, index: number): number | null | undefined {
	if (value === undefined || value === null) return value;
	const id = Number(value);
	if (!Number.isSafeInteger(id) || id <= 0) {
		throw new Error(`Invalid ${field} at recording index ${index}`);
	}
	return id;
}

function parseRecordingsResponse(data: unknown): GetRecordingsSuccessResponse[] {
	if (!Array.isArray(data)) {
		const message = isObject(data) && typeof data.title === "string" ? data.title : null;
		throw new Error(message ?? "Recordings API returned an invalid response");
	}

	return data.map((recording, index) => {
		if (!isObject(recording)) {
			throw new Error(`Invalid recording at index ${index}`);
		}

		const id = Number(recording.id);
		const userId = parseOptionalId(recording.userId, "user ID", index);
		const subjectId = parseOptionalId(recording.subjectId, "subject ID", index);
		if (
			!Number.isSafeInteger(id) ||
			id <= 0 ||
			typeof recording.title !== "string" ||
			typeof recording.filePath !== "string" ||
			!(typeof recording.notePath === "string" || recording.notePath === null) ||
			typeof recording.createdAt !== "string" ||
			!Number.isFinite(Date.parse(recording.createdAt))
		) {
			throw new Error(`Invalid recording at index ${index}`);
		}

		return {
			id,
			...(userId !== undefined ? {userId} : {}),
			...(subjectId !== undefined ? {subjectId} : {}),
			title: recording.title,
			filePath: recording.filePath,
			notePath: recording.notePath,
			createdAt: recording.createdAt,
		};
	});
}

async function getAllRecordings(): Promise<GetRecordingsSuccessResponse[]> {
	if (!recordingsEndpoint) throw new Error("Recordings API endpoint is not configured");
	const response = await api.get<unknown>(recordingsEndpoint);
	return parseRecordingsResponse(response.data);
}

function useRecordingService() {
	const database = useDatabase();

	const uploadRecording = async (
		recordingId: number,
		titleOverride?: string
	): Promise<GetRecordingsSuccessResponse> => {
		if (!Number.isSafeInteger(recordingId) || recordingId <= 0) {
			throw new Error("Recording ID must be a positive safe integer");
		}
		if (!recordingsEndpoint || !uploadEndpoint) {
			throw new Error("Recording upload endpoint is not configured");
		}

		const details = await database.getRecordingUploadDetails(recordingId);
		if (details.uploadStatus === RecordingStatus.Uploaded) {
			throw new Error("Recording is already uploaded");
		}
		if (details.uploadStatus === RecordingStatus.Pending) {
			throw new Error("Recording upload is already pending");
		}
		if (!details.filePath) throw new Error("Recording file path is required for upload");

		console.log("Load");
		const expoFile = getRecordingFile(details.filePath);
		const file = new File(expoFile?.uri ?? "");
		if (!file.exists) throw new Error(`Recording file does not exist: ${details.filePath}`);

		const title =
			titleOverride === undefined ? details.title?.trim() || file.name : titleOverride.trim();
		if (!title) throw new Error("Recording title cannot be empty");

		console.log("Loaded");

		const beforeUpload = await getAllRecordings();
		const previousIds = new Set(beforeUpload.map(({id}) => id));
		const formData = new FormData();
		formData.append("file", file);
		formData.append("Title", title);
		// if (details.subjectId != null) {
		formData.append("SubjectId", String(details?.subjectId ?? 1));
		// }

		await database.setRecordingUploadStatus(recordingId, RecordingStatus.Pending);
		const endpoint = `${recordingsEndpoint.replace(/\/+$/, "")}/${uploadEndpoint.replace(/^\/+/, "")}`;
		try {
			console.log("Send");
			await api.post(endpoint, formData);
			console.log(api);
		} catch (error) {
			await database.setRecordingUploadStatus(recordingId, RecordingStatus.Failed);
			console.log(JSON.stringify((error as AxiosError).config));

			throw error;
		}

		const newlyUploaded = (await getAllRecordings()).filter(({id}) => !previousIds.has(id));
		if (newlyUploaded.length !== 1) {
			throw new Error(
				`Upload succeeded, but expected one new recording and found ${newlyUploaded.length}`
			);
		}

		const uploadedRecording = newlyUploaded[0];
		await database.updateUploadedRecording(
			recordingId,
			uploadedRecording.id,
			uploadedRecording.filePath
		);
		return uploadedRecording;
	};

	const deleteRecordingFromApi = async (recordingId: number) => {
		if (!recordingsEndpoint) throw new Error("Recordings API endpoint is not configured");
		if (!Number.isSafeInteger(recordingId) || recordingId <= 0) {
			throw new Error("Recording ID must be a positive safe integer");
		}

		const endpoint = `${recordingsEndpoint.replace(/\/+$/, "")}/${recordingId}`;
		await api.delete(endpoint);
	};

	const createRecording = async (recording: Recording, upload: boolean): Promise<number> => {
		if (recording.id != null) throw new Error("Recording already has a database ID");
		if (!recording.filePath) throw new Error("Recording file path is required");
		if (!recording.recordingName.trim()) throw new Error("Recording title cannot be empty");
		if (!Number.isFinite(recording.length) || recording.length < 0) {
			throw new Error("Recording duration must be a non-negative number");
		}

		const recordingId = await database.createRecording(
			recording.filePath,
			recording.length,
			RecordingStatus.NotUploaded
		);
		recording.id = recordingId;
		if (!upload) return recordingId;

		const uploadedRecording = await uploadRecording(recordingId, recording.recordingName);
		recording.id = uploadedRecording.id;
		recording.remotePath = uploadedRecording.filePath;
		return uploadedRecording.id;
	};

	return {
		getRecordings: async () => {
			const data = await getAllRecordings();

			await database.stashUnuploadedRecordings();
			try {
				await database.bulkCreateRecordings(
					data.map((recording) => ({
						id: recording.id,
						remotePath: recording.filePath,
						uploadStatus: RecordingStatus.Uploaded,
						filePath: null,
						createdAt: recording.createdAt,
						durationMs: 0,
					}))
				);
			} finally {
				await database.restoreStashedRecordings();
			}

			return data;
		},
		deleteRecording: async (recordingId: number) => {
			await database.assertRecordingCanBeDeleted(recordingId);
			await deleteRecordingFromApi(recordingId);
			await database.deleteRecording(recordingId);
		},
		deleteRecordingFromApi,
		uploadRecording,
		createRecording,
	};
}

export default useRecordingService;
