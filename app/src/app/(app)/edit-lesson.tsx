import EditLessonPage from "@/pages/EditLessonPage";
import { Stack, useLocalSearchParams } from "expo-router";
import { Text, View } from "react-native";

export default function EditLessonRoute() {
	const {lessonId, subjectId} = useLocalSearchParams<{
		lessonId?: string;
		subjectId?: string;
	}>();
	const parsedLessonId = Number(lessonId);
	const parsedSubjectId = subjectId == null ? undefined : Number(subjectId);
	const validSubjectId =
		parsedSubjectId != null &&
		Number.isSafeInteger(parsedSubjectId) &&
		parsedSubjectId > 0 ?
			parsedSubjectId
		:	undefined;

	if (!Number.isSafeInteger(parsedLessonId) || parsedLessonId <= 0) {
		return (
			<View className="flex-1 items-center justify-center bg-[#111215] px-6">
				<Text className="text-center text-[14px] text-[#f4a0a0]">
					Invalid lesson ID.
				</Text>
			</View>
		);
	}

	return (
		<>
			<Stack.Screen options={{title: "Edit lesson"}} />
			<EditLessonPage
				lessonId={parsedLessonId}
				subjectId={validSubjectId}
			/>
		</>
	);
}
