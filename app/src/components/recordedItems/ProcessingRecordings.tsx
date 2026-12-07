import { LessonDetail } from "@/models/DB/Database";
import { ActivityIndicator, Pressable, Text, View } from "react-native";

export function ProcessingRecordings({ lessons, onOpen }: { lessons: LessonDetail[]; onOpen: (lesson: LessonDetail) => void }) {
  if (!lessons.length) return null;
  return (
    <View className="mx-4 mb-6 mt-5">
      <View className="mb-3 flex-row justify-between">
        <Text accessibilityRole="header" className="text-xs tracking-[1.5px] text-[#9393a6]">IN PROGRESS</Text>
        <Text className="text-xs text-[#9393a6]">{lessons.length} active {lessons.length === 1 ? "task" : "tasks"}</Text>
      </View>
      {lessons.map((lesson) => (
        <Pressable key={lesson.id} onPress={() => onOpen(lesson)} accessibilityRole="button"
          className="mb-2 flex-row items-center gap-3 rounded-[10px] border border-[#292a30] bg-[#1a1b20] p-4">
          <ActivityIndicator color="#bcb7ff" />
          <View className="flex-1">
            <Text numberOfLines={1} className="text-[13px] font-medium text-[#f5f5f7]">{lesson.title}</Text>
            <Text className="mt-1 text-xs text-[#9393a6]">Transcribing…</Text>
          </View>
        </Pressable>
      ))}
    </View>
  );
}
