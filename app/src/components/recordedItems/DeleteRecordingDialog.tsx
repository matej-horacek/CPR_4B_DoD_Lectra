import { LessonDetail } from "@/models/DB/Database";
import { Modal, Pressable, Text, View } from "react-native";

type Props = {
  lesson: LessonDetail | null;
  saving: boolean;
  error: string;
  onCancel: () => void;
  onConfirm: () => void;
};

export function DeleteRecordingDialog({ lesson, saving, error, onCancel, onConfirm }: Props) {
  return (
      <Modal visible={!!lesson} transparent animationType="fade" onRequestClose={onCancel}>
        <View className="flex-1 justify-center bg-black/70 px-6">
          <View accessibilityViewIsModal className="w-full max-w-[400px] self-center rounded-2xl border border-[#303136] bg-[#1a1b20] p-6">
            <Text accessibilityRole="header" className="text-lg font-semibold text-[#f5f5f7]">Delete recording?</Text>
            <Text className="mt-3 text-sm leading-6 text-[#a2a2b3]">“{lesson?.title}” and its saved transcript will be removed. This cannot be undone.</Text>
            {!!error && <Text accessibilityRole="alert" className="mt-3 text-sm text-[#f59b9b]">{error}</Text>}
            <View className="mt-5 flex-row justify-end gap-6">
              <Pressable disabled={saving} onPress={onCancel} accessibilityRole="button" className="min-h-11 justify-center"><Text className="text-sm text-[#c5c4ff]">Cancel</Text></Pressable>
              <Pressable disabled={saving} onPress={onConfirm} accessibilityRole="button" className="min-h-11 justify-center"><Text className="text-sm font-semibold text-[#f59b9b]">{saving ? "Deleting…" : "Delete"}</Text></Pressable>
            </View>
          </View>
        </View>
      </Modal>
  );
}
