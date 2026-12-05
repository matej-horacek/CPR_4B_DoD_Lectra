import TranscriptionStatus from "@/enum/TranscriptionStatus";
import { LessonDetail } from "@/models/DB/Database";
import { Text, View } from "react-native";
import { RecentLesson } from "./RecentRecording";

interface RecentLessonsBundleProps {
	title: string;
	lessons: LessonDetail[];
}

export const RecentLessonsBundle = ({title, lessons}: RecentLessonsBundleProps) => {
	return (
		<View className="w-full">
			<Text className="mb-2 self-start text-xs font-semibold tracking-wider text-violet-300">
				{title.toUpperCase()}
			</Text>
			<View className="gap-3">
				{lessons.map((lesson, index) => (
					<RecentLesson
						key={lesson.id ?? `${lesson.title}-${index}`}
						transcriptionState={TranscriptionStatus.NotProcessed}
						folder={null}
						length={lesson.recording.durationMs}
						lessonDetail={lesson}
					/>
				))}
			</View>
		</View>
	);
};
