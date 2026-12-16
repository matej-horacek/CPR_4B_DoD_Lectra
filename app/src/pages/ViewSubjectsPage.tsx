// File manager-like page with structure for folders and transcriptions
import "@/assets/css/main.css";
import { FolderCard } from "@/components/FolderCard";
import { Folder, Folders } from "@/components/Folders";
import { CreateFolderOverlay } from "@/components/mobile/SelectFolder/CreateFolderOverlay";
import useSubjectService from "@/services/useSubjectService";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, Text } from "react-native";
import { useDatabase } from "../../hooks/useDatabase";

export default function ViewSubjectsPage() {
	const database = useDatabase();
	const [subjects, setFolders] = useState<Folder[]>([]);
	const [ready, setReady] = useState(false);
	const [loadError, setLoadError] = useState(false);
	const [showCreateFolder, setShowCreateFolder] = useState(false);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState("");
	const saveInProgress = useRef(false);
	const [loadAttempt, setLoadAttempt] = useState(0);

	const router = useRouter();
	const subjectService = useSubjectService();

	useEffect(() => {
		let active = true;
		database
			.getSubjectOverviews()
			.then((groups) => {
				if (active) {
					setFolders(
						groups.map((group) => ({
							id: group.id,
							name: group.name,
							fileCount: group.fileCount,
							duration: `${Math.round(group.durationMs / 60_000)} mins`,
							color: group.color ?? "#c4c5cb",
							iconBackground: "#27282d",
						}))
					);
					setReady(true);
				}
			})
			.catch(() => {
				if (active) setLoadError(true);
			});
		return () => {
			active = false;
		};
	}, [database, loadAttempt, showCreateFolder]);

	async function createFolder(value: string) {
		// if (saveInProgress.current || !ready) return;
		// const name = value.trim();
		// if (!name) {
		// 	setError("Enter a folder name.");
		// 	return;
		// }
		// if (folders.some((folder) => folder.name.toLowerCase() === name.toLowerCase())) {
		// 	setError("A folder with this name already exists.");
		// 	return;
		// }
		// saveInProgress.current = true;
		// setSaving(true);
		// setError("");
		// try {
		// 	const group = await database.createSubject(name, "#c4c5cb");
		// 	setFolders((current) => [
		// 		...current,
		// 		{
		// 			id: group.id,
		// 			name: group.name,
		// 			fileCount: 0,
		// 			duration: "0 mins",
		// 			color: group.color,
		// 			iconBackground: "#27282d",
		// 		},
		// 	]);
		// 	setShowCreateFolder(false);
		// } catch {
		// 	setError("Could not save your folder. Please try again.");
		// } finally {
		// 	saveInProgress.current = false;

		// }
		setSaving(true);
		try {
			await subjectService.createSubject(value, "#27282d");
			setShowCreateFolder(false);
		} catch (e) {
			setError(e as string);
		}
		setSaving(false);
	}

	const [recentsFolder, setRecentsFolder] = useState({
		id: 0,
		name: "Recent captures",
		fileCount: 0,
		duration: "0 mins",
		color: "#c4c5cb",
		iconBackground: "#27282d",
	});

	useEffect(() => {
		let isActive = true;

		async function getLessons() {
			if (!isActive) {
				return;
			}
			const lessons = await database.getUncategorizedLessons();
			let length = 0;
			lessons.forEach((x) => (length += x.recording.durationMs));
			const tmp = {...recentsFolder};
			tmp.fileCount = lessons.length;
			tmp.duration = `${length / 60000} min`;
			setRecentsFolder(tmp);
		}

		getLessons();

		return () => {
			isActive = false;
		};
	});

	return (
		<>
			<ScrollView
				className="flex-1 bg-[#111215]"
				contentContainerClassName="pt-[16px] pb-[32px]"
			>
				<Folders
					onNewFolder={
						ready ?
							() => {
								setError("");
								setShowCreateFolder(true);
							}
						:	undefined
					}
				>
					<FolderCard
						key={`Untracted captures`}
						folder={recentsFolder}
						onFolderPress={() => router.push("/recents")}
					/>
					{subjects.map((subject) => (
						<FolderCard
							key={subject.id}
							folder={subject}
							onFolderPress={() =>
								router.navigate({
									pathname: "/[subject]",
									params: {subject: String(subject.id)},
								})
							}
						/>
					))}
				</Folders>
				{!ready && (
					<Text
						className="px-[16px] text-center text-[#ededf0]"
						accessibilityRole={loadError ? "alert" : undefined}
					>
						{loadError ? "Could not load your folders." : "Loading folders…"}
					</Text>
				)}
				{loadError && (
					<Pressable
						accessibilityRole="button"
						onPress={() => {
							setLoadError(false);
							setLoadAttempt((attempt) => attempt + 1);
						}}
						className="min-h-[44px] self-center justify-center"
					>
						<Text className="px-[16px] text-center text-[#ededf0]">Try again</Text>
					</Pressable>
				)}
			</ScrollView>
			{showCreateFolder && (
				<CreateFolderOverlay
					saving={saving}
					error={error}
					onNameChange={() => setError("")}
					onCancel={() => {
						if (!saveInProgress.current) setShowCreateFolder(false);
					}}
					onCreate={createFolder}
				/>
			)}
		</>
	);
}
