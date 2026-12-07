import { vars } from "nativewind";
import { Pressable, Text, View } from "react-native";

export interface Folder {
  id: string;
  name: string;
  fileCount: number;
  duration: string;
  color: string;
  iconBackground: string;
  detailsUnavailable?: boolean;
}

interface FoldersProps {
  folders: readonly Folder[];
  onFolderPress?: (folder: Folder) => void;
  onFolderMenuPress?: (folder: Folder) => void;
  onNewFolder?: () => void;
  onViewAllCaptures?: () => void;
}

/** Folder grid with optional callbacks for connecting application actions. */
export function Folders({
  folders,
  onFolderPress,
  onFolderMenuPress,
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
          <Text className="text-[20px] leading-[22px] font-light text-[#c5c4ff]">
            +
          </Text>
          <Text className="text-[13px] text-[#c5c4ff]">New Folder</Text>
        </Pressable>
      </View>
      <View className="flex-row flex-wrap gap-3">
        {folders.map((folder) => (
          <View
            key={folder.id}
            className="basis-[45%] grow overflow-hidden rounded-[10px] border border-[#26262d] bg-[#1a1b20]"
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                folder.detailsUnavailable
                  ? folder.name
                  : `${folder.name}, ${folder.fileCount} files, ${folder.duration}`
              }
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
                  style={vars({ "--folder-color": folder.color })}
                >
                  <View className="absolute -top-[3px] -left-[1.3px] h-[4px] w-[7px] rounded-t-[2px] border-t-[1.3px] border-r-[1.3px] border-l-[1.3px] border-[--folder-color] bg-[--folder-icon-background]" />
                </View>
              </View>
              <Text className="mb-[5px] text-[13px] leading-[18px] font-medium text-[#f5f5f7]">
                {folder.name}
              </Text>
              <Text className="text-[12px] leading-[17px] text-[#9595a6]">
                {folder.detailsUnavailable
                  ? "Recording details unavailable"
                  : `${folder.fileCount} ${folder.fileCount === 1 ? "file" : "files"} · ${folder.duration}`}
              </Text>
            </Pressable>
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
          </View>
        ))}
      </View>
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
