import SelectFolderPage from "@/pages/SelectFolderPage";
import { Stack, useLocalSearchParams } from "expo-router";

export default function SelectFolderRoute() {
	const {lessonId} = useLocalSearchParams<{lessonId?: string}>();
	const parsedLessonId = Number(lessonId);

	return (
		<>
			<Stack.Screen options={{title: "Select folder"}} />
			<SelectFolderPage
				lessonId={
					Number.isSafeInteger(parsedLessonId) && parsedLessonId > 0 ?
						parsedLessonId
					:	null
				}
			/>
		</>
	);
}
