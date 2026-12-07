import { Header } from "@/components/Header";
import { DeleteRecordingDialog } from "@/components/recordedItems/DeleteRecordingDialog";
import { RecordingDetails } from "@/components/recordedItems/RecordingDetails";
import { LessonDetail } from "@/models/DB/Database";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useRef, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  Share,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useDatabase } from "../../hooks/useDatabase";

export function RecordingDetailPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const database = useDatabase();
  const [lesson, setLesson] = useState<LessonDetail | null>(null);
  const [folder, setFolder] = useState<string>();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [search, setSearch] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saving, setSaving] = useState(false);
  const generation = useRef(0);
  const deleting = useRef(false);

  const loadRecording = useCallback(async () => {
    const request = ++generation.current;
    setLoading(true);
    setLoadError("");
    setActionError("");
    setLesson(null);
    setFolder(undefined);
    setSearch("");
    setConfirmDelete(false);
    try {
      const lessonId = Number(id);
      if (!Number.isSafeInteger(lessonId) || lessonId <= 0)
        throw new Error("Invalid recording");
      const item = await database.getLessonDetail(lessonId);
      const subject =
        item?.subjectId != null
          ? await database.getSubject(item.subjectId)
          : null;
      if (request === generation.current) {
        setLesson(item);
        setFolder(subject?.name);
      }
    } catch {
      if (request === generation.current)
        setLoadError("Could not load this recording. Please try again.");
    } finally {
      if (request === generation.current) setLoading(false);
    }
  }, [database, id]);

  useFocusEffect(
    useCallback(() => {
      void loadRecording();
      return () => {
        generation.current++;
      };
    }, [loadRecording]),
  );

  function goBack() {
    if (router.canGoBack()) router.back();
    else router.replace("/files");
  }

  async function shareTranscript() {
    if (!lesson?.transcription?.text) return;
    setActionError("");
    try {
      await Share.share({
        title: lesson.title,
        message: `${lesson.title}\n\n${lesson.transcription.text}`,
      });
    } catch {
      setActionError("Could not share this transcript. Please try again.");
    }
  }

  async function exportTranscript() {
    if (!lesson?.transcription?.text) return;
    if (Platform.OS !== "web") {
      await shareTranscript();
      return;
    }
    setActionError("");
    let url: string | undefined;
    try {
      const blob = new Blob(
        [`${lesson.title}\n\n${lesson.transcription.text}`],
        { type: "text/plain;charset=utf-8" },
      );
      url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${lesson.title.replace(/[^\p{L}\p{N}\s_-]/gu, "").trim() || "transcript"}.txt`;
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch {
      setActionError("Could not export this transcript. Please try again.");
    } finally {
      if (url) {
        const downloadUrl = url;
        setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
      }
    }
  }

  async function deleteRecording() {
    if (!lesson || deleting.current) return;
    deleting.current = true;
    setSaving(true);
    setActionError("");
    try {
      await database.deleteLesson(lesson.id);
      setConfirmDelete(false);
      // Remove the deleted recording from browser history as well.
      router.replace("/files");
    } catch {
      setActionError("Could not delete this recording. Please try again.");
    } finally {
      deleting.current = false;
      setSaving(false);
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#111215" }}>
      <ScrollView
        className="w-full max-w-[440px] flex-1 self-center"
        contentContainerStyle={{ paddingBottom: 32 }}
        keyboardShouldPersistTaps="handled"
      >
        <Header search={search} onSearchChange={setSearch} />
        <View className="mx-4 mb-2 flex-row items-center gap-2">
          <Pressable
            onPress={goBack}
            accessibilityRole="button"
            accessibilityLabel="Back to recordings"
            className="min-h-11 justify-center"
          >
            <Text className="text-[11px] tracking-[1px] text-[#aaa6d3]">
              ‹ TRANSCRIPTS
            </Text>
          </Pressable>
          <Text
            numberOfLines={1}
            className="flex-1 text-[11px] tracking-[1px] text-[#9393a6]"
          >
            / {lesson?.title.toUpperCase() ?? "RECORDING"}
          </Text>
        </View>
        {loading ? (
          <ActivityIndicator
            accessibilityLabel="Loading recording"
            color="#bcb7ff"
            className="my-10"
          />
        ) : loadError || !lesson ? (
          <View className="mx-4 rounded-xl border border-[#292a30] p-6">
            <Text
              accessibilityRole={loadError ? "alert" : undefined}
              className="text-sm text-[#a2a2b3]"
            >
              {loadError || "This recording could not be found."}
            </Text>
            {!!loadError && (
              <Pressable
                onPress={loadRecording}
                accessibilityRole="button"
                className="mt-3 min-h-11 justify-center"
              >
                <Text className="text-sm text-[#c5c4ff]">Try again</Text>
              </Pressable>
            )}
          </View>
        ) : (
          <RecordingDetails
            lesson={lesson}
            folder={folder}
            search={search}
            onExport={exportTranscript}
            onShare={shareTranscript}
            onDelete={() => {
              setActionError("");
              setConfirmDelete(true);
            }}
          />
        )}
        {!!actionError && !confirmDelete && (
          <Text
            accessibilityRole="alert"
            className="mx-4 mt-4 text-sm text-[#f59b9b]"
          >
            {actionError}
          </Text>
        )}
      </ScrollView>
      <View className="w-full max-w-[440px] self-center border-t border-[#292a30] px-4 py-3">
        <Pressable
          onPress={goBack}
          accessibilityRole="button"
          className="min-h-12 items-center justify-center rounded-xl border border-[#39364f] bg-[#22212e] px-4 active:opacity-70"
        >
          <Text className="text-sm font-semibold text-[#c5c4ff]">‹ Back to recordings</Text>
        </Pressable>
      </View>
      <DeleteRecordingDialog
        lesson={confirmDelete ? lesson : null}
        saving={saving}
        error={actionError}
        onCancel={() => {
          if (!deleting.current) setConfirmDelete(false);
        }}
        onConfirm={deleteRecording}
      />
    </SafeAreaView>
  );
}
