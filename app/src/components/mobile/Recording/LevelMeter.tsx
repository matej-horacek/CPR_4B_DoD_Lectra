import { Text, View } from "react-native";
import { ACCENT, GOOD, mono, RECORD } from "./recorderTheme";

const meterGradient = {
  backgroundColor: ACCENT,
  backgroundImage: `linear-gradient(to right, ${ACCENT} 0%, ${ACCENT} 66%, ${GOOD} 72%, ${GOOD} 80%, ${RECORD} 86%, ${RECORD} 100%)`,
};

const MIN_DISPLAYED_DB = -99;

const formatDecibels = (decibels: number | null) =>
  decibels == null ? "-∞ dB" : (
    `${Math.max(MIN_DISPLAYED_DB, Math.round(decibels))} dB`
  );

interface LevelMeterProps {
  level: number;
  decibels: number | null;
}

export const LevelMeter = ({ level, decibels }: LevelMeterProps) => {
  const fillPercent = level * 100;

  const gradientWidthPercent = 100 / level;

  return (
    <View className="flex-row items-center gap-3">
      <Text className="text-[10px] text-[#8b8d98]" style={mono}>
        L/R
      </Text>

      <View className="h-1 flex-1 overflow-hidden rounded-full bg-[#1f2026]">
        {level > 0 && (
          <View
            className="h-full overflow-hidden rounded-full"
            style={{ width: `${fillPercent}%` }}
          >
            <View
              className="h-full"
              style={[meterGradient, { width: `${gradientWidthPercent}%` }]}
            />
          </View>
        )}
      </View>

      <Text className="w-11 text-right text-[10px] text-[#8b8d98]" style={mono}>
        {formatDecibels(decibels)}
      </Text>
    </View>
  );
};
