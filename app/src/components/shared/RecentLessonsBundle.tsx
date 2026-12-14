import { LessonListItem } from "@/components/LessonListItem";
import { MoveToFolderSheet } from "@/components/MoveToFolderSheet";
import { LessonDetail } from "@/models/DB/Database";
import { type Href, useRouter } from "expo-router";
import { useState } from "react";
import { Text, View } from "react-native";

interface RecentLessonsBundleProps {
	title: string;
	lessons: LessonDetail[];
	onLessonMoved?: (lessonId: number) => void;
}

export const RecentLessonsBundle = ({title, lessons, onLessonMoved}: RecentLessonsBundleProps) => {
	const router = useRouter();
	const [lessonToMove, setLessonToMove] = useState<LessonDetail | null>(null);

	return (
		<View className="w-full">
			<Text
				accessibilityRole="header"
				className="mb-3 text-[12px] font-medium tracking-[1.5px] text-[#9393a6]"
			>
				{title.toUpperCase()}
			</Text>
			<View className="gap-[8px]">
				{lessons.map((lesson) => (
					<LessonListItem
						key={lesson.id}
						lesson={lesson}
						onPress={() => router.push(`/lesson/${lesson.id}` as Href)}
						onMovePress={setLessonToMove}
					/>
				))}
			</View>
			<MoveToFolderSheet
				lesson={lessonToMove}
				onClose={() => setLessonToMove(null)}
				onMoved={() => {
					const movedId = lessonToMove?.id;
					setLessonToMove(null);
					if (movedId != null) onLessonMoved?.(movedId);
				}}
			/>
		</View>
	);
};
