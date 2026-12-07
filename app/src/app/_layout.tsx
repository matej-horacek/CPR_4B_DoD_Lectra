import "@/assets/css/main.css";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { Database } from "@/models/DB/Database";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Stack } from "expo-router";
import { SQLiteProvider } from "expo-sqlite";
import { StatusBar } from "expo-status-bar";
import { Text, View } from "react-native";

export { ErrorBoundary } from "expo-router";

const queryClient = new QueryClient();

export default function Layout() {
	return (
		<SQLiteProvider
			databaseName="lectra.db"
			// onInit={async (sqlite) => {
			// 	const tables = await sqlite.getAllAsync<{name: string}>(
			// 		"SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"
			// 	);
			// 	await sqlite.execAsync("PRAGMA foreign_keys = OFF;");
			// 	for (const t of tables) {
			// 		await sqlite.execAsync(`DROP TABLE IF EXISTS "${t.name}";`);
			// 	}
			// 	await sqlite.execAsync("PRAGMA foreign_keys = ON;");
			// 	await new Database(sqlite).initialize();
			// }}
			onInit={async (sqlite) => {
				await new Database(sqlite).initialize();
			}}
		>
			<QueryClientProvider client={queryClient}>
				<AuthProvider>
					<StatusBar style="light" />
					<RootNavigator />
				</AuthProvider>
			</QueryClientProvider>
		</SQLiteProvider>
	);
}

function RootNavigator() {
	const {session, isLoading, initializationError} = useAuth();

	if (initializationError) {
		return (
			<View
				style={{flex: 1, justifyContent: "center", padding: 24, backgroundColor: "#111215"}}
			>
				<Text style={{color: "#f5f5f7"}}>
					Could not restore your session: {initializationError.message}
				</Text>
			</View>
		);
	}

	if (isLoading) {
		return (
			<View
				style={{
					flex: 1,
					justifyContent: "center",
					alignItems: "center",
					backgroundColor: "#111215",
				}}
			>
				<Text style={{color: "#f5f5f7"}}>Loading your session...</Text>
			</View>
		);
	}

	return (
		<Stack
			screenOptions={{
				contentStyle: {
					backgroundColor: "#111215",
				},
			}}
		>
			<Stack.Protected guard={!session}>
				<Stack.Screen
					name="login"
					options={{headerShown: false}}
				/>
				<Stack.Screen
					name="register"
					options={{headerShown: false}}
				/>
				<Stack.Screen
					name="subject"
					options={{headerShown: false}}
				/>
			</Stack.Protected>
			<Stack.Protected guard={!!session}>
				<Stack.Screen
					name="(app)"
					options={{headerShown: false}}
				/>
			</Stack.Protected>
		</Stack>
	);
}
