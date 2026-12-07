const CACHE_NAME = "lectra-recordings-v1";
const RECORDING_PREFIX = "browser-recordings/";

function recordingKey(path: string) {
  return new URL(path, `${window.location.origin}/`).href;
}

/** Store the audio bytes; a recorder's blob URL only lasts for its document. */
export async function saveBrowserRecording(uri: string): Promise<string> {
  if (typeof caches === "undefined") {
    throw new Error("Persistent audio storage is unavailable in this browser.");
  }
  const response = await fetch(uri);
  if (!response.ok) throw new Error("Could not read the recorded audio.");
  const blob = await response.blob();
  if (!blob.size) throw new Error("The recording contains no audio.");
  const path = `${RECORDING_PREFIX}${crypto.randomUUID()}`;
  const cache = await caches.open(CACHE_NAME);
  await cache.put(
    recordingKey(path),
    new Response(blob, {
      headers: { "Content-Type": blob.type || "application/octet-stream" },
    }),
  );
  return path;
}

export async function resolveBrowserRecording(path: string) {
  if (!path.startsWith(RECORDING_PREFIX)) {
    // Older recordings can still play while their original document is alive.
    if (path.startsWith("blob:")) {
      try {
        const response = await fetch(path);
        if (!response.ok) throw new Error("Missing audio");
      } catch {
        throw new Error(
          "This older recording expired after a page reload. Please record it again.",
        );
      }
    }
    return { uri: path, release: () => {} };
  }
  const cache = await caches.open(CACHE_NAME);
  const response = await cache.match(recordingKey(path));
  if (!response)
    throw new Error(
      "The audio for this recording is no longer stored in this browser.",
    );
  const uri = URL.createObjectURL(await response.blob());
  return { uri, release: () => URL.revokeObjectURL(uri) };
}

export async function deleteBrowserRecording(path: string) {
  if (!path.startsWith(RECORDING_PREFIX)) return;
  const cache = await caches.open(CACHE_NAME);
  await cache.delete(recordingKey(path));
}
