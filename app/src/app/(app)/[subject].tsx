import ViewSubject from "@/pages/ViewSubject";
import { Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ScrollView, Text } from "react-native";
import { useDatabase } from "../../../hooks/useDatabase";

export default function RecordScreen() {
	const {subject} = useLocalSearchParams<{subject: string}>();
	const database = useDatabase();
	const [title, setTitle] = useState("");
	const subjectId = Number(subject);

	if (!Number.isInteger(subjectId)) {
		return <Text>Invalid subject ID</Text>;
	}

	database.getSubject(subjectId).then((x) => {
		setTitle(x?.name ?? "");
	});

	return (
		<>
			<Stack.Screen options={{title}} />
			<ScrollView contentContainerClassName="grow bg-white">
				<ViewSubject subjectId={subjectId} />
			</ScrollView>
		</>
	);
}
