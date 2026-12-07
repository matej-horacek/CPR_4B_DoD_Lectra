import "@/assets/css/main.css";
import { Folders } from "@/components/Folders";
import { Header } from "@/components/Header";
import { CreateFolderOverlay } from "@/components/mobile/SelectFolder/CreateFolderOverlay";
import {
  RecordingCard,
  recordingStatus,
} from "@/components/recordedItems/RecordingCard";
import { DeleteRecordingDialog } from "@/components/recordedItems/DeleteRecordingDialog";
import { ProcessingRecordings } from "@/components/recordedItems/ProcessingRecordings";
import { LessonDetail } from "@/models/DB/Database";
import { router } from "expo-router";
import { useMemo, useRef, useState } from "react";
import { FlatList, Pressable, Share, Text, View } from "react-native";
import { useRecordedItems } from "../../hooks/useRecordedItems";

export default function ViewCaptures() {
  const {
    database,
    folders,
    lessons,
    loading,
    error: loadError,
    folderError,
    refresh,
  } = useRecordedItems();
  const [search, setSearch] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [folderId, setFolderId] = useState<string | null>(null);
  const [oldestFirst, setOldestFirst] = useState(false);
  const [deleting, setDeleting] = useState<LessonDetail | null>(null);
  const [showCreateFolder, setShowCreateFolder] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const saveInProgress = useRef(false);
  const folderNames = useMemo(
    () => new Map(folders.map((folder) => [Number(folder.id), folder.name])),
    [folders],
  );
  const browsing = showAll || folderId !== null || !!search.trim();
  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return lessons
      .filter(
        (lesson) =>
          (folderId === null || String(lesson.subjectId) === folderId) &&
          (!query ||
            [
              lesson.title,
              lesson.transcription?.text,
              folderNames.get(lesson.subjectId ?? -1),
            ].some((value) => value?.toLowerCase().includes(query))),
      )
      .sort(
        (a, b) =>
          (oldestFirst ? 1 : -1) *
          (a.recording.createdAt.getTime() - b.recording.createdAt.getTime()),
      );
  }, [lessons, search, folderId, oldestFirst, folderNames]);
  const visible = browsing ? filtered : filtered.slice(0, 3);

  async function createFolder(value: string) {
    if (saveInProgress.current) return;
    const name = value.trim();
    if (!name) {
      setError("Enter a folder name.");
      return;
    }
    saveInProgress.current = true;
    setSaving(true);
    setError("");
    try {
      // Validate against saved folders, including when the overview failed to load.
      const existing = await database.getSubjects();
      if (
        existing.some(
          (folder) => folder.name.toLowerCase() === name.toLowerCase(),
        )
      ) {
        setError("A folder with this name already exists.");
        return;
      }
      await database.createSubject(name, "#c4c5cb");
      setShowCreateFolder(false);
      await refresh();
    } catch (cause) {
      console.error("Failed to create folder:", cause);
      setError("Could not save your folder. Please try again.");
    } finally {
      saveInProgress.current = false;
      setSaving(false);
    }
  }

  async function shareTranscript(lesson: LessonDetail) {
    if (!lesson.transcription?.text) return;
    try {
      await Share.share({
        title: lesson.title,
        message: `${lesson.title}\n\n${lesson.transcription.text}`,
      });
    } catch {
      setError("Could not share this transcript. Please try again.");
    }
  }

  async function deleteRecording() {
    if (!deleting || saveInProgress.current) return;
    saveInProgress.current = true;
    setSaving(true);
    setError("");
    try {
      await database.deleteLesson(deleting.id);
      setDeleting(null);
      await refresh();
    } catch {
      setError("Could not delete this recording. Please try again.");
    } finally {
      saveInProgress.current = false;
      setSaving(false);
    }
  }

  function openRecording(lesson: LessonDetail) {
    router.push({
      pathname: "/recordings/[id]",
      params: { id: String(lesson.id) },
    });
  }

  function resetView() {
    setShowAll(false);
    setFolderId(null);
    setSearch("");
  }

  return (
    <View className="flex-1 bg-[#111215]">
      <FlatList
        data={visible}
        keyExtractor={(lesson) => String(lesson.id)}
        className="w-full max-w-[440px] self-center"
        contentContainerStyle={{ paddingBottom: 32, flexGrow: 1 }}
        keyboardShouldPersistTaps="handled"
        refreshing={loading}
        onRefresh={refresh}
        ListHeaderComponent={
          <>
            <Header search={search} onSearchChange={setSearch} />
            {browsing ? (
              <Pressable
                onPress={resetView}
                accessibilityRole="button"
                className="mx-4 min-h-11 justify-center"
              >
                <Text className="text-[13px] text-[#c5c4ff]">
                  ‹ Back to overview
                </Text>
              </Pressable>
            ) : (
              <>
                <Folders
                  folders={folders}
                  onNewFolder={() => {
                    setError("");
                    setShowCreateFolder(true);
                  }}
                  onFolderPress={(folder) => setFolderId(folder.id)}
                  onViewAllCaptures={() => setShowAll(true)}
                />
                <ProcessingRecordings
                  lessons={lessons.filter(
                    (lesson) => recordingStatus(lesson) === "Processing",
                  )}
                  onOpen={openRecording}
                />
              </>
            )}
            {!!folderError && (
              <Text
                accessibilityRole="alert"
                className="mx-4 mb-4 text-sm text-[#f59b9b]"
              >
                {folderError}
              </Text>
            )}
            {!!loadError && (
              <Text selectable
                accessibilityRole="alert"
                className="mx-4 mb-4 text-sm text-[#f59b9b]"
              >
                {loadError}
              </Text>
            )}
            {!!(loadError || folderError) && (
              <Pressable
                disabled={loading}
                onPress={() => {
                  void refresh();
                }}
                accessibilityRole="button"
                className="mx-4 mb-3 min-h-11 justify-center"
              >
                <Text className="text-sm text-[#c5c4ff]">
                  {loading ? "Retrying…" : "Try again"}
                </Text>
              </Pressable>
            )}
            {!!error && !showCreateFolder && !deleting && (
              <Text
                accessibilityRole="alert"
                className="mx-4 mb-4 text-sm text-[#f59b9b]"
              >
                {error}
              </Text>
            )}
            <View className="mx-4 mb-2 flex-row items-center justify-between gap-2">
              <Text
                accessibilityRole="header"
                numberOfLines={1}
                className="flex-1 text-xs tracking-[1.5px] text-[#9393a6]"
              >
                {folderId
                  ? folderNames.get(Number(folderId))?.toUpperCase()
                  : browsing
                    ? "ALL TRANSCRIPTS"
                    : "RECENT TRANSCRIPTS"}
              </Text>
              <Pressable
                onPress={() => setOldestFirst((value) => !value)}
                accessibilityRole="button"
                accessibilityLabel={`Sort by date, ${oldestFirst ? "oldest" : "newest"} first`}
                className="min-h-11 justify-center"
              >
                <Text className="text-xs text-[#9393a6]">
                  {oldestFirst ? "↑ Oldest first" : "↓ Date Added"}
                </Text>
              </Pressable>
            </View>
          </>
        }
        renderItem={({ item }) => (
          <RecordingCard
            lesson={item}
            folder={folderNames.get(item.subjectId ?? -1)}
            onOpen={() => openRecording(item)}
            onShare={() => {
              void shareTranscript(item);
            }}
            onDelete={() => {
              setError("");
              setDeleting(item);
            }}
          />
        )}
        ListEmptyComponent={
          <View className="mx-4 rounded-xl border border-[#292a30] px-6 py-10">
            <Text className="text-center text-sm text-[#a2a2b3]">
              {loading
                ? "Loading recordings…"
                : loadError
                  ? "Your recordings could not be loaded. Use Try again above."
                  : search.trim()
                    ? "No recordings match your search."
                    : "No recordings yet. Your saved recordings will appear here."}
            </Text>
          </View>
        }
        ListFooterComponent={
          !browsing && lessons.length > 0 ? (
            <Pressable
              onPress={() => setShowAll(true)}
              accessibilityRole="button"
              className="min-h-11 items-center justify-center"
            >
              <Text className="text-[13px] font-semibold text-[#85858c] underline">
                View all captures
              </Text>
            </Pressable>
          ) : undefined
        }
      />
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
      <DeleteRecordingDialog
        lesson={deleting}
        saving={saving}
        error={error}
        onCancel={() => {
          if (!saveInProgress.current) setDeleting(null);
        }}
        onConfirm={deleteRecording}
      />
    </View>
  );
}
