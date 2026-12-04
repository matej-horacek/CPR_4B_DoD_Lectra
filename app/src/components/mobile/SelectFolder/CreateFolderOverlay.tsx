import { type ComponentRef, useRef, useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
} from "react-native";

interface CreateFolderOverlayProps {
  saving: boolean;
  error: string;
  onNameChange: () => void;
  onCancel: () => void;
  onCreate: (name: string) => void;
}

export function CreateFolderOverlay({
  saving,
  error,
  onNameChange,
  onCancel,
  onCreate,
}: CreateFolderOverlayProps) {
  const [name, setName] = useState("");
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const canCreate = name.trim().length > 0 && !saving;

  return (
    <Modal
      transparent
      animationType="fade"
      onRequestClose={onCancel}
      onShow={() => input.current?.focus()}
    >
      <KeyboardAvoidingView
        className="flex-1 justify-center bg-black/[0.65] p-[24px]"
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <View className="w-full max-w-[400px] self-center rounded-[16px] border border-[#303039] bg-[#1a1b20] p-[24px]" accessibilityViewIsModal>
          <Text className="mb-[8px] text-[20px] font-semibold text-[#f5f5f7]" accessibilityRole="header">
            New Folder
          </Text>
          <Text className="mb-[8px] text-[13px] text-[#f5f5f7]" nativeID="folder-name-label">
            Folder name
          </Text>
          <TextInput
            ref={input}
            className={`min-h-[48px] rounded-[8px] border bg-[#111215] px-[12px] py-[12px] text-[16px] text-[#f5f5f7] ${error ? "border-[#f4a0a0]" : "border-[#515063]"}`}
            value={name}
            onChangeText={(value) => {
              setName(value);
              onNameChange();
            }}
            accessibilityLabel="Folder name"
            accessibilityLabelledBy="folder-name-label"
            placeholder="e.g. Project notes"
            placeholderTextColor="#85858c"
            selectionColor="#ededf0"
            maxLength={80}
            editable={!saving}
            autoFocus
            returnKeyType="done"
            onSubmitEditing={() => {
              if (canCreate) onCreate(name);
            }}
          />
          {!!error && (
            <Text
              className="mt-[8px] text-[13px] leading-[18px] text-[#f4a0a0]"
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
            >
              {error}
            </Text>
          )}
          <View className="mt-[24px] flex-row flex-wrap justify-end gap-[8px]">
            <Pressable
              accessibilityRole="button"
              disabled={saving}
              onPress={onCancel}
              className="min-h-[44px] items-center justify-center rounded-[8px] px-[16px] py-[12px] active:opacity-50 disabled:opacity-50"
            >
              <Text className="text-[14px] text-[#ededf0]">Cancel</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={!canCreate}
              onPress={() => onCreate(name)}
              className="min-h-[44px] items-center justify-center rounded-[8px] bg-[#ededf0] px-[16px] py-[12px] active:opacity-50 disabled:opacity-50"
            >
              <Text className="text-[14px] font-semibold text-[#1a1b20]">
                {saving ? "Creating…" : "Create folder"}
              </Text>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
