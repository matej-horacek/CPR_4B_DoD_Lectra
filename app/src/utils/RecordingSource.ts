// Turns a stored recording path into a URI the audio player can load.
import { File } from "expo-file-system";
import { Platform } from "react-native";
import { getRecordingFile } from "./StoreFile";

/** A playable URI for a stored recording, or null when it isn't on this device anymore. */
export async function resolveRecordingUri(path: string): Promise<string | null> {
	if (Platform.OS !== "web") {
		const file = getRecordingFile(path);
		if (!file || (file instanceof File && !file.exists)) return null;
		return file.uri;
	}

	// In the browser the stored path is a temporary blob: link, which stops working
	// after a reload, so check that it still has audio behind it.
	try {
		const response = await fetch(path);
		if (!response.ok) return null;
		const blob = await response.blob();
		return blob.size > 0 ? path : null;
	} catch {
		return null;
	}
}
