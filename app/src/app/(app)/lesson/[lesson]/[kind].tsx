import LessonDetailGeneratedPage, { type GeneratedKind } from "@/pages/LessonDetailGeneratedPage";
import { Stack, useLocalSearchParams } from "expo-router";
import { Text } from "react-native";

const TITLES: Record<GeneratedKind, string> = {
	transcript: "Transcript",
	notes: "Notes",
};

export default function LessonGeneratedScreen() {
	const {lesson, kind} = useLocalSearchParams<{lesson: string; kind: string}>();
	const lessonId = Number(lesson);

	if (!Number.isSafeInteger(lessonId) || lessonId <= 0 || !(kind in TITLES)) {
		return <Text className="p-4 text-white">Invalid lesson link</Text>;
	}

	const generatedKind = kind as GeneratedKind;
	return (
		<>
			<Stack.Screen options={{title: TITLES[generatedKind]}} />
			<LessonDetailGeneratedPage
				lessonId={lessonId}
				kind={generatedKind}
			/>
		</>
	);
}
