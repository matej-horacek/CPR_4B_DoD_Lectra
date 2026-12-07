import TranscriptionStatus from "@/enum/TranscriptionStatus";
import { LessonDetail } from "@/models/DB/Database";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Text, View } from "react-native";
import { StyledButton } from "./StyledButton";
import { TranscriptionStatusTag } from "./TranscriptionStatusTag";

interface RecentLessonProps {
	transcriptionState: TranscriptionStatus;
	folder: string | null;
	length: number;
	lessonDetail: LessonDetail;
}

const formatDuration = (milliseconds: number) => {
	let seconds = Math.floor(Math.max(0, milliseconds) / 1000);
	const time = [];
	time[5] = Math.floor(seconds / (365 * 24 * 60 * 60));
	seconds %= 365 * 24 * 60 * 60;
	time[4] = Math.floor(seconds / (30 * 24 * 60 * 60));
	seconds %= 30 * 24 * 60 * 60;
	time[3] = Math.floor(seconds / (24 * 60 * 60));
	seconds %= 24 * 60 * 60;
	time[2] = Math.floor(seconds / 3600);
	seconds %= 3600;
	time[1] = Math.floor(seconds / 60);
	seconds %= 60;
	time[0] = seconds;

	const symbols = ["s", "m", "h", "d,", "m", "y"];
	let str = "";

	for (let i = time.length; i >= 0; i--) {
		if (time[i] > 0) {
			str += `${time[i]}${symbols[i]} `;
		}
	}

	return str;
};

export const RecentLesson = ({
	transcriptionState,
	folder,
	length,
	lessonDetail,
}: RecentLessonProps) => {
	const router = useRouter();
	const deleteLesson = () => {};
	const editLesson = () =>
		router.navigate({
			pathname: "/edit-lesson",
			params: {lessonId: String(lessonDetail.id)},
		});

	return (
		<StyledButton
			onClick={editLesson}
			className="relative min-h-32 rounded-2xl border border-violet-800 bg-[#171323] p-4"
		>
			<View className="flex-row items-center justify-between">
				<View className="flex-row items-center gap-2">
					<TranscriptionStatusTag status={transcriptionState} />
					<Text className="text-sm text-violet-200">{formatDuration(length)}</Text>
				</View>
				<Text className="ml-3 flex-1 text-right font-bold text-white">
					{folder ?? "Uncategorized"}
				</Text>
			</View>
			<Text className="mt-1 pr-10 text-lg font-semibold text-white">
				{lessonDetail.title}
			</Text>
			<View className="mt-2 flex-row items-center gap-1">
				<Ionicons
					name="time-outline"
					size={14}
					color="#c4b5fd"
				/>
				<Text className="text-xs text-violet-300">
					{lessonDetail.recording.createdAt.toLocaleTimeString(undefined, {
						hour: "numeric",
						minute: "2-digit",
					})}
				</Text>
			</View>
			<StyledButton
				onClick={deleteLesson}
				className="absolute bottom-2 right-2 rounded-full bg-violet-900 p-2"
			>
				<Ionicons
					name="trash-outline"
					size={18}
					color="white"
				/>
			</StyledButton>
		</StyledButton>
	);
};
