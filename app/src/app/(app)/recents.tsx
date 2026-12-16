import { RecentRecordingsPage } from "@/pages/RecentRecordingsPage";
import { ScrollView } from "react-native";

export default function FilesScreen() {
	return (
		<ScrollView contentContainerClassName="grow">
			<RecentRecordingsPage />
		</ScrollView>
	);
}
