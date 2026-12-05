import { Text, View } from "react-native";
import { mono, pad } from "./recorderTheme";

export const BAR_COUNT = 36;

const IDLE_DOT_COUNT = 34;

const AXIS_SECONDS = 4;

const MIN_BAR_HEIGHT = 6;
const MAX_BAR_HEIGHT = 52;

const QUIET_LEVEL = 0.22;

const PEAK_LEVEL = 0.6;

const peakGlow = { boxShadow: "0 0 8px rgba(124, 126, 255, 0.85)" };

const formatAxisTime = (seconds: number) =>
  `${pad(Math.floor(seconds / 60))}:${pad(seconds % 60)}`;

const findLoudestIndex = (levels: number[]) =>
  levels.reduce(
    (loudestIndex, level, index) =>
      level > levels[loudestIndex] ? index : loudestIndex,
    0,
  );

interface WaveformBarProps {
  level: number;
  isPeak: boolean;
}

const WaveformBar = ({ level, isPeak }: WaveformBarProps) => {
  const height = MIN_BAR_HEIGHT + level * (MAX_BAR_HEIGHT - MIN_BAR_HEIGHT);

  if (isPeak) {
    return (
      <View
        className="w-[3px] rounded-full bg-[#a5a7ff]"
        style={[{ height }, peakGlow]}
      />
    );
  }

  if (level < QUIET_LEVEL) {
    return (
      <View className="w-[3px] rounded-full bg-[#3e4049]" style={{ height }} />
    );
  }

  const opacity = 0.55 + level * 0.45;
  return (
    <View
      className="w-[3px] rounded-full bg-[#5d5ff2]"
      style={{ height, opacity }}
    />
  );
};

const LiveBars = ({ levels }: { levels: number[] }) => {
  const loudestIndex = findLoudestIndex(levels);

  return (
    <View className="h-16 flex-row items-center justify-between">
      {levels.map((level, index) => (
        <WaveformBar
          key={index}
          level={level}
          isPeak={index === loudestIndex && level > PEAK_LEVEL}
        />
      ))}
    </View>
  );
};

const IdleDots = () => (
  <View className="h-16 justify-center">
    <Text className="absolute inset-x-0 top-1 text-center text-xs text-[#3e4049]">
      waiting for the start of a recording...
    </Text>
    <View className="mt-4 flex-row items-center justify-between">
      {Array.from({ length: IDLE_DOT_COUNT }, (_, index) => (
        <View key={index} className="size-[2.5px] rounded-full bg-[#3e4049]" />
      ))}
    </View>
  </View>
);

const TimeAxis = ({ elapsedMs }: { elapsedMs: number }) => {
  const elapsedSeconds = Math.floor(elapsedMs / 1000);
  const firstSecond = Math.max(0, elapsedSeconds - AXIS_SECONDS);
  const labelSeconds = Array.from(
    { length: AXIS_SECONDS + 1 },
    (_, index) => firstSecond + index,
  );

  return (
    <View className="mt-6 flex-row justify-between border-b border-[#1e1f25] pb-2.5">
      {labelSeconds.map((seconds) => (
        <Text key={seconds} className="text-[11px] text-[#8b8d98]" style={mono}>
          {formatAxisTime(seconds)}
        </Text>
      ))}
    </View>
  );
};

interface WaveformProps {
  isRecording: boolean;
  levels: number[];
  elapsedMs: number;
}

export const Waveform = ({ isRecording, levels, elapsedMs }: WaveformProps) => (
  <View>
    {isRecording ?
      <LiveBars levels={levels} />
    : <IdleDots />}
    <TimeAxis elapsedMs={elapsedMs} />
  </View>
);
