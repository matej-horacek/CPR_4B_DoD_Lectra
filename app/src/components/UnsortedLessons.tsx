// "UNSORTED" section of the Recorded files tab: lessons that aren't in a folder yet.
// Tapping a row opens the lesson; the folder button moves it into a folder.
import type { LessonDetail } from "@/models/DB/Database";
import { type Href, useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useDatabase } from "../../hooks/useDatabase";
import { LessonListItem } from "./LessonListItem";
import { MoveToFolderSheet } from "./MoveToFolderSheet";

interface UnsortedLessonsProps {
	/** Called after a lesson was moved, so folder counts can be refreshed. */
	onLessonMoved?: () => void;
}

export function UnsortedLessons({onLessonMoved}: UnsortedLessonsProps) {
	const database = useDatabase();
	const router = useRouter();
	const [lessons, setLessons] = useState<LessonDetail[] | null>(null);
	const [loadError, setLoadError] = useState(false);
	const [lessonToMove, setLessonToMove] = useState<LessonDetail | null>(null);

	// Reload whenever the tab comes back into view (for example after moving a
	// lesson from its detail page). "Try again" clears the error, which reloads too.
	useFocusEffect(
		useCallback(() => {
			if (loadError) return;
			let active = true;
			database
				.getUncategorizedLessons()
				.then((rows) => {
					if (active) setLessons(rows);
				})
				.catch(() => {
					if (active) setLoadError(true);
				});
			return () => {
				active = false;
			};
		}, [database, loadError])
	);

	return (
		<View className="w-full max-w-[440px] self-center px-4 pt-3 pb-2">
			<View className="mb-3 flex-row items-center justify-between">
				<Text
					accessibilityRole="header"
					className="text-[12px] font-medium tracking-[1.5px] text-[#9393a6]"
				>
					UNSORTED
				</Text>
				{lessons && lessons.length > 0 && (
					<Text className="text-[12px] text-[#85858c]">{lessons.length}</Text>
				)}
			</View>

			{loadError ?
				<Pressable
					accessibilityRole="button"
					onPress={() => setLoadError(false)}
					className="min-h-[44px] justify-center"
				>
					<Text className="text-center text-[13px] text-[#ededf0]">
						Could not load your recordings. Tap to try again.
					</Text>
				</Pressable>
			: lessons == null ?
				<Text className="text-center text-[13px] text-[#85858c]">Loading recordings…</Text>
			: lessons.length === 0 ?
				<Text className="text-center text-[13px] text-[#85858c]">
					Everything is sorted into folders.
				</Text>
			:	<View className="gap-[8px]">
					{lessons.map((lesson) => (
						<LessonListItem
							key={lesson.id}
							lesson={lesson}
							onPress={() => router.push(`/lesson/${lesson.id}` as Href)}
							onMovePress={setLessonToMove}
						/>
					))}
				</View>
			}

			<MoveToFolderSheet
				lesson={lessonToMove}
				onClose={() => setLessonToMove(null)}
				onMoved={() => {
					const movedId = lessonToMove?.id;
					setLessonToMove(null);
					setLessons((current) => current?.filter((lesson) => lesson.id !== movedId) ?? null);
					onLessonMoved?.();
				}}
			/>
		</View>
	);
}
