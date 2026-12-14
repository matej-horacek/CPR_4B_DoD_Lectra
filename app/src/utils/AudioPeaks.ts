
import { File, Paths } from "expo-file-system";
import { type AudioPeaks, decibelsToLevel, peaksPathFor, toBars } from "./AudioPeaksShared";

export type { AudioPeaks } from "./AudioPeaksShared";

const METER_INTERVAL_MS = 100;

/** Loads the waveform with one bar per `barMs` milliseconds of audio. */
export async function loadAudioPeaks(
	recordingPath: string,
	barMs: number
): Promise<AudioPeaks | null> {
	const file = new File(Paths.document, peaksPathFor(recordingPath));
	if (!file.exists) return null;

	const saved: unknown = JSON.parse(await file.text());
	if (!Array.isArray(saved) || !saved.every((value) => typeof value === "number")) return null;
	const barCount = Math.max(1, Math.round((saved.length * METER_INTERVAL_MS) / barMs));
	const bars = toBars(saved.map(decibelsToLevel), barCount);
	return bars.length ? {bars, durationMs: null} : null;
}

/** Saves the microphone levels (dB) of a recording so its waveform can be drawn later. */
export async function saveRecordingPeaks(recordingPath: string, decibels: number[]) {
	if (decibels.length === 0) return;

	const file = new File(Paths.document, peaksPathFor(recordingPath));
	if (file.exists) file.delete();
	file.create();
	await file.write(JSON.stringify(decibels.map((value) => Math.round(value * 10) / 10)));
}
