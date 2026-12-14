
import { RichText } from "@/components/shared/RichText";
import type { LessonDetail } from "@/models/DB/Database";
import { collectRemarks, pickGeneratedPart, type ProcessingRemark } from "@/utils/GeneratedContent";
import { useEffect, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { useDatabase } from "../../hooks/useDatabase";

export type GeneratedKind = "transcript" | "notes";

interface LessonDetailGeneratedPageProps {
	lessonId: number;
	kind: GeneratedKind;
	onTitle?: (title: string) => void;
}

const REMARK_LABELS: Record<string, string> = {
	REPLACEMENT: "Replaced",
	REDACTION: "Redacted",
	PROCESSING_NOTE: "Note",
};

export default function LessonDetailGeneratedPage({
	lessonId,
	kind,
	onTitle,
}: LessonDetailGeneratedPageProps) {
	const database = useDatabase();
	const [lesson, setLesson] = useState<LessonDetail | null | undefined>(undefined);
	const [loadError, setLoadError] = useState(false);

	useEffect(() => {
		let active = true;
		database
			.getLessonDetail(lessonId)
			.then((detail) => {
				if (!active) return;
				setLesson(detail);
				if (detail) onTitle?.(detail.title);
			})
			.catch(() => {
				if (active) setLoadError(true);
			});
		return () => {
			active = false;
		};
	}, [database, lessonId, onTitle]);

	if (loadError || lesson === null) {
		return (
			<View className="flex-1 items-center justify-center bg-[#111215] p-[24px]">
				<Text className="text-center text-[14px] text-[#ededf0]">
					{loadError ? "Could not load this lesson." : "This lesson no longer exists."}
				</Text>
			</View>
		);
	}
	if (lesson === undefined) {
		return (
			<View className="flex-1 items-center justify-center bg-[#111215]">
				<Text className="text-[14px] text-[#85858c]">Loading…</Text>
			</View>
		);
	}

	const content =
		kind === "transcript" ?
			lesson.transcription?.text?.trim() || null
		:	pickGeneratedPart("notes", lesson.notes?.text, lesson.summary?.text);
	const remarks: ProcessingRemark[] =
		kind === "notes" ? collectRemarks(lesson.notes?.text, lesson.summary?.text) : [];

	return (
		<ScrollView
			className="flex-1 bg-[#111215]"
			contentContainerClassName="w-full max-w-[680px] self-center gap-[16px] px-[18px] pt-[8px] pb-[48px]"
		>
			<View className="gap-[4px]">
				<Text className="text-[12px] font-medium tracking-[1.5px] text-[#9393a6]">
					{kind === "transcript" ? "TRANSCRIPT" : "NOTES"}
				</Text>
				<Text
					accessibilityRole="header"
					className="text-[22px] leading-[28px] font-bold text-[#f5f5f7]"
				>
					{lesson.title}
				</Text>
			</View>

			{!content ?
				<Text className="text-[14px] text-[#85858c]">
					{kind === "transcript" ? "There's no transcript yet." : "There are no notes yet."}
				</Text>
			: kind === "transcript" ?
				<View className="gap-[12px]">
					{content
						.split(/\n{2,}/)
						.filter((paragraph) => paragraph.trim())
						.map((paragraph, index) => (
							<Text
								key={index}
								selectable
								className="text-[15px] leading-[24px] text-[#e4e4ea]"
							>
								{paragraph.trim()}
							</Text>
						))}
				</View>
			:	<RichText text={content} />}

			{remarks.length > 0 && (
				<View className="mt-[8px] gap-[8px] border-t border-[#303136] pt-[16px]">
					<Text className="text-[12px] font-medium tracking-[1.5px] text-[#9393a6]">
						PROCESSING REMARKS
					</Text>
					{remarks.map((remark, index) => (
						<View
							key={index}
							className="gap-[2px]"
						>
							<Text className="text-[13px] leading-[19px] text-[#c4c5cb]">
								<Text className="font-semibold text-[#c5c4ff]">
									{REMARK_LABELS[remark.type] ?? remark.type}:{" "}
								</Text>
								{remark.content}
							</Text>
							{!!remark.reason && (
								<Text className="text-[12px] leading-[17px] text-[#85858c]">
									{remark.reason}
								</Text>
							)}
						</View>
					))}
				</View>
			)}
		</ScrollView>
	);
}
