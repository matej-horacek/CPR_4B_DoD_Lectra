import ViewSubjectsPage from "@/pages/ViewSubjectsPage";
import { ScrollView } from "react-native";

export default function FilesScreen() {
	return (
		<ScrollView contentContainerClassName="grow bg-white">
			<ViewSubjectsPage />
		</ScrollView>
	);
}
