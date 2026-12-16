import { Stack } from "expo-router";

export default function AppStackLayout() {
	return (
		<Stack
			screenOptions={{
				headerStyle: {backgroundColor: "#111215"},
				headerTintColor: "#f5f5f7",
				headerShadowVisible: false,
				contentStyle: {
					backgroundColor: "#111215",
				},
			}}
		>
			<Stack.Screen
				name="(main)"
				options={{headerShown: false}}
			/>
			<Stack.Screen
				name="recents"
				options={{
					contentStyle: {
						backgroundColor: "#111215",
					},
				}}
			/>
		</Stack>
	);
}
