import {RecordingStatus} from "@/enum/RecordingStatus";
import TranscriptionStatus from "@/enum/TranscriptionStatus";
import type {Recording} from "@/models/Recording";
import {Transcription} from "@/models/Transcription";
import {saveTranscriptionFile} from "@/utils/StoreFile";
import {useEffect, useRef, useState} from "react";
import {api} from "../../api/axios";
import {useDatabase} from "../../hooks/useDatabase";

type PendingTranscription = {
	recordingId: number;
	localId: number;
	referenceId: number | null;
	name: string;
};

type TranscriptResult = {
	text: string;
	id: number | null;
};

const recordingsEndpoint = process.env.EXPO_PUBLIC_ENDPNT_RCRDNGS ?? "";
const transcribeEndpoint = process.env.EXPO_PUBLIC_ENDPNT_RCRDNGS_TRANSCRIBE ?? "";
const transcriptEndpoint = process.env.EXPO_PUBLIC_ENDPNT_RCRDNGS_TRANSCRIPT ?? "";
const POLL_INTERVAL_MS = 3000;

function isObject(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

function getRecordingEndpoint(recordingId: number, operationEndpoint: string): string {
	if (!recordingsEndpoint || !operationEndpoint) {
		throw new Error("Transcription endpoints are not configured");
	}
	if (!Number.isSafeInteger(recordingId) || recordingId <= 0) {
		throw new Error("Recording ID must be a positive safe integer");
	}

	const operation = operationEndpoint.startsWith("/") ? operationEndpoint : `/${operationEndpoint}`;
	return `${recordingsEndpoint.replace(/\/+$/, "")}/${recordingId}${operation}`;
}

function getOptionalId(value: unknown): number | null {
	if (value == null) return null;
	const id = Number(value);
	if (!Number.isSafeInteger(id) || id <= 0) {
		throw new Error("Transcription API returned an invalid ID");
	}
	return id;
}

function parseReferenceId(value: unknown): number | null {
	if (!isObject(value) || value.referenceId == null) return null;
	return getOptionalId(value.referenceId);
}

function parseTranscriptResponse(value: unknown): TranscriptResult {
	if (typeof value === "string") {
		const text = value.trim();
		if (!text || /^error\b/i.test(text)) {
			throw new Error("Transcript is not ready");
		}
		return {text: value, id: null};
	}
	if (!isObject(value)) throw new Error("Transcript API returned an invalid response");
	if (value.error != null && value.error !== false && value.error !== "") {
		throw new Error(typeof value.error === "string" ? value.error : "Transcript is not ready");
	}
	if (typeof value.status === "string" && value.status.toLowerCase() === "error") {
		throw new Error("Transcript is not ready");
	}

	const text = value.text ?? value.transcript ?? value.content;
	if (typeof text !== "string" || !text.trim()) {
		throw new Error("Transcript API returned no text");
	}

	const id = getOptionalId(value.id ?? value.referenceId ?? value.transcriptionId);
	return {text, id};
}

function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : "Transcription request failed";
}

