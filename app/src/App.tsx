import "@/assets/css/main.css";
import { SQLiteProvider } from "expo-sqlite";
import { Suspense, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { Folders, type Folder } from "./components/Folders";
import { Header } from "./components/Header";
import Lectra from "./Lectra";
import { Database } from "./models/DB/Database";

// Sample content for the folder preview; replace with saved folders.
const previewFolders: Folder[] = [
  {
    id: "interviews",
    name: "Interviews",
    fileCount: 14,
    duration: "6.2 hrs",
    color: "#c4bdff",
    iconBackground: "#252338",
  },
  {
    id: "standups",
    name: "Weekly Standups",
    fileCount: 8,
    duration: "2.4 hrs",
    color: "#f5be37",
    iconBackground: "#302a1d",
  },
  {
    id: "clients",
    name: "Client Calls",
    fileCount: 4,
    duration: "3.1 hrs",
    color: "#23d6af",
    iconBackground: "#19302e",
  },
  {
    id: "notes",
    name: "Quick Notes",
    fileCount: 12,
    duration: "45 mins",
    color: "#d4adff",
    iconBackground: "#2c2239",
  },
];

export default function App() {
  const [database, setDatabase] = useState<Database>();

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Header />
      <Folders folders={previewFolders} />
      <View style={styles.recorder}>
        <Suspense fallback={<Text>Loading database...</Text>}>
          <SQLiteProvider
            databaseName="lectra.db"
            onInit={async (db) => {
              const initializedDatabase = new Database(db);
              await initializedDatabase.initialize();
              setDatabase(initializedDatabase);
            }}
          >
            {database == null ?
              <Text>Loading database...</Text>
            : <Lectra database={database} />}
          </SQLiteProvider>
        </Suspense>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {flex: 1, backgroundColor: "#111215"},
  content: {paddingTop: 48, paddingBottom: 32},
  recorder: {
    marginTop: 24,
    marginHorizontal: 16,
    padding: 16,
    borderRadius: 12,
    backgroundColor: "#ffffff",
  },
});
