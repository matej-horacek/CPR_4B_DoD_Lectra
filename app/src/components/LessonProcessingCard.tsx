
import { RecordingStatus } from "@/enum/RecordingStatus";
import TranscriptionStatus from "@/enum/TranscriptionStatus";
import type { LessonDetail } from "@/models/DB/Database";
import useLessonProcessing from "@/services/useLessonProcessing";
import { Ionicons } from "@expo/vector-icons";
import { type ComponentProps, Fragment } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";

const ACCENT = "#c5c4ff";

interface LessonProcessingCardProps {
	lesson: LessonDetail;
	onChanged: () => void;
}

type StepState = "done" | "active" | "todo" | "failed";

type Step = {
	label: string;
	icon: ComponentProps<typeof Ionicons>["name"];
	state: StepState;
};

function StepNode({step}: {step: Step}) {
	const circle =
		step.state === "done" ? "border-[#c5c4ff] bg-[#c5c4ff]"
		: step.state === "active" ? "border-[#c5c4ff] bg-[#27282d]"
		: step.state === "failed" ? "border-[#f4a0a0] bg-[#27282d]"
		: "border-[#27282d] bg-[#27282d]";

	return (
		<View className="w-[72px] items-center gap-[6px]">
			<View className={`h-[36px] w-[36px] items-center justify-center rounded-full border ${circle}`}>
				{step.state === "active" ?
					<ActivityIndicator
						size="small"
						color={ACCENT}
					/>
				:	<Ionicons
						name={
							step.state === "done" ? "checkmark"
							: step.state === "failed" ? "close"
							: step.icon
						}
						size={17}
						color={
							step.state === "done" ? "#1a1b20"
							: step.state === "failed" ? "#f4a0a0"
							: "#9595a6"
						}
					/>
				}
			</View>
			<Text
				className={`text-[11px] ${step.state === "todo" ? "text-[#85858c]" : "text-[#f5f5f7]"}`}
			>
				{step.label}
			</Text>
		</View>
	);
}

export function LessonProcessingCard({lesson, onChanged}: LessonProcessingCardProps) {
	const {process, stage, error, busy} = useLessonProcessing(onChanged);

	const uploaded = lesson.recording.uploadStatus === RecordingStatus.Uploaded;
	const transcribed = lesson.transcription?.status === TranscriptionStatus.Ready;
	const summarized = lesson.summary?.status === TranscriptionStatus.Ready;

	// Nothing left to do: the summary, transcript and notes are shown on the page.
	if (uploaded && transcribed && summarized && !busy && stage !== "error") return null;

	const failedAt =
		stage !== "error" ? null
		: !uploaded ? "upload"
		: !transcribed ? "transcribe"
		: "summarize";
	const activeKey =
		stage === "uploading" ? "upload"
		: stage === "transcribing" ? "transcribe"
		: stage === "summarizing" ? "summarize"
		: null;
	const stateOf = (key: "upload" | "transcribe" | "summarize", done: boolean): StepState =>
		done ? "done"
		: failedAt === key ? "failed"
		: activeKey === key ? "active"
		: "todo";

	const steps: Step[] = [
		{label: "Upload", icon: "cloud-upload-outline", state: stateOf("upload", uploaded)},
		{label: "Transcribe", icon: "document-text-outline", state: stateOf("transcribe", transcribed)},
		{label: "Summarize", icon: "sparkles-outline", state: stateOf("summarize", summarized)},
	];

	const recordingMissing = !busy && !uploaded && !lesson.recording.filePath;
	const blocker = recordingMissing ? "The recording isn't on this device." : null;
	const disabled = busy || !!blocker;

	const buttonLabel =
		busy ? "Working…"
		: stage === "error" ? "Try again"
		: uploaded || transcribed ? "Continue"
		: "Process recording";

	return (
		<View className="gap-[14px] rounded-[10px] border border-[#26262d] bg-[#1a1b20] p-[14px]">
			<View className="flex-row items-start justify-center">
				{steps.map((step, index) => (
					<Fragment key={step.label}>
						<StepNode step={step} />
						{index < steps.length - 1 && (
							<View
								className="mt-[17px] h-[2px] flex-1 rounded-full"
								style={{backgroundColor: step.state === "done" ? ACCENT : "#303136"}}
							/>
						)}
					</Fragment>
				))}
			</View>

			{!!(error ?? blocker) && (
				<Text
					accessibilityRole={error ? "alert" : undefined}
					className={`text-center text-[12px] leading-[17px] ${error ? "text-[#f4a0a0]" : "text-[#85858c]"}`}
				>
					{error ?? blocker}
				</Text>
			)}

			<Pressable
				accessibilityRole="button"
				accessibilityState={{disabled, busy}}
				disabled={disabled}
				onPress={() => process(lesson)}
				className={`min-h-[44px] items-center justify-center rounded-[8px] px-[16px] active:opacity-65 ${disabled ? "bg-[#27282d]" : "bg-[#ededf0]"}`}
			>
				<Text
					className={`text-[14px] font-semibold ${disabled ? "text-[#85858c]" : "text-[#1a1b20]"}`}
				>
					{buttonLabel}
				</Text>
			</Pressable>
		</View>
	);
}
