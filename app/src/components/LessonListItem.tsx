import type { LessonDetail } from "@/models/DB/Database";
import { formatLength } from "@/utils/GeneratedContent";
import { Ionicons } from "@expo/vector-icons";
import { Pressable, Text, View } from "react-native";
import { TranscriptionStatusTag } from "./shared/TranscriptionStatusTag";

interface LessonListItemProps {
	lesson: LessonDetail;
	onPress: (lesson: LessonDetail) => void;
	onMovePress?: (lesson: LessonDetail) => void;
}

const formatDate = (date: Date) =>
	date.toLocaleDateString(undefined, {day: "numeric", month: "short"}) +
	" · " +
	date.toLocaleTimeString(undefined, {hour: "numeric", minute: "2-digit"});

/** One row of a lesson list: icon, title, date and length, status, and a move button. */
export function LessonListItem({lesson, onPress, onMovePress}: LessonListItemProps) {
	return (
		<View className="flex-row items-center overflow-hidden rounded-[10px] border border-[#26262d] bg-[#1a1b20]">
			<Pressable
				accessibilityRole="button"
				accessibilityLabel={`${lesson.title}, ${formatLength(lesson.recording.durationMs)}`}
				accessibilityHint="Opens the lesson"
				onPress={() => onPress(lesson)}
				className="min-h-[64px] flex-1 flex-row items-center gap-[12px] py-[10px] pl-[12px] active:opacity-65"
			>
				<View className="h-[36px] w-[36px] items-center justify-center rounded-full bg-[#27282d]">
					<Ionicons
						name="mic-outline"
						size={18}
						color="#c5c4ff"
					/>
				</View>
				<View className="flex-1 gap-[3px]">
					<Text
						numberOfLines={1}
						className="text-[14px] font-medium text-[#f5f5f7]"
					>
						{lesson.title}
					</Text>
					<Text className="text-[12px] text-[#9595a6]">
						{formatDate(lesson.recording.createdAt)} ·{" "}
						{formatLength(lesson.recording.durationMs)}
					</Text>
				</View>
				{lesson.transcription && (
					<TranscriptionStatusTag status={lesson.transcription.status} />
				)}
			</Pressable>
			{onMovePress && (
				<Pressable
					accessibilityRole="button"
					accessibilityLabel={`Move ${lesson.title} to a folder`}
					onPress={() => onMovePress(lesson)}
					className="h-[64px] w-[48px] items-center justify-center active:opacity-65"
				>
					<Ionicons
						name="folder-open-outline"
						size={20}
						color="#9292a5"
					/>
				</Pressable>
			)}
		</View>
	);
}
