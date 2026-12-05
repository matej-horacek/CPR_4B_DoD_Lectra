import { LevelMeter } from "@/components/mobile/Recording/LevelMeter";
import { RecordControls } from "@/components/mobile/Recording/RecordControls";
import { SessionClock } from "@/components/mobile/Recording/SessionClock";
import { BAR_COUNT, Waveform } from "@/components/mobile/Recording/Waveform";
import { RecordingService } from "@/services/RecordingService";
import {
  AudioModule,
  RecordingOptions,
  RecordingPresets,
  setAudioModeAsync,
  useAudioRecorder,
} from "expo-audio";
import { useEffect, useState } from "react";
import { Alert, View } from "react-native";
import { useDatabase } from "../../hooks/useDatabase";

const SAMPLE_INTERVAL_MS = 80;

const SILENT_DB = -60;

const LOUDEST_DB = -5;

const recordingOptions: RecordingOptions = {
  ...RecordingPresets.HIGH_QUALITY,
  isMeteringEnabled: true,
};

const createSilentLevels = () => new Array<number>(BAR_COUNT).fill(0);

const decibelsToLevel = (decibels: number | undefined) => {
  if (decibels == null) return 0;

  const level = (decibels - SILENT_DB) / (LOUDEST_DB - SILENT_DB);
  return Math.min(1, Math.max(0, level));
};

const appendLevel = (levels: number[], newestLevel: number) => [
  ...levels.slice(1),
  newestLevel,
];

export const RecordingPage = () => {
  const database = useDatabase();
  const recorder = useAudioRecorder(recordingOptions);
  const [recordingService] = useState(
    () => new RecordingService(database, recorder),
  );

  const [isRecording, setIsRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const [durationMs, setDurationMs] = useState(0);
  const [decibels, setDecibels] = useState<number | null>(null);
  const [levels, setLevels] = useState(createSilentLevels);

  const startRecording = async () => {
    if (busy) return;
    setBusy(true);

    setDurationMs(0);
    setDecibels(null);
    setLevels(createSilentLevels());

    try {
      await recordingService.startRecording();
      setIsRecording(recorder.getStatus().isRecording);
    } catch (error) {
      console.error("Failed to start recording:", error);
      Alert.alert("Unable to start recording");
    } finally {
      setBusy(false);
    }
  };

  const stopRecording = async () => {
    if (busy) return;
    setBusy(true);

    try {
      await recordingService.stopRecording();
    } catch (error) {
      console.error("Failed to stop recording:", error);
      Alert.alert("Unable to save recording");
    } finally {
      setIsRecording(false);
      setBusy(false);
    }
  };

  useEffect(() => {
    let mounted = true;

    const prepareMicrophone = async () => {
      const permission = await AudioModule.requestRecordingPermissionsAsync();
      if (mounted && !permission.granted) {
        Alert.alert("Permission to access microphone was denied");
      }

      await setAudioModeAsync({
        playsInSilentMode: true,
        allowsRecording: true,
        allowsBackgroundRecording: true,
      });
    };

    prepareMicrophone();

    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (!isRecording) return;

    const readRecorderStatus = () => {
      const status = recorder.getStatus();

      setDurationMs(status.durationMillis);
      setDecibels(status.metering ?? null);
      setLevels((current) =>
        appendLevel(current, decibelsToLevel(status.metering)),
      );
    };

    const interval = setInterval(readRecorderStatus, SAMPLE_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [isRecording, recorder]);

  const elapsedMs = isRecording ? durationMs : 0;
  const currentLevel = isRecording ? levels[levels.length - 1] : 0;
  const currentDecibels = isRecording ? decibels : null;

  return (
    <View className="flex-1 bg-[#111215] px-6">
      <View className="flex-[1.2]" />
      <SessionClock elapsedMs={elapsedMs} />

      <View className="flex-[0.9]" />
      <Waveform
        isRecording={isRecording}
        levels={levels}
        elapsedMs={elapsedMs}
      />

      <View className="mt-4">
        <LevelMeter level={currentLevel} decibels={currentDecibels} />
      </View>

      <View className="flex-1" />
      <RecordControls
        isRecording={isRecording}
        disabled={busy}
        onStart={startRecording}
        onStop={stopRecording}
      />
      <View className="flex-[1.4]" />
    </View>
  );
};
