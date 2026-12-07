import "@/assets/css/main.css";
import { Database } from "@/models/DB/Database";
import { Tabs } from "expo-router";
import { SQLiteProvider } from "expo-sqlite";
import { StatusBar } from "expo-status-bar";

export { ErrorBoundary } from "expo-router";

export default function Layout() {
  return (
    <SQLiteProvider
      databaseName="lectra.db"
      onInit={async (sqlite) => {
        await new Database(sqlite).initialize();
      }}
    >
      <StatusBar style="light" />
      <Tabs
        backBehavior="history"
        screenOptions={{
          headerStyle: {backgroundColor: "#111215"},
          headerTintColor: "#f5f5f7",
          headerShadowVisible: false,
          sceneStyle: {backgroundColor: "#111215"},
          tabBarStyle: {backgroundColor: "#18191d", borderTopColor: "#303136"},
          tabBarActiveTintColor: "#ffffff",
          tabBarInactiveTintColor: "#98999f",
          tabBarIcon: () => null,
          tabBarIconStyle: {display: "none"},
          tabBarLabelStyle: {fontSize: 14, fontWeight: "600"},
          tabBarItemStyle: {paddingVertical: 10},
        }}
      >
        <Tabs.Screen name="index" options={{title: "Record"}} />
        <Tabs.Screen name="files" options={{title: "Recorded files"}} />
        <Tabs.Screen name="recordings/[id]" options={{title: "Transcript", headerShown: false, tabBarButton: () => null, tabBarItemStyle: {display: "none"}, tabBarStyle: {display: "none"}}} />
      </Tabs>
    </SQLiteProvider>
  );
}
