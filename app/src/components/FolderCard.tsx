import { vars } from "nativewind";
import { Pressable, Text, View } from "react-native";

export interface Folder {
	id: number;
	name: string;
	fileCount: number;
	duration: string;
	color: string;
	iconBackground: string;
}

interface FolderCardProps {
	folder: Folder;
	onFolderPress?: (folder: Folder) => void;
	onFolderMenuPress?: (folder: Folder) => void;
	selectionMode?: boolean;
	selected?: boolean;
}

export function FolderCard({
	folder,
	onFolderPress,
	onFolderMenuPress,
	selectionMode = false,
	selected = false,
}: FolderCardProps) {
	return (
		<View
			className={`basis-[45%] grow overflow-hidden rounded-[10px] border bg-[#1a1b20] ${
				selectionMode && selected ? "border-[#aaa7ff]" : "border-[#26262d]"
			}`}
		>
			<Pressable
				accessibilityRole={selectionMode ? "checkbox" : "button"}
				accessibilityState={selectionMode ? {checked: selected} : undefined}
				accessibilityLabel={`${folder.name}, ${folder.fileCount} files, ${folder.duration}${selectionMode && selected ? ", selected" : ""}`}
				disabled={!onFolderPress}
				onPress={() => onFolderPress?.(folder)}
				className="min-h-[108px] p-[13px] active:opacity-65"
			>
				<View
					className="mb-[11px] h-[27px] w-[27px] items-center justify-center rounded-[8px] bg-[--folder-icon-background]"
					style={vars({
						"--folder-icon-background": folder.iconBackground,
					})}
				>
					<View
						className="mt-[2px] h-[10px] w-[13px] rounded-[1.5px] border-[1.3px] border-[--folder-color]"
						style={vars({"--folder-color": folder.color})}
					>
						<View className="absolute -top-[3px] -left-[1.3px] h-[4px] w-[7px] rounded-t-[2px] border-t-[1.3px] border-r-[1.3px] border-l-[1.3px] border-[--folder-color] bg-[--folder-icon-background]" />
					</View>
				</View>
				{selectionMode && selected ? (
					<View className="absolute top-3 right-3 h-5 w-5 items-center justify-center rounded-full bg-[#aaa7ff]">
						<Text className="text-[12px] font-bold text-[#17181c]">✓</Text>
					</View>
				) : null}
				<Text className="mb-[5px] text-[13px] leading-[18px] font-medium text-[#f5f5f7]">
					{folder.name}
				</Text>
				<Text className="text-[12px] leading-[17px] text-[#9595a6]">
					{folder.fileCount} {folder.fileCount === 1 ? "file" : "files"} ·{" "}
					{folder.duration}
				</Text>
			</Pressable>
			{onFolderMenuPress && (
				<Pressable
					accessibilityRole="button"
					accessibilityLabel={`More options for ${folder.name}`}
					disabled={!onFolderMenuPress}
					onPress={() => onFolderMenuPress?.(folder)}
					className="absolute top-0 right-0 h-11 w-11 items-center justify-center active:opacity-65"
				>
					<View className="flex-row gap-[2px]">
						{[0, 1, 2].map((dot) => (
							<View
								key={dot}
								className="h-[2.5px] w-[2.5px] rounded-[2px] bg-[#9292a5]"
							/>
						))}
					</View>
				</Pressable>
			)}
		</View>
	);
}
