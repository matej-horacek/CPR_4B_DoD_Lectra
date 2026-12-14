
export type AudioPeaks = {
	/** One value per bar, 0..1, already normalized to the loudest bar. */
	bars: number[];
	durationMs: number | null;
};

/** Microphone metering scale used for the live recording meter too. */
export const SILENT_DB = -60;
export const LOUDEST_DB = -5;

export const decibelsToLevel = (decibels: number) =>
	Math.min(1, Math.max(0, (decibels - SILENT_DB) / (LOUDEST_DB - SILENT_DB)));

/** Squeezes any number of level samples into `barCount` bars (peak per bucket). */
export function toBars(levels: ArrayLike<number>, barCount: number): number[] {
	if (levels.length === 0) return [];
	const bars = Array.from({length: barCount}, (_, bar) => {
		const start = Math.floor((bar * levels.length) / barCount);
		const end = Math.max(start + 1, Math.floor(((bar + 1) * levels.length) / barCount));
		let peak = 0;
		for (let index = start; index < end && index < levels.length; index++) {
			peak = Math.max(peak, levels[index]);
		}
		return peak;
	});
	const loudest = Math.max(...bars);
	return bars.map((bar) => (loudest > 0 ? Math.max(0.08, bar / loudest) : 0.08));
}

export const peaksPathFor = (recordingPath: string) =>
	recordingPath.replace(/\.[^./]+$/, "") + ".peaks.json";
