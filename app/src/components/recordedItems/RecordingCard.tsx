import { LessonDetail } from "@/models/DB/Database";
import TranscriptionStatus from "@/enum/TranscriptionStatus";
import Feather from "@expo/vector-icons/Feather";
import { Pressable, Text, View } from "react-native";

export function recordingStatus(lesson: LessonDetail) {
  if (
    lesson.status === "error" ||
    lesson.transcription?.status === TranscriptionStatus.Error
  )
    return "Error";
  if (
    lesson.status === "processing" ||
    lesson.transcription?.status === TranscriptionStatus.Processing
  )
    return "Processing";
  if (lesson.transcription?.status === TranscriptionStatus.Ready)
    return "Ready";
  return "Recorded";
}

export function formatRecordingDuration(ms: number) {
  const seconds = Math.floor(Math.max(0, ms) / 1000);
  return seconds >= 3600
    ? `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`
    : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}

type Props = {
  lesson: LessonDetail;
  folder?: string;
  onOpen: () => void;
  onShare: () => void;
  onDelete: () => void;
};

export function RecordingCard({
  lesson,
  folder,
  onOpen,
  onShare,
  onDelete,
}: Props) {
  const status = recordingStatus(lesson);
  const color =
    status === "Ready" ? "#28d7b0" : status === "Error" ? "#f59b9b" : "#bcb7ff";
  return (
    <View className="mx-4 mb-3 rounded-[10px] border border-[#292a30] bg-[#1a1b20] p-[15px]">
      <Pressable
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={`Open ${lesson.title}`}
      >
        <View className="mb-2 flex-row flex-wrap items-center gap-2">
          <View
            style={{ borderColor: `${color}30`, backgroundColor: `${color}10` }}
            className="rounded-md border px-2 py-1"
          >
            <Text style={{ color }} className="text-[11px]">
              {status}
            </Text>
          </View>
          <Text
            numberOfLines={1}
            className="max-w-[45%] text-[12px] text-[#9393a6]"
          >
            {folder ?? "Uncategorized"}
          </Text>
          <Text className="text-[12px] text-[#9393a6]">
            · {formatRecordingDuration(lesson.recording.durationMs)}
          </Text>
        </View>
        <Text className="text-[15px] font-semibold text-[#f5f5f7]">
          {lesson.title}
        </Text>
        <Text className="mt-1 text-[12px] text-[#858592]">
          {lesson.recording.createdAt.toLocaleDateString(undefined, {
            month: "short",
            day: "numeric",
            year: "numeric",
          })}
        </Text>
        <View
          style={{ borderLeftColor: color }}
          className="my-3 border-l-2 pl-3"
        >
          <Text
            numberOfLines={2}
            className="text-[13px] leading-[22px] text-[#a2a2b3]"
          >
            {lesson.transcription?.text ||
              lesson.errorMessage ||
              lesson.transcription?.errorMessage ||
              (status === "Processing"
                ? "Your transcript is being prepared…"
                : "No transcript available yet.")}
          </Text>
        </View>
      </Pressable>
      <View className="flex-row items-center justify-between border-t border-[#292a30] pt-1">
        <Pressable
          onPress={onOpen}
          accessibilityRole="button"
          className="min-h-11 flex-row items-center gap-2"
        >
          <Feather name="file-text" size={14} color="#ededf0" />
          <Text className="text-[12px] font-medium text-[#ededf0]">
            {lesson.transcription?.text ? "View Transcript" : "View Recording"}
          </Text>
        </Pressable>
        <View className="flex-row">
          <Pressable
            onPress={onShare}
            disabled={!lesson.transcription?.text}
            accessibilityRole="button"
            accessibilityLabel={`Share transcript for ${lesson.title}`}
            accessibilityState={{ disabled: !lesson.transcription?.text }}
            className="min-h-11 min-w-11 items-center justify-center"
            style={{ opacity: lesson.transcription?.text ? 1 : 0.3 }}
          >
            <Feather name="share-2" size={16} color="#a2a2b3" />
          </Pressable>
          <Pressable
            onPress={onDelete}
            accessibilityRole="button"
            accessibilityLabel={`Delete ${lesson.title}`}
            className="min-h-11 min-w-11 items-center justify-center"
          >
            <Feather name="trash-2" size={15} color="#a2a2b3" />
          </Pressable>
        </View>
      </View>
    </View>
  );
}
