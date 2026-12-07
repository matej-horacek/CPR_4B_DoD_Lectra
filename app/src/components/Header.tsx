import { Pressable, Text, TextInput, View } from "react-native";

interface HeaderProps {
  title?: string;
  avatarInitial?: string;
  search?: string;
  onSearchChange?: (value: string) => void;
}

/** Shared brand header with an optional controlled recording search. */
const waveHeightClasses = [
  "h-[6px]",
  "h-3",
  "h-[17px]",
  "h-[10px]",
  "h-[5px]",
];

export function Header({
  title = "VoiceFlow",
  avatarInitial = "A",
  search = "",
  onSearchChange,
}: HeaderProps) {
  return (
    <View className="mb-3 w-full max-w-[440px] self-center bg-[#111215]">
      <View className="h-[66px] flex-row items-center justify-between border-b border-[#222329] px-3">
        <View className="flex-row shrink items-center gap-[11px]">
          <View
            className="h-[31px] w-[31px] flex-row items-center justify-center gap-[1.5px] rounded-[10px] border border-[#333052] bg-[#202031]"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            {waveHeightClasses.map((heightClass, index) => (
              <View
                key={index}
                className={`w-[1.5px] rounded-[1px] bg-[#b8b3ff] ${heightClass}`}
              />
            ))}
          </View>
          <Text
            accessibilityRole="header"
            className="shrink text-[15px] font-semibold text-[#f5f5f7]"
          >
            {title}
          </Text>
        </View>
        <View
          accessibilityLabel={`Profile ${avatarInitial}`}
          className="ml-3 h-[31px] w-[31px] items-center justify-center rounded-full border border-[#393a40] bg-[#25262c]"
        >
          <Text className="text-[13px] font-medium text-[#f2f2f5]">
            {avatarInitial}
          </Text>
        </View>
      </View>

      <View className="px-[11px] pt-4 pb-2">
        <View className="h-11 flex-row items-center gap-[11px] rounded-[9px] border border-[#292a32] bg-[#1a1b21] px-[13px]">
          <View
            className="relative h-4 w-[15px]"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            <View className="h-[11px] w-[11px] rounded-[6px] border-[1.7px] border-[#9393a6]" />
            <View className="absolute top-[11px] left-2 h-[1.7px] w-[7px] rotate-45 rounded-[1px] bg-[#9393a6]" />
          </View>
          <TextInput
            accessibilityLabel="Search recordings"
            placeholder="Search recordings, transcripts..."
            placeholderTextColor="#6f707e"
            value={search}
            onChangeText={onSearchChange}
            editable={!!onSearchChange}
            autoCorrect={false}
            className="min-h-11 flex-1 text-[13px] text-[#ededf0]"
          />
          {!!search && (
            <Pressable accessibilityRole="button" accessibilityLabel="Clear search"
              onPress={() => onSearchChange?.("")} className="h-11 w-8 items-center justify-center">
              <Text className="text-lg text-[#9393a6]">×</Text>
            </Pressable>
          )}
        </View>
      </View>
    </View>
  );
}
