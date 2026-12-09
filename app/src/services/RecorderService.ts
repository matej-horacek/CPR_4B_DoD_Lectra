import { RecordingStatus } from "@/enum/RecordingStatus";
import { saveRecordingPeaks } from "@/utils/AudioPeaks";
import { createRecordingName, saveRecording } from "@/utils/StoreFile";
import {
    AudioModule,
    RecordingOptions,
    RecordingPresets,
    setAudioModeAsync,
    useAudioRecorder,
} from "expo-audio";

import { useEffect, useRef, useState } from "react";
import { Alert } from "react-native";
import { useDatabase } from "../../hooks/useDatabase";

const PEAK_SAMPLE_INTERVAL_MS = 100;

export function useRecorderService() {
	const recordingOptions: RecordingOptions = {
		...RecordingPresets.HIGH_QUALITY,
		isMeteringEnabled: true,
	};

	let [isRecording, setIsRecording] = useState(false);
	let [isPaused, setIsPaused] = useState(false);

	let [pauseTime, setPauseTime] = useState<number | undefined>(undefined);
	let [startTime, setStartTime] = useState<number | undefined>(undefined);

	const db = useDatabase();
	const audioRecorder = useAudioRecorder(recordingOptions);

	// Microphone levels (dB) of the current recording, saved with it for the waveform.
	const meterSamples = useRef<number[]>([]);
	useEffect(() => {
		if (!isRecording) return;
		const interval = setInterval(() => {
			const status = audioRecorder.getStatus();
			if (status.isRecording && status.metering != null) {
				meterSamples.current.push(status.metering);
			}
		}, PEAK_SAMPLE_INTERVAL_MS);
		return () => clearInterval(interval);
	}, [audioRecorder, isRecording]);

	const startRecording = async () => {
		if (isRecording) {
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
			await audioRecorder.prepareToRecordAsync();
			await audioRecorder.record();
			meterSamples.current = [];
			setStartTime(Date.now());
			setIsRecording(true);
		} else {
			Alert.alert("Permission to access microphone was denied");
		}
	};

	const stopRecording = async () => {
		if (startTime == null) {
			throw new Error("Recording wasn't started yet");
		}

		let length: number = 0;

		try {
			await audioRecorder.stop();
			length = Date.now() - startTime;
			setStartTime(undefined);
			setIsRecording(false);
		} catch {
			throw new Error("Failed to stop the recording");
		}

		if (!audioRecorder.uri) {
			throw Error("Failed to store recording: Temporary recording URI doesn't exist");
		}

		try {
			const path = await saveRecording(audioRecorder.uri);
			console.log(path);
			console.log(length);
			try {
				await saveRecordingPeaks(path, meterSamples.current);
			} catch (e) {
				// The waveform falls back to plain bars; the recording itself is fine.
				console.log("Failed to save recording levels", e);
			}

			try {
				const id = await db.createRecording(path, length, RecordingStatus.NotUploaded);
				await db.createLesson(null, createRecordingName(), id);
			} catch (e) {
				console.log(e);
				throw new Error("Failed to store the recording in the database");
			}
		} catch (e) {
			console.log(e);
			throw new Error("Failed to save the recording in the non-volatile storage");
		}
	};

	const pauseRecording = async () => {
		if (startTime == null) {
			throw new Error("Recording wasn't started yet");
		}

		if (pauseTime != null) {
			throw new Error("Recording is already paused");
		}

		await audioRecorder.pause();
		setPauseTime(Date.now());
	};

	const continueRecording = async () => {
		if (startTime == null) {
			throw new Error("Recording wasn't started yet");
		}

		if (pauseTime == null) {
			throw new Error("Recording is already rolling");
		}

		await audioRecorder.record();
		setStartTime(startTime - (Date.now() - pauseTime));
		setPauseTime(undefined);
	};

	const toggleRecording = async (): Promise<boolean> => {
		let paused = false;
		if (pauseTime != null) {
			paused = true;
		}

		if (paused) {
			await continueRecording();
		} else {
			await pauseRecording();
		}

		setIsPaused(!paused);
		return isPaused;
	};

	return {
		toggleRecording,
		continueRecording,
		pauseRecording,
		startRecording,
		stopRecording,
		isRecording,
		isPaused,
		status: audioRecorder.getStatus(),
	};
}
