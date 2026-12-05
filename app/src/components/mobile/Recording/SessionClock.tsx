import { Text, View } from "react-native";
import { mono, pad } from "./recorderTheme";

const formatElapsed = (elapsedMs: number) => {
  const totalSeconds = Math.floor(elapsedMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const hundredths = Math.floor((elapsedMs % 1000) / 10);

  return {
    time: `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`,
    hundredths: pad(hundredths),
  };
};

interface SessionClockProps {
  elapsedMs: number;
}

export const SessionClock = ({ elapsedMs }: SessionClockProps) => {
  const { time, hundredths } = formatElapsed(elapsedMs);

  return (
    <View
      className="items-center"
      accessibilityRole="timer"
      accessibilityLabel={`Session duration ${time}`}
    >
      <View className="flex-row items-baseline">
        <Text
          className="text-[40px] font-medium tracking-wide text-[#f4f4f6]"
          style={mono}
        >
          {time}
        </Text>
        <Text className="ml-1.5 text-sm text-[#8b8d98]" style={mono}>
          .{hundredths}
        </Text>
      </View>
      <Text className="mt-0.5 text-[11px] text-[#8b8d98]">
        Session Duration
      </Text>
    </View>
  );
};
