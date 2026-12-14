import { RecentLessonsBundle } from "@/components/shared/RecentLessonsBundle";
import { LessonDetail } from "@/models/DB/Database";
import { AudioModule, setAudioModeAsync } from "expo-audio";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, ScrollView, View } from "react-native";
import { useDatabase } from "../../hooks/useDatabase";

interface LessonGroup {
	title: string;
	lessons: LessonDetail[];
}

const getDayOrdinal = (date: Date) =>
	Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / (24 * 60 * 60 * 1000);

function groupLessons(lessons: LessonDetail[]): LessonGroup[] {
	const now = new Date();
	const todayOrdinal = getDayOrdinal(now);
	const currentWeekStart = todayOrdinal - ((now.getDay() + 6) % 7);
	const previousWeekStart = currentWeekStart - 7;
	const weekdayFormatter = new Intl.DateTimeFormat("en-US", {
		weekday: "long",
	});
	const monthFormatter = new Intl.DateTimeFormat("en-US", {
		month: "short",
	});
	const groups = new Map<string, LessonDetail[]>();

	const getTitle = (created: Date) => {
		if (Number.isNaN(created.getTime())) {
			throw new Error("Cannot group a recording with an invalid creation date");
		}

		const recordingOrdinal = getDayOrdinal(created);
		const daysAgo = todayOrdinal - recordingOrdinal;

		if (daysAgo === 0) return "Today";
		if (daysAgo === 1) return "Yesterday";
		if (daysAgo >= 2 && daysAgo <= 6) {
			return weekdayFormatter.format(created);
		}
		if (recordingOrdinal >= previousWeekStart && recordingOrdinal < currentWeekStart) {
			return "Last week";
		}

		if (created.getFullYear() === now.getFullYear() && created.getMonth() === now.getMonth()) {
			return "This month";
		}

		const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
		if (
			created.getFullYear() === lastMonth.getFullYear() &&
			created.getMonth() === lastMonth.getMonth()
		) {
			return "Last month";
		}

		return `${monthFormatter.format(created)} ${created.getFullYear()}`;
	};

	const sortedLessons = [...lessons].sort(
		(first, second) =>
			second.recording.createdAt.getTime() - first.recording.createdAt.getTime()
	);

	for (const lesson of sortedLessons) {
		const title = getTitle(lesson.recording.createdAt);
		const group = groups.get(title);
		if (group) {
			group.push(lesson);
		} else {
			groups.set(title, [lesson]);
		}
	}

	return Array.from(groups, ([title, groupedLessons]) => ({
		title,
		lessons: groupedLessons,
	}));
}

export const RecentRecordingsPage = () => {
	const database = useDatabase();

	const [lessons, setLessons] = useState<LessonDetail[]>([]);

	const groupedLessons = useMemo(() => groupLessons(lessons), [lessons]);

	useEffect(() => {
		let mounted = true;
		(async () => {
			const status = await AudioModule.requestRecordingPermissionsAsync();

			if (mounted && !status.granted) {
				Alert.alert("Permission to access microphone was denied");
			}
			await setAudioModeAsync({
				playsInSilentMode: true,
				allowsRecording: true,
				allowsBackgroundRecording: true,
			});
		})();

		return () => {
			mounted = false;
		};
	}, []);

	useFocusEffect(useCallback(() => {
		let isActive = true;

		async function loadRecordings() {
			try {
				const rows = await database.getUncategorizedLessons();
				if (isActive) {
					setLessons(rows);
				}
			} catch (err) {
				if (isActive) {
					console.error("Failed to load recordings:", err);
				}
			}
		}

		loadRecordings();

		return () => {
			isActive = false;
		};
	}, [database]));

	return (
		<ScrollView
			className="flex-1 bg-[#111215]"
			contentContainerClassName="w-full max-w-[440px] self-center px-4 pt-4 pb-24"
			nestedScrollEnabled
		>
			<View className="gap-5">
				{groupedLessons.map((group) => (
					<RecentLessonsBundle
						key={group.title}
						title={group.title}
						lessons={group.lessons}
						onLessonMoved={(lessonId) =>
							setLessons((current) => current.filter((lesson) => lesson.id !== lessonId))
						}
					/>
				))}
			</View>
		</ScrollView>
	);
};
