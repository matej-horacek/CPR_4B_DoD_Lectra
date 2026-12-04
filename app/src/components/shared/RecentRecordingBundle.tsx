import TranscriptionStatus from "@/enum/RecordingStatus";
import { Recording } from "@/models/Recording";
import { Text, View } from "react-native";
import { RecentRecording } from "./RecentRecording";

interface RecentRecordingBundleProps {
  title: string;
  recordings: Recording[];
}

export const RecentRecordingBundle = ({
  title,
  recordings,
}: RecentRecordingBundleProps) => {
  return (
    <View className="w-full">
      <Text className="mb-2 self-start text-xs font-semibold tracking-wider text-violet-300">
        {title.toUpperCase()}
      </Text>
      <View className="gap-3">
        {recordings.map((recording, index) => (
          <RecentRecording
            key={recording.id ?? `${recording.recordingName}-${index}`}
            transcriptionState={TranscriptionStatus.NotProcessed}
            folder={null}
            length={recording.length}
            recording={recording}
          />
        ))}
      </View>
    </View>
  );
};
