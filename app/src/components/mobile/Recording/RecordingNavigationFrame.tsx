import { RecentsSection } from "@/components/mobile/Recording/RecentsSection";
import { Recording } from "@/models/Recording";
import { AntDesign } from "@expo/vector-icons";
import { useState } from "react";
import {
    NativeScrollEvent,
    NativeSyntheticEvent,
    ScrollView,
    Text,
    View,
    useWindowDimensions,
} from "react-native";

interface RecordingNavigationFrameProps {
  recordingStatus: boolean;
  toggleRecording: () => {};
  recordings: Recording[];
}

export const RecordingNavigationFrame = ({
  recordingStatus,
  toggleRecording,
  recordings,
}: RecordingNavigationFrameProps) => {
  const {height} = useWindowDimensions();
  const [showRecents, setShowRecents] = useState(false);

  const handleScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    setShowRecents(event.nativeEvent.contentOffset.y >= height / 2);
  };

  return (
    <View
      className="relative w-full flex-1 overflow-hidden bg-[#100e18]"
      style={{height}}
    >
      <ScrollView
        className="flex-1"
        nestedScrollEnabled
        snapToInterval={height}
        snapToAlignment="start"
        decelerationRate="fast"
        disableIntervalMomentum
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={handleScroll}
      >
        <View className="w-full" style={{height}}>
          {/* <RecordingSection
            recordingStatus={recordingStatus}
            onToggleRecording={toggleRecording}
          /> */}
          <View className="bg-white"></View>
        </View>
        <View className="w-full" style={{height}}>
          <RecentsSection recordings={recordings} />
        </View>
      </ScrollView>
      <View
        pointerEvents="none"
        className={`absolute left-0 right-0 items-center ${
          showRecents ? "top-5" : "bottom-5"
        }`}
      >
        <View className="flex-row items-center gap-2 rounded-full bg-[#211b31]/90 px-4 py-2">
          <AntDesign
            name={showRecents ? "down" : "up"}
            color="#c4b5fd"
            size={16}
          />
          <Text className="text-sm font-semibold text-violet-200">
            {showRecents ?
              "Swipe down to record"
            : "Swipe up to view recent recordings"}
          </Text>
        </View>
      </View>
    </View>
  );
};
