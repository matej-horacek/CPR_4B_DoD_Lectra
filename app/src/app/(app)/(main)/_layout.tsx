import { Tabs } from "expo-router";

export default function AppTabsLayout() {
	return (
		<Tabs
			backBehavior="initialRoute"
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
			<Tabs.Screen
				name="index"
				options={{title: "Record"}}
			/>
			<Tabs.Screen
				name="files"
				options={{title: "Recorded files"}}
			/>
		</Tabs>
	);
}
