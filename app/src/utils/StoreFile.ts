import { Directory, File, Paths } from "expo-file-system";
import { Platform } from "react-native";

const RECORDINGS_FOLDER = "recordings";

export const saveRecording = async (uri: string) => {
  if (Platform.OS === "web") {
    return uri;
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
