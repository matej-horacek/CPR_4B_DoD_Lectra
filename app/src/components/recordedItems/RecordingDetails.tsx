import { LessonDetail } from "@/models/DB/Database";
import Feather from "@expo/vector-icons/Feather";
import { Pressable, Text, View } from "react-native";
import { formatRecordingDuration, recordingStatus } from "./RecordingCard";
import { RecordingPlayback } from "./RecordingPlayback";

type Props = {
  lesson: LessonDetail;
  folder?: string;
  search: string;
  onExport: () => void;
  onShare: () => void;
  onDelete: () => void;
};

export function RecordingDetails({
  lesson,
  folder,
  search,
  onExport,
  onShare,
  onDelete,
}: Props) {
  const status = recordingStatus(lesson);
  const color =
    status === "Ready" ? "#28d7b0" : status === "Error" ? "#f59b9b" : "#bcb7ff";
  const paragraphs =
    lesson.transcription?.text?.split(/\n+/).filter((line) => line.trim()) ??
    [];
  const query = search.trim().toLowerCase();
  const matchingParagraphs = query
    ? paragraphs.filter((line) => line.toLowerCase().includes(query))
    : paragraphs;
  const hasTranscript = !!lesson.transcription?.text;

  return (
    <View className="mx-4 rounded-[10px] border border-[#292a30] bg-[#1a1b20] p-[15px]">
      <View className="mb-2 flex-row flex-wrap items-center gap-2">
        <View
          className="rounded-md border px-2 py-1"
          style={{ borderColor: `${color}30`, backgroundColor: `${color}10` }}
        >
          <Text style={{ color }} className="text-[11px]">
            {status}
          </Text>
        </View>
        <Text className="text-xs text-[#9393a6]">
          {folder ?? "Uncategorized"}
        </Text>
        <Text className="text-xs text-[#9393a6]">
          · {formatRecordingDuration(lesson.recording.durationMs)}
        </Text>
      </View>
      <Text
        accessibilityRole="header"
        className="text-[15px] font-semibold text-[#f5f5f7]"
      >
        {lesson.title}
      </Text>
      <Text className="mt-1 text-xs text-[#858592]">
        {lesson.recording.createdAt.toLocaleDateString(undefined, {
          month: "short",
          day: "numeric",
          year: "numeric",
        })}
      </Text>
      {lesson.recording.filePath ? (
        <RecordingPlayback
          key={lesson.recording.id}
          path={lesson.recording.filePath}
          durationMs={lesson.recording.durationMs}
        />
      ) : (
        <Text className="my-4 text-sm text-[#9393a6]">
          No audio file is available for this recording.
        </Text>
      )}
      <View className="mb-4 gap-4">
        {matchingParagraphs.map((paragraph, index) => {
          const speaker = /^([^:\n]{1,40}:)\s+/.exec(paragraph);
          return (
            <View key={index} className="border-l-2 border-[#6252ee] pl-3">
              <Text
                selectable
                className="text-[13px] leading-[22px] text-[#a2a2b3]"
              >
                {speaker ? (
                  <>
                    <Text className="font-medium text-[#ededf0]">
                      {speaker[1]}{" "}
                    </Text>
                    {paragraph.slice(speaker[0].length)}
                  </>
                ) : (
                  paragraph
                )}
              </Text>
            </View>
          );
        })}
        {!matchingParagraphs.length && (
          <Text className="text-[13px] leading-[22px] text-[#a2a2b3]">
            {hasTranscript
              ? "No transcript passages match your search."
              : lesson.errorMessage ||
                lesson.transcription?.errorMessage ||
                (status === "Processing"
                  ? "Your transcript is being prepared…"
                  : "No transcript available yet. You can listen to the recording above.")}
          </Text>
        )}
      </View>
      {!!lesson.summary?.text && !query && (
        <View className="mb-5 border-t border-[#292a30] pt-4">
          <Text
            accessibilityRole="header"
            className="mb-2 text-sm font-semibold text-[#ededf0]"
          >
            Summary
          </Text>
          <Text
            selectable
            className="text-[13px] leading-[22px] text-[#a2a2b3]"
          >
            {lesson.summary.text}
          </Text>
        </View>
      )}
      <View className="flex-row items-center justify-between border-t border-[#292a30] pt-2">
        <Pressable
          onPress={onExport}
          disabled={!hasTranscript}
          accessibilityRole="button"
          accessibilityLabel="Export transcript"
          accessibilityState={{ disabled: !hasTranscript }}
          style={{ opacity: hasTranscript ? 1 : 0.35 }}
          className="min-h-11 flex-row items-center gap-2 rounded-md bg-[#27282e] px-3 active:opacity-70"
        >
          <Feather name="download" size={14} color="#ededf0" />
          <Text className="text-xs text-[#ededf0]">Export</Text>
        </Pressable>
        <View className="flex-row">
          <Pressable
            onPress={onShare}
            disabled={!hasTranscript}
            accessibilityRole="button"
            accessibilityLabel="Share transcript"
            accessibilityState={{ disabled: !hasTranscript }}
            style={{ opacity: hasTranscript ? 1 : 0.35 }}
            className="h-11 w-11 items-center justify-center"
          >
            <Feather name="share-2" size={16} color="#a2a2b3" />
          </Pressable>
          <Pressable
            onPress={onDelete}
            accessibilityRole="button"
            accessibilityLabel="Delete recording"
            className="h-11 w-11 items-center justify-center"
          >
            <Feather name="trash-2" size={15} color="#a2a2b3" />
          </Pressable>
        </View>
      </View>
    </View>
  );
}
