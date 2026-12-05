import { Pressable, View } from "react-native";

const ringClass =
  "size-[52px] items-center justify-center rounded-full border border-[#f0435c73] bg-[#f0435c33] active:opacity-70";

interface RecordControlsProps {
  isRecording: boolean;
  disabled: boolean;
  onStart: () => void;
  onStop: () => void;
}

export const RecordControls = ({
  isRecording,
  disabled,
  onStart,
  onStop,
}: RecordControlsProps) => {
  if (!isRecording) {
    return (
      <View className="items-center">
        <Pressable
          onPress={onStart}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel="Start recording"
          className={ringClass}
        >
          <View className="size-[26px] rounded-full bg-[#f0435c]" />
        </Pressable>
      </View>
    );
  }

  return (
    <View className="items-center">
      <View className="h-[46px] flex-row items-center rounded-full bg-[#1f2026]">
        <Pressable
          onPress={onStop}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel="Stop recording"
          className={ringClass}
        >
          <View className="size-[22px] rounded-[5px] bg-[#f0435c]" />
        </Pressable>

        {/* Pausing is not implemented yet, so this button is always disabled. */}
        <Pressable
          disabled
          accessibilityRole="button"
          accessibilityLabel="Pause recording"
          className="mr-0.5 h-full w-12 items-center justify-center opacity-40"
        >
          <View className="flex-row gap-[5px]">
            <View className="h-4 w-[5px] rounded-[1.5px] bg-[#f0435c]" />
            <View className="h-4 w-[5px] rounded-[1.5px] bg-[#f0435c]" />
          </View>
        </Pressable>
      </View>
    </View>
  );
};
