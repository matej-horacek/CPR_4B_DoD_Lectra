import TranscriptionStatus from "@/enum/RecordingStatus";
import { Text, View } from "react-native";

interface TranscriptionStatusTagProps {
  status: TranscriptionStatus;
}

export const TranscriptionStatusTag = ({
  status,
}: TranscriptionStatusTagProps) => {
  const value = String(status);
  const colorClass =
    status == TranscriptionStatus.Ready ? "bg-emerald-700"
    : status == TranscriptionStatus.Error ? "bg-red-800"
    : status == TranscriptionStatus.Processing ? "bg-amber-700"
    : status == TranscriptionStatus.Unknown ? "bg-gray-700"
    : "bg-violet-700";

  return (
    <View className={`rounded-full px-2.5 py-1 ${colorClass}`}>
      <Text className="text-xs font-semibold text-white">{value}</Text>
    </View>
  );
};
