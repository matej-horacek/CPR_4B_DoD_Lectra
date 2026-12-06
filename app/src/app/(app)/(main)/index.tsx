import { RecordingPage } from "@/pages/RecordingPage";
import { ScrollView } from "react-native";

export default function RecordScreen() {
  return (
    <ScrollView contentContainerClassName="grow bg-white">
      <RecordingPage />
    </ScrollView>
  );
}
