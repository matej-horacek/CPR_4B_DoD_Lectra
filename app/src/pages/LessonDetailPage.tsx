
import { LessonProcessingCard } from "@/components/LessonProcessingCard";
import { MoveToFolderSheet } from "@/components/MoveToFolderSheet";
import { RichText } from "@/components/shared/RichText";
import { VoiceMessagePlayer } from "@/components/shared/VoiceMessagePlayer";
import TranscriptionStatus from "@/enum/TranscriptionStatus";
import type { GeneratedText, LessonDetail } from "@/models/DB/Database";
import { formatLength, pickGeneratedPart } from "@/utils/GeneratedContent";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { type ComponentProps, useCallback, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useDatabase } from "../../hooks/useDatabase";

interface LessonDetailPageProps {
	lessonId: number;
}

function unavailableReason(text: GeneratedText | null, content: string | null): string | null {
	if (content) return null;
	switch (text?.status) {
		case TranscriptionStatus.Processing:
			return "Still being generated…";
		case TranscriptionStatus.Error:
			return text.errorMessage ?? "Generating failed.";
		default:
			return "Not generated yet";
	}
}

export default function LessonDetailPage({lessonId}: LessonDetailPageProps) {
	const database = useDatabase();
	const router = useRouter();
	const [lesson, setLesson] = useState<LessonDetail | null | undefined>(undefined);
	const [folderName, setFolderName] = useState<string | null>(null);
	const [loadError, setLoadError] = useState(false);
	const [showMove, setShowMove] = useState(false);

	
	useFocusEffect(
		useCallback(() => {
			if (loadError) return;
			let active = true;
			(async () => {
				const detail = await database.getLessonDetail(lessonId);
				const subject =
					detail?.subjectId != null ? await database.getSubject(detail.subjectId) : null;
				if (!active) return;
				setLesson(detail);
				setFolderName(subject?.name ?? null);
			})().catch(() => {
				if (active) setLoadError(true);
			});
			return () => {
				active = false;
			};
		}, [database, lessonId, loadError])
	);

	if (loadError) {
		return (
			<Pressable
				accessibilityRole="button"
				onPress={() => setLoadError(false)}
				className="flex-1 items-center justify-center bg-[#111215] p-[24px]"
			>
				<Text className="text-center text-[14px] text-[#ededf0]">
					Could not load this lesson. Tap to try again.
				</Text>
			</Pressable>
		);
	}
	if (lesson === undefined) {
		return (
			<View className="flex-1 items-center justify-center bg-[#111215]">
				<Text className="text-[14px] text-[#85858c]">Loading lesson…</Text>
			</View>
		);
	}
	if (lesson === null) {
		return (
			<View className="flex-1 items-center justify-center bg-[#111215] p-[24px]">
				<Text className="text-center text-[14px] text-[#ededf0]">
					This lesson no longer exists.
				</Text>
			</View>
		);
	}

	const summary = pickGeneratedPart("summary", lesson.summary?.text, lesson.notes?.text);
	const notes = pickGeneratedPart("notes", lesson.notes?.text, lesson.summary?.text);
	const transcript = lesson.transcription?.text?.trim() || null;
	const createdAt = lesson.recording.createdAt;

	const openGenerated = (kind: "transcript" | "notes") =>
		router.push({
			pathname: "/lesson/[lesson]/[kind]",
			params: {lesson: String(lesson.id), kind},
		});

	const reload = () => {
		database
			.getLessonDetail(lessonId)
			.then((detail) => {
				if (detail) setLesson(detail);
			})
			.catch(() => {});
	};

	return (
		<ScrollView
			className="flex-1 bg-[#111215]"
			contentContainerClassName="w-full max-w-[440px] self-center gap-[12px] px-4 pt-[8px] pb-[40px]"
		>
			<View className="mb-[4px] gap-[6px]">
				<Text
					accessibilityRole="header"
					className="text-[22px] leading-[28px] font-semibold text-[#f5f5f7]"
				>
					{lesson.title}
				</Text>
				<View className="flex-row flex-wrap items-center gap-[8px]">
					<Text className="text-[12px] text-[#9595a6]">
						{createdAt.toLocaleDateString(undefined, {
							weekday: "short",
							day: "numeric",
							month: "short",
						})}{" "}
						· {formatLength(lesson.recording.durationMs)}
					</Text>
					<Pressable
						accessibilityRole="button"
						accessibilityLabel={`In ${folderName ?? "Unsorted"}. Move to a folder`}
						onPress={() => setShowMove(true)}
						className="min-h-[28px] flex-row items-center gap-[5px] rounded-[8px] border border-[#26262d] bg-[#1a1b20] px-[8px] active:opacity-65"
					>
						<Ionicons
							name="folder-outline"
							size={13}
							color="#c5c4ff"
						/>
						<Text className="text-[12px] text-[#c5c4ff]">{folderName ?? "Unsorted"}</Text>
						<Ionicons
							name="chevron-down"
							size={12}
							color="#9595a6"
						/>
					</Pressable>
				</View>
			</View>

			<VoiceMessagePlayer
				recordingPath={lesson.recording.filePath}
				durationMs={lesson.recording.durationMs}
			/>

			<LessonProcessingCard
				lesson={lesson}
				onChanged={reload}
			/>

			<SectionHeader title="SUMMARY" />
			<View className="rounded-[10px] border border-[#26262d] bg-[#1a1b20] p-[14px]">
				{summary ?
					<RichText
						text={summary}
						compact
					/>
				:	<Text className="text-[13px] leading-[19px] text-[#85858c]">
						{unavailableReason(lesson.summary ?? lesson.notes, null)}
					</Text>
				}
			</View>

			<SectionHeader title="FILES" />
			<View className="flex-row flex-wrap gap-3">
				<GeneratedLink
					icon="document-text-outline"
					title="Transcript"
					subtitle={unavailableReason(lesson.transcription, transcript) ?? "Word for word"}
					disabled={!transcript}
					onPress={() => openGenerated("transcript")}
				/>
				<GeneratedLink
					icon="reader-outline"
					title="Notes"
					subtitle={unavailableReason(lesson.notes ?? lesson.summary, notes) ?? "Study notes"}
					disabled={!notes}
					onPress={() => openGenerated("notes")}
				/>
			</View>

			<MoveToFolderSheet
				lesson={showMove ? lesson : null}
				onClose={() => setShowMove(false)}
				onMoved={(subject) => {
					setShowMove(false);
					setLesson({...lesson, subjectId: subject.id});
					setFolderName(subject.name);
				}}
			/>
		</ScrollView>
	);
}

