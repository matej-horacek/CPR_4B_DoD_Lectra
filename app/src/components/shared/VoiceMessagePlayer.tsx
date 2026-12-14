
import { type AudioPeaks, loadAudioPeaks } from "@/utils/AudioPeaks";
import { formatClock } from "@/utils/GeneratedContent";
import { resolveRecordingUri } from "@/utils/RecordingSource";
import { Ionicons } from "@expo/vector-icons";
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { useEffect, useState } from "react";
import {
	type GestureResponderEvent,
	Platform,
	Pressable,
	type StyleProp,
	Text,
	View,
	type ViewStyle,
} from "react-native";
import { SeekSlider } from "./SeekSlider";

/** Each bar is this much audio... */
const BAR_MS = 100;
const BAR_WIDTH = 3;
const BAR_GAP = 2;
const PX_PER_SECOND = ((BAR_WIDTH + BAR_GAP) * 1000) / BAR_MS;
const WAVEFORM_HEIGHT = 34;
/** Bars this many seconds ahead of the playhead count as "about to be heard". */
const LOOKAHEAD_SECONDS = 0.6;
/** How much the bars at the very edge fade (0 = not at all, 1 = invisible). */
const EDGE_FADE = 0.75;
const FLAT_LEVEL = 0.3;
const SPEEDS = [1, 1.5, 2] as const;
/** Within this many seconds of the end counts as finished. */
const END_SLACK = 0.25;

const ACCENT = "#c5c4ff";
const PLAYED = "#8b89c9";
const NOW = "#ffffff";
const UPCOMING = "#4a4c57";

const finitePositive = (value: number | null | undefined) =>
	value != null && Number.isFinite(value) && value > 0 ? value : null;

const WAVEFORM_WEB_STYLE = Platform.select<StyleProp<ViewStyle>>({
	web: {cursor: "pointer", userSelect: "none", outlineWidth: 0, caretColor: "transparent"} as ViewStyle,
});

type Loaded = {path: string; uri: string | null; peaks: AudioPeaks | null};

interface VoiceMessagePlayerProps {
	recordingPath: string | null;
	durationMs: number;
}

