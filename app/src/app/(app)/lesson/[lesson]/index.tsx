import LessonDetailPage from "@/pages/LessonDetailPage";
import { Stack, useLocalSearchParams } from "expo-router";
import { Text } from "react-native";

export default function LessonScreen() {
	const {lesson} = useLocalSearchParams<{lesson: string}>();
	const lessonId = Number(lesson);

	if (!Number.isSafeInteger(lessonId) || lessonId <= 0) {
		return <Text className="p-4 text-white">Invalid lesson ID</Text>;
	}

	return (
		<>
			<Stack.Screen options={{title: "Lesson", headerBackTitle: "Back"}} />
			<LessonDetailPage lessonId={lessonId} />
		</>
	);
}