export default function useTranscriptionService() {
	const database = useDatabase();
	const requestInProgress = useRef(false);
	const [transcriptionStatus, setTranscriptionStatus] = useState<TranscriptionStatus>(
		TranscriptionStatus.NotProcessed
	);
	const [transcription, setTranscription] = useState<Transcription | null>(null);
	const [transcriptionError, setTranscriptionError] = useState<string | null>(null);
	const [pendingTranscription, setPendingTranscription] =
		useState<PendingTranscription | null>(null);

	useEffect(() => {
		if (!pendingTranscription) return;

		let active = true;
		let timeout: ReturnType<typeof setTimeout>;
		const schedulePoll = () => {
			timeout = setTimeout(() => void poll(), POLL_INTERVAL_MS);
		};

		const poll = async () => {
			let responseData: unknown;
			try {
				responseData = (
					await api.get<unknown>(
						getRecordingEndpoint(pendingTranscription.recordingId, transcriptEndpoint)
					)
				).data;
			} catch (error) {
				if (active) {
					setTranscriptionError(errorMessage(error));
					schedulePoll();
				}
				return;
			}

			let result: TranscriptResult;
			try {
				result = parseTranscriptResponse(responseData);
			} catch (error) {
				if (active) {
					setTranscriptionError(errorMessage(error));
					schedulePoll();
				}
				return;
			}

			if (!active) return;
			const remoteId = result.id ?? pendingTranscription.referenceId;
			try {
				const filePath = await saveTranscriptionFile(
					result.text,
					pendingTranscription.recordingId
				);
				await database.saveTranscriptionForRecording(
					pendingTranscription.recordingId,
					result.text,
					TranscriptionStatus.Ready,
					null,
					filePath
				);
				if (!active) return;

				setTranscription(
					new Transcription(
						remoteId ?? pendingTranscription.localId,
						pendingTranscription.name,
						filePath,
						TranscriptionStatus.Ready,
						pendingTranscription.recordingId
					)
				);
				setTranscriptionStatus(TranscriptionStatus.Ready);
				setTranscriptionError(null);
				setPendingTranscription(null);
				requestInProgress.current = false;
			} catch (error) {
				const message = errorMessage(error);
				let finalMessage = message;
				try {
					await database.saveTranscriptionForRecording(
						pendingTranscription.recordingId,
						null,
						TranscriptionStatus.Error,
						message
					);
				} catch (saveError) {
					finalMessage = `${message}; failed to update transcription status: ${errorMessage(saveError)}`;
				}
				if (!active) return;

				setTranscription(
					new Transcription(
						remoteId ?? pendingTranscription.localId,
						pendingTranscription.name,
						null,
						TranscriptionStatus.Error,
						pendingTranscription.recordingId
					)
				);
				setTranscriptionStatus(TranscriptionStatus.Error);
				setTranscriptionError(finalMessage);
				setPendingTranscription(null);
				requestInProgress.current = false;
			}
		};

		timeout = setTimeout(() => void poll(), POLL_INTERVAL_MS);
		return () => {
			active = false;
			clearTimeout(timeout);
		};
	}, [database, pendingTranscription]);

	const transcribeRecording = async (recording: Recording): Promise<Transcription> => {
		if (requestInProgress.current) {
			throw new Error("A transcription is already in progress");
		}
		if (recording.id == null) throw new Error("Recording ID is required");

		requestInProgress.current = true;
		let localId: number | null = null;
		try {
			const requestEndpoint = getRecordingEndpoint(recording.id, transcribeEndpoint);
			getRecordingEndpoint(recording.id, transcriptEndpoint);
			const details = await database.getRecordingUploadDetails(recording.id);
			if (details.uploadStatus !== RecordingStatus.Uploaded) {
				throw new Error("Recording must be uploaded before it can be transcribed");
			}

			localId = await database.saveTranscriptionForRecording(
				recording.id,
				null,
				TranscriptionStatus.Processing
			);
			setTranscriptionStatus(TranscriptionStatus.Processing);
			setTranscriptionError(null);
			setTranscription(
				new Transcription(
					localId,
					recording.recordingName,
					null,
					TranscriptionStatus.Processing,
					recording.id
				)
			);

			const response = await api.post<unknown>(requestEndpoint);
			const referenceId = parseReferenceId(response.data);
			const pending = {
				recordingId: recording.id,
				localId,
				referenceId,
				name: recording.recordingName,
			};
			if (referenceId != null) {
				setTranscription(
					new Transcription(
						referenceId,
						recording.recordingName,
						null,
						TranscriptionStatus.Processing,
						recording.id
					)
				);
			}
			setPendingTranscription(pending);
			return new Transcription(
				referenceId ?? localId,
				recording.recordingName,
				null,
				TranscriptionStatus.Processing,
				recording.id
			);
		} catch (error) {
			const message = errorMessage(error);
			if (localId != null) {
				setTranscriptionStatus(TranscriptionStatus.Error);
				setTranscriptionError(message);
				setTranscription(
					new Transcription(
						localId,
						recording.recordingName,
						null,
						TranscriptionStatus.Error,
						recording.id
					)
				);
				try {
					await database.saveTranscriptionForRecording(
						recording.id,
						null,
						TranscriptionStatus.Error,
						message
					);
				} catch (saveError) {
					requestInProgress.current = false;
					throw new Error(
						`${message}; failed to update transcription status: ${errorMessage(saveError)}`
					);
				}
			}
			requestInProgress.current = false;
			throw error;
		}
	};

	return {
		transcribeRecording,
		transcriptionStatus,
		transcription,
		transcriptionError,
		isTranscribing: transcriptionStatus === TranscriptionStatus.Processing,
	};
}
