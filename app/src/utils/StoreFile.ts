import { Directory, File, Paths } from "expo-file-system";
import { Platform } from "react-native";

const RECORDINGS_FOLDER = "recordings";
const TRANSCRIPTIONS_FOLDER = "transcriptions";

export const saveRecording = async (uri: string) => {
	if (Platform.OS === "web") {
		return uri;
	}

	const recordingsFolder = new Directory(Paths.document, RECORDINGS_FOLDER);
	recordingsFolder.create({intermediates: true, idempotent: true});

	const fileName = `recording-${Date.now()}.m4a`;
	new File(uri).move(new File(recordingsFolder, fileName));

	return `${RECORDINGS_FOLDER}/${fileName}`;
};

export const getRecordingFile = (path: string) => {
	if (Platform.OS === "web") {
		return {uri: path};
	}

	const fileName = path.replace(/^recordings\//, "");
	let file = undefined;
	try {
		file = new File(Paths.document, RECORDINGS_FOLDER, fileName);
	} catch {
		console.log("File doesnt exist");
	}
	return file;
};

export const saveTranscriptionFile = async (text: string, recordingId: number): Promise<string> => {
	const fileName = `transcription-${recordingId}-${Date.now()}.txt`;
	if (Platform.OS === "web") {
		return URL.createObjectURL(new Blob([text], {type: "text/plain"}));
	}

	const transcriptionsFolder = new Directory(Paths.document, TRANSCRIPTIONS_FOLDER);
	transcriptionsFolder.create({intermediates: true, idempotent: true});

	const file = new File(transcriptionsFolder, fileName);
	file.create();
	await file.write(text);

	return `${TRANSCRIPTIONS_FOLDER}/${fileName}`;
};

export const createRecordingName = () => `recording-${Date.now()}`;
