
import { LessonListItem } from "@/components/LessonListItem";
import { MoveToFolderSheet } from "@/components/MoveToFolderSheet";
import type { LessonDetail } from "@/models/DB/Database";
import { formatLength } from "@/utils/GeneratedContent";
import { type Href, useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useDatabase } from "../../hooks/useDatabase";

interface ViewSubjectProps {
	subjectId: number;
}

export default function ViewSubject({subjectId}: ViewSubjectProps) {
	const database = useDatabase();
	const router = useRouter();
	const [lessons, setLessons] = useState<LessonDetail[] | null>(null);
	const [loadError, setLoadError] = useState(false);
	const [lessonToMove, setLessonToMove] = useState<LessonDetail | null>(null);

	useFocusEffect(
		useCallback(() => {
			if (loadError) return;
			let active = true;
			(async () => {
				const rows = await database.getLessons(subjectId);
				const details = await database.getLessonDetails(rows.map((lesson) => lesson.id));
				if (active) setLessons(details);
			})().catch(() => {
				if (active) setLoadError(true);
			});
			return () => {
				active = false;
			};
		}, [database, subjectId, loadError])
	);

	const totalMs = lessons?.reduce((total, lesson) => total + lesson.recording.durationMs, 0) ?? 0;

	return (
		<View className="w-full max-w-[440px] flex-1 self-center bg-[#111215] px-4 pt-4 pb-8">
			<View className="mb-3 flex-row items-center justify-between">
				<Text
					accessibilityRole="header"
					className="text-[12px] font-medium tracking-[1.5px] text-[#9393a6]"
				>
					RECORDINGS
				</Text>
				{lessons && lessons.length > 0 && (
					<Text className="text-[12px] text-[#85858c]">
						{lessons.length} · {formatLength(totalMs)}
					</Text>
				)}
			</View>

			{loadError ?
				<Pressable
					accessibilityRole="button"
					onPress={() => setLoadError(false)}
					className="min-h-[44px] justify-center"
				>
					<Text className="text-center text-[13px] text-[#ededf0]">
						Could not load this folder. Tap to try again.
					</Text>
				</Pressable>
			: lessons == null ?
				<Text className="text-center text-[13px] text-[#85858c]">Loading recordings…</Text>
			: lessons.length === 0 ?
				<View className="items-center gap-[6px] rounded-[10px] border border-dashed border-[#26262d] px-4 py-8">
					<Text className="text-[14px] font-medium text-[#f5f5f7]">This folder is empty</Text>
					<Text className="text-center text-[12px] leading-[17px] text-[#9595a6]">
						Move recordings here from the Unsorted list on the Recorded files tab.
					</Text>
				</View>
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
				}}
			/>
		</View>
	);
}
