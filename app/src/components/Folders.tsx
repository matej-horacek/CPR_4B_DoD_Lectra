import { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";

export type { Folder } from "./FolderCard";

interface FoldersProps {
	// folders: readonly Folder[];
	// onFolderPress?: (folder: Folder) => void;
	// onFolderMenuPress?: (folder: Folder) => void;
	onNewFolder?: () => void;
	onViewAllCaptures?: () => void;
	children: ReactNode;
}

/** Folder grid with optional callbacks for connecting application actions. */
export function Folders({
	children,
	// folders,
	// onFolderPress,
	// onFolderMenuPress,
	onNewFolder,
	onViewAllCaptures,
}: FoldersProps) {
	return (
		<View className="w-full max-w-[440px] self-center bg-[#111215] px-4 pt-1 pb-2">
			<View className="mb-3 flex-row items-center justify-between">
				<Text
					accessibilityRole="header"
					className="text-[12px] font-medium tracking-[1.5px] text-[#9393a6]"
				>
					FOLDERS
				</Text>
				<Pressable
					accessibilityRole="button"
					disabled={!onNewFolder}
					onPress={onNewFolder}
					className="min-h-7 flex-row items-center gap-1 active:opacity-65"
				>
					<Text className="text-[20px] leading-[22px] font-light text-[#c5c4ff]">+</Text>
					<Text className="text-[13px] text-[#c5c4ff]">New Folder</Text>
				</Pressable>
			</View>
			<View className="flex-row flex-wrap gap-3">{children}</View>
			<Pressable
				accessibilityRole="button"
				disabled={!onViewAllCaptures}
				onPress={onViewAllCaptures}
				className="mt-1 min-h-9 self-center justify-center active:opacity-65"
			>
				<Text className="text-[13px] font-semibold text-[#85858c] underline">
					View all captures
				</Text>
			</Pressable>
		</View>
	);
}
