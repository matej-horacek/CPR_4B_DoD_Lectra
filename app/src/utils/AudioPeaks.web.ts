// Web: decode the recording with the Web Audio API and measure its loudness directly.
import { type AudioPeaks, toBars } from "./AudioPeaksShared";
import { resolveRecordingUri } from "./RecordingSource";

export type { AudioPeaks } from "./AudioPeaksShared";

/** Loads the waveform with one bar per `barMs` milliseconds of audio. */
export async function loadAudioPeaks(
	recordingPath: string,
	barMs: number
): Promise<AudioPeaks | null> {
	const uri = await resolveRecordingUri(recordingPath);
	if (!uri) return null;
	const response = await fetch(uri);
	if (!response.ok) return null;

	const context = new AudioContext();
	try {
		const audio = await context.decodeAudioData(await response.arrayBuffer());
		const channels = Array.from({length: audio.numberOfChannels}, (_, index) =>
			audio.getChannelData(index)
		);

		// Loudness (RMS) of short windows, then squeezed into bars.
		const windowSize = Math.max(1, Math.floor(audio.sampleRate / 50));
		const levels: number[] = [];
		for (let start = 0; start < audio.length; start += windowSize) {
			let sum = 0;
			const end = Math.min(audio.length, start + windowSize);
			for (const channel of channels) {
				for (let index = start; index < end; index++) sum += channel[index] * channel[index];
			}
			levels.push(Math.sqrt(sum / ((end - start) * channels.length)));
		}

		const durationMs = audio.duration * 1000;
		const barCount = Math.max(1, Math.ceil(durationMs / barMs));
		return {bars: toBars(levels, barCount), durationMs};
	} finally {
		void context.close();
	}
}

/** The browser decodes the audio itself (above), so no levels need to be saved. */
export async function saveRecordingPeaks(_recordingPath: string, _decibels: number[]) {}
