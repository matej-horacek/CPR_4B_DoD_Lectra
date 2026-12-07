import { Directory, File, Paths } from "expo-file-system";
import { Platform } from "react-native";
import {
  deleteBrowserRecording,
  resolveBrowserRecording,
  saveBrowserRecording,
} from "./BrowserRecordingStore";

const RECORDINGS_FOLDER = "recordings";

export const saveRecording = async (uri: string) => {
  if (Platform.OS === "web") {
    return saveBrowserRecording(uri);
  }

  const recordingsFolder = new Directory(Paths.document, RECORDINGS_FOLDER);
  recordingsFolder.create({ intermediates: true, idempotent: true });

  const fileName = `recording-${Date.now()}.m4a`;
  new File(uri).move(new File(recordingsFolder, fileName));

  return `${RECORDINGS_FOLDER}/${fileName}`;
};

export const getRecordingFile = (path: string) => {
  if (Platform.OS === "web") {
    return { uri: path };
  }

  const fileName = path.replace(/^recordings\//, "");
  return new File(Paths.document, RECORDINGS_FOLDER, fileName);
};

export const createRecordingName = () => `recording-${Date.now()}`;

/** Resolve stored browser bytes to a temporary playback URL owned by the caller. */
export const resolveRecordingFile = async (path: string) => {
  if (Platform.OS === "web") return resolveBrowserRecording(path);
  return { uri: getRecordingFile(path).uri, release: () => {} };
};

export const deleteRecordingFile = async (path: string) => {
  if (Platform.OS === "web") await deleteBrowserRecording(path);
};
