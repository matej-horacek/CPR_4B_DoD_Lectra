import ViewCaptures from "@/pages/ViewCaptures";
import { ScrollView } from "react-native";

export const FilesScreen = () => {
  return (
    <ScrollView contentContainerClassName="grow bg-white">
      <ViewCaptures />
    </ScrollView>
  );
};