/** Small grey caps label, the same as FOLDERS / UNSORTED on the Recorded files tab. */
function SectionHeader({title}: {title: string}) {
	return (
		<Text
			accessibilityRole="header"
			className="mt-[8px] text-[12px] font-medium tracking-[1.5px] text-[#9393a6]"
		>
			{title}
		</Text>
	);
}

interface GeneratedLinkProps {
	icon: ComponentProps<typeof Ionicons>["name"];
	title: string;
	subtitle: string;
	disabled: boolean;
	onPress: () => void;
}

function GeneratedLink({icon, title, subtitle, disabled, onPress}: GeneratedLinkProps) {
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={`${title}, ${subtitle}`}
			accessibilityState={{disabled}}
			disabled={disabled}
			onPress={onPress}
			className={`min-h-[96px] basis-[45%] grow rounded-[10px] border border-[#26262d] bg-[#1a1b20] p-[13px] active:opacity-65 ${disabled ? "opacity-55" : ""}`}
		>
			<View className="mb-[11px] h-[27px] w-[27px] items-center justify-center rounded-[8px] bg-[#27282d]">
				<Ionicons
					name={icon}
					size={15}
					color="#c4c5cb"
				/>
			</View>
			<Text className="mb-[5px] text-[13px] leading-[18px] font-medium text-[#f5f5f7]">
				{title}
			</Text>
			<Text
				numberOfLines={2}
				className="text-[12px] leading-[17px] text-[#9595a6]"
			>
				{subtitle}
			</Text>
		</Pressable>
	);
}
