import { useDatabase } from "@/App";
import { RecordingPage } from "@/pages/RecordingPage";
import { ScrollView } from "react-native";

export default function RecordScreen() {
  const database = useDatabase();
  return (
    <ScrollView contentContainerClassName="grow bg-white">
      <RecordingPage database={database} />
    </ScrollView>
  );
}
