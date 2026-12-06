import { AuthForm } from "@/components/AuthForm";
import { useAuth } from "@/contexts/AuthContext";
import { useRouter } from "expo-router";

export function LoginPage() {
	const router = useRouter();
	const {login, loginError, isLogining} = useAuth();

	return (
		<AuthForm
			title="Welcome back"
			description="Sign in to continue to Lectra."
			submitLabel="Sign in"
			pendingLabel="Signing in..."
			isSubmitting={isLogining}
			error={loginError}
			passwordAutoComplete="current-password"
			onSubmit={async (email, password) => {
				const token = await login(email, password);

				if (token) router.push("/(app)");
			}}
			footerPrompt="New to Lectra?"
			footerAction="Create an account"
			onFooterAction={() => router.push("/register")}
		/>
	);
}
