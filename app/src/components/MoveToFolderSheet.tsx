import { RecordingStatus } from "@/enum/RecordingStatus";
import type { LessonDetail, Subject } from "@/models/DB/Database";
import useLessonService from "@/services/useLessonService";
import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, Text, View } from "react-native";
import { useDatabase } from "../../hooks/useDatabase";

interface MoveToFolderSheetProps {
	/** The lesson to move; the sheet is hidden while this is null. */
	lesson: LessonDetail | null;
	onClose: () => void;
	onMoved: (subject: Subject) => void;
}

export function MoveToFolderSheet({lesson, onClose, onMoved}: MoveToFolderSheetProps) {
	const database = useDatabase();
	const lessonService = useLessonService();
	const [loaded, setLoaded] = useState<{for: LessonDetail; subjects: Subject[]} | null>(null);
	const subjects = lesson && loaded?.for === lesson ? loaded.subjects : null;
	const [movingTo, setMovingTo] = useState<number | null>(null);
	const [error, setError] = useState("");

	useEffect(() => {
		if (!lesson) return;
		let active = true;
		database
			.getSubjects()
			.then((rows) => {
				if (active) setLoaded({for: lesson, subjects: rows});
			})
			.catch(() => {
				if (active) setError("Could not load your folders.");
			});
		return () => {
			active = false;
		};
	}, [database, lesson]);

	const close = () => {
		setError("");
		onClose();
	};

	const move = async (subject: Subject) => {
		if (!lesson || movingTo != null) return;
		setMovingTo(subject.id);
		setError("");
		try {
			if (lesson.recording.uploadStatus === RecordingStatus.Uploaded) {
				await lessonService.assignLessonSubject(lesson.id, subject.id);
			} else {
				await database.assignLessonSubject(lesson.id, subject.id);
			}
			onMoved(subject);
		} catch (e) {
			setError(e instanceof Error ? e.message : "Could not move the recording.");
		} finally {
			setMovingTo(null);
		}
	};

	return (
		<Modal
			transparent
			visible={lesson != null}
			animationType="slide"
			onRequestClose={close}
		>
			<Pressable
				accessibilityLabel="Close"
				onPress={movingTo == null ? close : undefined}
				className="flex-1 bg-black/[0.55]"
			/>
			<View
				accessibilityViewIsModal
				className="max-h-[70%] rounded-t-[20px] border-t border-[#303039] bg-[#1a1b20] px-[16px] pt-[10px] pb-[28px]"
			>
				<View className="mb-[14px] h-[4px] w-[40px] self-center rounded-full bg-[#3a3a44]" />
				<Text
					accessibilityRole="header"
					className="text-[18px] font-semibold text-[#f5f5f7]"
				>
					Move to folder
				</Text>
				{lesson && (
					<Text
						numberOfLines={1}
						className="mt-[2px] mb-[12px] text-[13px] text-[#9595a6]"
					>
						{lesson.title}
					</Text>
				)}

				{!!error && (
					<Text
						accessibilityRole="alert"
						className="mb-[8px] text-[13px] leading-[18px] text-[#f4a0a0]"
					>
						{error}
					</Text>
				)}

				{subjects == null && !error && (
					<ActivityIndicator
						color="#c5c4ff"
						className="my-[24px]"
					/>
				)}

				{subjects?.length === 0 && (
					<Text className="my-[16px] text-center text-[14px] text-[#9595a6]">
						No folders yet. Create one on the Recorded files tab first.
					</Text>
				)}

				<ScrollView contentContainerClassName="gap-[6px]">
					{subjects?.map((subject) => {
						const current = subject.id === lesson?.subjectId;
						return (
							<Pressable
								key={subject.id}
								accessibilityRole="button"
								accessibilityState={{selected: current, disabled: current}}
								disabled={current || movingTo != null}
								onPress={() => move(subject)}
								className="min-h-[52px] flex-row items-center gap-[12px] rounded-[10px] border border-[#26262d] bg-[#111215] px-[14px] active:opacity-65"
							>
								<Ionicons
									name="folder-outline"
									size={20}
									color={subject.color === "#27282d" ? "#c4c5cb" : subject.color}
								/>
								<Text className="flex-1 text-[15px] text-[#f5f5f7]">{subject.name}</Text>
								{movingTo === subject.id ?
									<ActivityIndicator color="#c5c4ff" />
								: current ?
									<Ionicons
										name="checkmark"
										size={18}
										color="#c5c4ff"
									/>
								:	null}
							</Pressable>
						);
					})}
				</ScrollView>

				<Pressable
					accessibilityRole="button"
					disabled={movingTo != null}
					onPress={close}
					className="mt-[14px] min-h-[44px] items-center justify-center rounded-[10px] active:opacity-50"
				>
					<Text className="text-[15px] text-[#ededf0]">Cancel</Text>
				</Pressable>
			</View>
		</Modal>
	);
}
