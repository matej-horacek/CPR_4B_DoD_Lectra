import { FolderCard, type Folder } from "@/components/FolderCard";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useDatabase } from "../../hooks/useDatabase";

interface SelectFolderPageProps {
	lessonId: number | null;
}

function getErrorMessage(error: unknown): string {
	return error instanceof Error ? error.message : "Could not load folders. Please try again.";
}

export default function SelectFolderPage({lessonId}: SelectFolderPageProps) {
	const database = useDatabase();
	const router = useRouter();
	const [folders, setFolders] = useState<Folder[]>([]);
	const [selectedFolderId, setSelectedFolderId] = useState<number | null>(null);
	const [isLoading, setIsLoading] = useState(true);
	const [loadError, setLoadError] = useState("");
	const [loadAttempt, setLoadAttempt] = useState(0);

	useEffect(() => {
		let active = true;

		database
			.getSubjectOverviews()
			.then((subjects) => {
				if (!active) return;
				setFolders(
					subjects.map((subject) => ({
						id: subject.id,
						name: subject.name,
						fileCount: subject.fileCount,
						duration: `${Math.round(subject.durationMs / 60_000)} mins`,
						color: subject.color ?? "#c4c5cb",
						iconBackground: "#27282d",
					}))
				);
				setIsLoading(false);
			})
			.catch((error: unknown) => {
				if (!active) return;
				setLoadError(getErrorMessage(error));
				setIsLoading(false);
			});

		return () => {
			active = false;
		};
	}, [database, loadAttempt]);

	const confirmSelection = () => {
		if (lessonId == null || selectedFolderId == null) return;
		router.navigate({
			pathname: "/edit-lesson",
			params: {
				lessonId: String(lessonId),
				subjectId: String(selectedFolderId),
			},
		});
	};

	if (lessonId == null) {
		return (
			<View className="flex-1 items-center justify-center bg-[#111215] px-6">
				<Text
					className="text-center text-[14px] text-[#f4a0a0]"
					accessibilityRole="alert"
				>
					A valid lesson is required to choose a folder.
				</Text>
			</View>
		);
	}

	return (
		<View className="flex-1 bg-[#111215]">
			<ScrollView
				className="flex-1"
				contentContainerClassName="w-full max-w-[440px] self-center px-4 pt-5 pb-5"
			>
				<Text className="mb-3 text-[12px] font-medium tracking-[1.5px] text-[#9393a6]">
					FOLDERS
				</Text>
				{!isLoading && !loadError && folders.length === 0 ? (
					<Text className="py-6 text-center text-[14px] text-[#c5c5ce]">
						No folders are available.
					</Text>
				) : null}
				<View className="flex-row flex-wrap gap-3">
					{folders.map((folder) => (
						<FolderCard
							key={folder.id}
							folder={folder}
							selectionMode
							selected={selectedFolderId === folder.id}
							onFolderPress={() =>
								setSelectedFolderId((current) =>
									current === folder.id ? null : folder.id
								)
							}
						/>
					))}
				</View>
				{isLoading ? (
					<Text className="py-6 text-center text-[14px] text-[#c5c5ce]">
						Loading folders…
					</Text>
				) : null}
				{loadError ? (
					<>
						<Text
							className="py-4 text-center text-[14px] text-[#f4a0a0]"
							accessibilityRole="alert"
						>
							{loadError}
						</Text>
						<Pressable
							accessibilityRole="button"
							onPress={() => {
								setIsLoading(true);
								setLoadError("");
								setLoadAttempt((attempt) => attempt + 1);
							}}
							className="min-h-[44px] self-center justify-center px-4"
						>
							<Text className="text-[14px] font-semibold text-[#c5c4ff]">
								Try again
							</Text>
						</Pressable>
					</>
				) : null}
			</ScrollView>

			<View className="w-full max-w-[440px] self-center px-4 pt-3 pb-6">
				<Pressable
					accessibilityRole="button"
					disabled={selectedFolderId == null || isLoading || !!loadError}
					onPress={confirmSelection}
					className="min-h-[52px] items-center justify-center rounded-[10px] bg-[#ededf0] px-4 py-3 active:opacity-70 disabled:opacity-40"
				>
					<Text className="text-[15px] font-semibold text-[#17181c]">
						Confirm folder
					</Text>
				</Pressable>
			</View>
		</View>
	);
}
