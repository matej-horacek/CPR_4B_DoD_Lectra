import { RecordingStatus } from "@/enum/RecordingStatus";
import { Database } from "@/models/DB/Database";
import { saveRecording } from "@/utils/StoreFile";
import { AudioModule, AudioRecorder, setAudioModeAsync } from "expo-audio";

import { Alert } from "react-native";

export class RecordingService {
	private audioRecorder: AudioRecorder;
	private db: Database;
	private isRecording: boolean;
	private isPaused: boolean;

	private recordingStartTime: number | undefined;
	private recordingPauseTime: number | undefined;

	constructor(db: Database, audioRecorder: AudioRecorder) {
		this.db = db;
		this.audioRecorder = audioRecorder;
		this.isRecording = false;
		this.isPaused = false;
	}

	public async startRecording() {
		if (this.isRecording) {
			throw new Error("Unable to start a new recording: Current recording is still running!");
		}

		let status = await AudioModule.getRecordingPermissionsAsync();
		if (!status.granted) {
			status = await AudioModule.requestRecordingPermissionsAsync();
		}

		if (status.granted) {
			await setAudioModeAsync({
				playsInSilentMode: true,
				allowsRecording: true,
				allowsBackgroundRecording: true,
			});
			await this.audioRecorder.prepareToRecordAsync();
			await this.audioRecorder.record();

			this.recordingStartTime = Date.now();
		} else {
			Alert.alert("Permission to access microphone was denied");
		}
	}

	public async stopRecording() {
		if (this.recordingStartTime == null) {
			throw new Error("Recording wasn't started yet");
		}

		try {
			await this.audioRecorder.stop();
		} catch {
			throw new Error("Failed to stop the recording");
		}

		const length = Date.now() - this.recordingStartTime;

		if (!this.audioRecorder.uri) {
			throw Error("Failed to store recording: Temporary recording URI doesn't exist");
		}

		let path: string;
		try {
			path = await saveRecording(this.audioRecorder.uri);
		} catch (cause) {
			const detail = cause instanceof Error ? cause.message : String(cause);
			throw new Error(`Failed to save the recording file: ${detail}`, { cause });
		}

		try {
			const id = await this.db.createRecording(path, length, RecordingStatus.NotUploaded);
			await this.db.createLesson(null, "Lesson title", id);
		} catch (cause) {
			const detail = cause instanceof Error ? cause.message : String(cause);
			throw new Error(`Failed to save the recording in the database: ${detail}`, { cause });
		}
	}

	public async pauseRecording() {
		if (this.recordingStartTime == null) {
			throw new Error("Recording wasn't started yet");
		}

		if (this.recordingPauseTime != null) {
			throw new Error("Recording is already paused");
		}

		await this.audioRecorder.pause();
	}

	public async continueRecording() {
		if (this.recordingStartTime == null) {
			throw new Error("Recording wasn't started yet");
		}

		if (this.recordingPauseTime == null) {
			throw new Error("Recording is already rolling");
		}

		await this.audioRecorder.record();
	}

	public async toggleRecording(): Promise<boolean> {
		let paused = false;
		if (this.recordingPauseTime != null) {
			paused = true;
		}

		if (paused) {
			this.continueRecording();
		} else {
			this.pauseRecording();
		}

		this.isPaused = !paused;
		return this.isPaused;
	}
}