export function VoiceMessagePlayer({recordingPath, durationMs}: VoiceMessagePlayerProps) {
	const [loaded, setLoaded] = useState<Loaded | null>(null);
	const current = loaded?.path === recordingPath ? loaded : null;
	const player = useAudioPlayer(current?.uri ? {uri: current.uri} : null, {updateInterval: 50});
	const status = useAudioPlayerStatus(player);
	const [waveformWidth, setWaveformWidth] = useState(0);
	const [speedIndex, setSpeedIndex] = useState(0);

	const [playing, setPlaying] = useState(false);
	const [position, setPosition] = useState(0);
	/** Where the slider is being dragged to, in seconds. */
	const [scrub, setScrub] = useState<number | null>(null);

	useEffect(() => {
		if (!recordingPath) return;
		let active = true;
		(async () => {
			const uri = await resolveRecordingUri(recordingPath).catch(() => null);
			const peaks = uri ? await loadAudioPeaks(recordingPath, BAR_MS).catch(() => null) : null;
			if (active) setLoaded({path: recordingPath, uri, peaks});
		})();
		return () => {
			active = false;
		};
	}, [recordingPath]);

	const available = !!current?.uri;
	const missing = !recordingPath || (current != null && !current.uri);
	const duration =
		finitePositive(status.duration) ??
		finitePositive(current?.peaks?.durationMs != null ? current.peaks.durationMs / 1000 : null) ??
		durationMs / 1000;
	const bars =
		current?.peaks?.bars ??
		Array.from({length: Math.ceil((duration * 1000) / BAR_MS)}, () => FLAT_LEVEL);
	const shownPosition = Math.min(duration, scrub ?? position);
	const started = playing || shownPosition > 0;

	// While playing, read the playhead every frame (so the belt slides smoothly) and
	// notice when it stops or reaches the end.
	useEffect(() => {
		if (!playing) return;
		const startedAt = Date.now();
		let frame = 0;
		const tick = () => {
			const time = finitePositive(player.currentTime) ?? 0;
			const atEnd = duration > 0 && time >= duration - END_SLACK;
			// Give the player a moment to actually start before trusting "paused".
			const stopped = Date.now() - startedAt > 300 && player.paused;
			if (atEnd && (stopped || time >= duration)) {
				player.pause();
				void player.seekTo(0);
				setPlaying(false);
				setPosition(0);
				return;
			}
			setPosition(time);
			if (stopped) {
				setPlaying(false);
				return;
			}
			frame = requestAnimationFrame(tick);
		};
		frame = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(frame);
	}, [player, playing, duration]);

	const seekTo = (seconds: number) => {
		if (!available || duration <= 0) return;
		const target = Math.min(duration, Math.max(0, seconds));
		if (!Number.isFinite(target)) return;
		void player.seekTo(target);
		setPosition(target);
	};

	const togglePlayback = async () => {
		if (!available) return;
		if (playing) {
			player.pause();
			setPlaying(false);
			setPosition(finitePositive(player.currentTime) ?? position);
			return;
		}
		await setAudioModeAsync({playsInSilentMode: true, allowsRecording: false});
		if (duration > 0 && position >= duration - END_SLACK) {
			await player.seekTo(0);
			setPosition(0);
		}
		player.play();
		setPlaying(true);
	};

	// The belt only scrolls once the playhead reaches the middle, and stops when the last
	// bar reaches the right edge, so the start and the end of the recording fill the view.
	const center = waveformWidth / 2;
	const barStep = BAR_WIDTH + BAR_GAP;
	const beltWidth = bars.length * barStep - BAR_GAP;
	const maxOffset = Math.max(0, beltWidth - waveformWidth);
	const offset = Math.min(maxOffset, Math.max(0, shownPosition * PX_PER_SECOND - center));
	const playheadX = shownPosition * PX_PER_SECOND - offset;

	// Tapping a bar jumps to it.
	const seekOnWaveform = (event: GestureResponderEvent) => {
		if (waveformWidth <= 0) return;
		seekTo((event.nativeEvent.locationX + offset) / PX_PER_SECOND);
	};

	const cycleSpeed = () => {
		const nextIndex = (speedIndex + 1) % SPEEDS.length;
		setSpeedIndex(nextIndex);
		player.setPlaybackRate(SPEEDS[nextIndex]);
	};

	// An edge only fades when there are more bars hidden past it.
	const leftFade = Math.min(1, offset / Math.max(1, center));
	const rightFade = Math.min(1, (maxOffset - offset) / Math.max(1, center));

	// Only the bars that fit in the window are drawn.
	const firstBar = Math.max(0, Math.floor(offset / barStep) - 1);
	const lastBar = Math.min(bars.length - 1, Math.ceil((offset + waveformWidth) / barStep) + 1);
	const visibleBars = [];
	for (let index = firstBar; index <= lastBar && waveformWidth > 0; index++) {
		const left = index * barStep - offset;
		if (left + BAR_WIDTH < 0 || left > waveformWidth) continue;
		const start = (index * BAR_MS) / 1000;
		const end = start + BAR_MS / 1000;
		const color =
			end <= shownPosition ? PLAYED
			: started && start < shownPosition + LOOKAHEAD_SECONDS ? NOW
			: UPCOMING;
		const fromCenter = (left + BAR_WIDTH / 2 - center) / Math.max(1, center);
		const distance = Math.min(1, Math.abs(fromCenter)) * (fromCenter < 0 ? leftFade : rightFade);
		const height = Math.max(3, Math.round(Math.max(0.1, bars[index]) * WAVEFORM_HEIGHT));
		visibleBars.push(
			<View
				key={index}
				pointerEvents="none"
				className="absolute rounded-full"
				style={{
					left,
					top: (WAVEFORM_HEIGHT - height) / 2,
					width: BAR_WIDTH,
					height,
					backgroundColor: color,
					opacity: 1 - EDGE_FADE * distance * distance,
				}}
			/>
		);
	}

	const playbackError = status.error ? `Couldn't play this recording (${status.error})` : null;

	return (
		<View
			className={`flex-row items-center gap-[12px] rounded-[10px] border border-[#26262d] bg-[#1a1b20] py-[10px] pr-[12px] pl-[10px] ${missing ? "opacity-60" : ""}`}
		>
			<Pressable
				accessibilityRole="button"
				accessibilityLabel={playing ? "Pause recording" : "Play recording"}
				accessibilityState={{disabled: !available}}
				disabled={!available}
				onPress={togglePlayback}
				className="h-[40px] w-[40px] items-center justify-center rounded-full bg-[#c5c4ff] active:opacity-65"
			>
				<Ionicons
					name={playing ? "pause" : "play"}
					size={18}
					color="#1a1b20"
					style={playing ? undefined : {marginLeft: 2}}
				/>
			</Pressable>

			<View className="flex-1 gap-[2px]">
				<Pressable
					accessibilityLabel="Waveform, tap to jump"
					disabled={!available}
					onPress={seekOnWaveform}
					onLayout={(event) => setWaveformWidth(event.nativeEvent.layout.width)}
					className="select-none overflow-hidden"
					style={[{height: WAVEFORM_HEIGHT}, WAVEFORM_WEB_STYLE]}
				>
					{visibleBars}
					<View
						pointerEvents="none"
						className="absolute top-0 bottom-0 w-[2px] rounded-full"
						style={{left: Math.max(0, playheadX - 1), backgroundColor: ACCENT, opacity: started ? 0.9 : 0.45}}
					/>
				</Pressable>

				{missing || playbackError ?
					<Text className="text-[12px] text-[#9595a6]">
						{missing ? "Recording isn't available on this device" : playbackError}
					</Text>
				:	<>
						<SeekSlider
							value={duration > 0 ? shownPosition / duration : 0}
							disabled={!available || duration <= 0}
							valueText={`${formatClock(shownPosition * 1000)} of ${formatClock(duration * 1000)}`}
							onScrub={(ratio) => setScrub(ratio == null ? null : ratio * duration)}
							onSeek={(ratio) => seekTo(ratio * duration)}
						/>
						<View className="flex-row justify-between">
							<Text className="text-[11px] text-[#9595a6]">{formatClock(shownPosition * 1000)}</Text>
							<Text className="text-[11px] text-[#85858c]">{formatClock(duration * 1000)}</Text>
						</View>
					</>
				}
			</View>

			<Pressable
				accessibilityRole="button"
				accessibilityLabel={`Playback speed ${SPEEDS[speedIndex]}x`}
				disabled={!available}
				onPress={cycleSpeed}
				className="min-h-[28px] min-w-[40px] items-center justify-center rounded-[8px] bg-[#27282d] px-[8px] active:opacity-65"
			>
				<Text className="text-[12px] font-semibold text-[#c5c4ff]">{SPEEDS[speedIndex]}x</Text>
			</Pressable>
		</View>
	);
}
