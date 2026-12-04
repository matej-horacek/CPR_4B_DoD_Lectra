import App from "@/App";
import { Tabs } from "expo-router";
import { StatusBar } from "expo-status-bar";

export { ErrorBoundary } from "expo-router";

export const unstable_settings = { anchor: "index" };

export default function Layout() {
  return (
    <App>
      <StatusBar style="light" />
      <Tabs backBehavior="initialRoute" screenOptions={{
        headerStyle: { backgroundColor: "#111215" },
        headerTintColor: "#f5f5f7",
        headerShadowVisible: false,
        sceneStyle: { backgroundColor: "#111215" },
        tabBarStyle: { backgroundColor: "#18191d", borderTopColor: "#303136" },
        tabBarActiveTintColor: "#ffffff",
        tabBarInactiveTintColor: "#98999f",
        tabBarIcon: () => null,
        tabBarIconStyle: { display: "none" },
        tabBarLabelStyle: { fontSize: 14, fontWeight: "600" },
        tabBarItemStyle: { paddingVertical: 10 },
      }}>
        <Tabs.Screen name="index" options={{ title: "Record" }} />
        <Tabs.Screen name="files" options={{ title: "Recorded files" }} />
      </Tabs>
    </App>
  );
}
