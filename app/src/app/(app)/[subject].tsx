import ViewSubject from "@/pages/ViewSubject";
import { Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ScrollView, Text } from "react-native";
import { useDatabase } from "../../../hooks/useDatabase";

export default function SubjectScreen() {
	const {subject} = useLocalSearchParams<{subject: string}>();
	const database = useDatabase();
	const [title, setTitle] = useState("");
	const subjectId = Number(subject);
	const validId = Number.isInteger(subjectId);

	// Load the folder name once; it used to be fetched on every render.
	useEffect(() => {
		if (!validId) return;
		let active = true;
		database
			.getSubject(subjectId)
			.then((x) => {
				if (active) setTitle(x?.name ?? "");
			})
			.catch(() => {});
		return () => {
			active = false;
		};
	}, [database, subjectId, validId]);

	if (!validId) {
		return <Text>Invalid subject ID</Text>;
	}

	return (
		<>
			<Stack.Screen options={{title}} />
			<ScrollView
				className="flex-1 bg-[#111215]"
				contentContainerClassName="grow"
			>
				<ViewSubject subjectId={subjectId} />
			</ScrollView>
		</>
	);
}
