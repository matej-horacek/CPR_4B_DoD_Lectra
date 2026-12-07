import { resolveRecordingFile } from "@/utils/StoreFile";
import { useEffect, useState } from "react";

type ResolvedSource = {
  path: string;
  source: { uri: string } | null;
  error: string | null;
};

export function useRecordingSource(path: string) {
  const [result, setResult] = useState<ResolvedSource | null>(null);
  useEffect(() => {
    let active = true;
    let release: (() => void) | undefined;
    resolveRecordingFile(path)
      .then((file) => {
        if (!active) {
          file.release();
          return;
        }
        release = file.release;
        setResult({ path, source: { uri: file.uri }, error: null });
      })
      .catch((cause) => {
        if (active)
          setResult({
            path,
            source: null,
            error:
              cause instanceof Error
                ? cause.message
                : "Could not load this recording.",
          });
      });
    return () => {
      active = false;
      release?.();
    };
  }, [path]);
  return result?.path === path ? result : { path, source: null, error: null };
}
