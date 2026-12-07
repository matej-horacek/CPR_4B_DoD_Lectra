import { useRecordingSource } from "../../../hooks/useRecordingSource";
import Feather from "@expo/vector-icons/Feather";
import { useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";

const BAR_HEIGHTS = [
  12, 19, 14, 23, 16, 26, 19, 12, 17, 13, 16, 11, 18, 14, 22, 16, 12, 17, 14,
  21, 15, 11, 18, 14, 12, 17, 13, 20, 15, 12, 18, 14,
];
const timeLabel = (seconds: number) => {
  const value = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  return `${Math.floor(value / 60)
    .toString()
    .padStart(2, "0")}:${(value % 60).toString().padStart(2, "0")}`;
};

export function RecordingPlayback({
  path,
  durationMs,
}: {
  path: string;
  durationMs: number;
}) {
  const { source, error: sourceError } = useRecordingSource(path);
  const player = useAudioPlayer(source, { updateInterval: 250 });
  const status = useAudioPlayerStatus(player);
  const [width, setWidth] = useState(0);
  const [actionError, setActionError] = useState(false);
  const duration =
    Number.isFinite(status.duration) && status.duration > 0
      ? status.duration
      : durationMs / 1000;
  const progress =
    duration > 0 ? Math.min(1, status.currentTime / duration) : 0;
  const failed = !!sourceError || !!status.error || actionError;

  // Tabs can stay mounted after navigation. Stop playback when leaving this screen.
  useFocusEffect(
    useCallback(
      () => () => {
        player.pause();
      },
      [player],
    ),
  );

  async function togglePlayback() {
    setActionError(false);
    try {
      if (status.playing) player.pause();
      else {
        if (
          status.didJustFinish ||
          (duration > 0 && status.currentTime >= duration)
        )
          await player.seekTo(0);
        player.play();
      }
    } catch {
      setActionError(true);
    }
  }

  async function seekTo(seconds: number) {
    if (!status.isLoaded || duration <= 0) return;
    try {
      await player.seekTo(Math.max(0, Math.min(duration, seconds)));
    } catch {
      setActionError(true);
    }
  }

  return (
    <View className="my-4">
      <View className="flex-row items-center gap-3 rounded-xl border border-[#303044] bg-[#1c1c29] px-3 py-2">
        <Pressable
          onPress={togglePlayback}
          disabled={!status.isLoaded || !!sourceError || !!status.error}
          accessibilityRole="button"
          accessibilityLabel={
            status.playing ? "Pause recording" : "Play recording"
          }
          accessibilityState={{
            disabled: !status.isLoaded || !!sourceError || !!status.error,
          }}
          className="h-11 w-11 items-center justify-center rounded-xl bg-[#6252ee] active:opacity-70"
        >
          {!status.isLoaded && !failed ? (
            <ActivityIndicator size="small" color="#ffffff" />
          ) : (
            <Feather
              name={status.playing ? "pause" : "play"}
              size={19}
              color="#ffffff"
            />
          )}
        </Pressable>
        <Pressable
          className="h-11 flex-1 flex-row items-center gap-[2px]"
          onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
          onPress={(event) => {
            if (width > 0)
              void seekTo((event.nativeEvent.locationX / width) * duration);
          }}
          accessibilityRole="adjustable"
          accessibilityLabel="Recording playback position"
          accessibilityValue={{
            min: 0,
            max: Math.max(0, Math.round(duration)),
            now: Math.max(0, Math.round(status.currentTime)),
            text: `${timeLabel(status.currentTime)} of ${timeLabel(duration)}`,
          }}
          accessibilityActions={[
            { name: "increment", label: "Forward ten seconds" },
            { name: "decrement", label: "Back ten seconds" },
          ]}
          onAccessibilityAction={(event) => {
            void seekTo(
              status.currentTime +
                (event.nativeEvent.actionName === "increment" ? 10 : -10),
            );
          }}
        >
          {BAR_HEIGHTS.map((height, index) => (
            <View
              key={index}
              pointerEvents="none"
              style={{
                height,
                flex: 1,
                borderRadius: 2,
                backgroundColor:
                  index / BAR_HEIGHTS.length < progress ? "#8d83ff" : "#50505d",
              }}
            />
          ))}
        </Pressable>
        <Text className="text-[11px] tabular-nums text-[#a2a2b3]">
          {timeLabel(status.currentTime)}
        </Text>
      </View>
      {failed && (
        <Text
          accessibilityRole="alert"
          className="mt-2 text-xs leading-5 text-[#f59b9b]"
        >
          {sourceError || "This audio file could not be played."}
        </Text>
      )}
    </View>
  );
}
