import ViewCaptures from "@/pages/ViewCaptures";
import { ScrollView } from "react-native";

export default function FilesScreen() {
  return (
    <ScrollView contentContainerClassName="grow bg-white">
      <ViewCaptures />
    </ScrollView>
  );
}
