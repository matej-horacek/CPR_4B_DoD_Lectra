import { useRouter } from "expo-router";
import { AuthForm } from "@/components/AuthForm";
import { useAuth } from "@/contexts/AuthContext";

export function RegisterPage() {
	const router = useRouter();
	const { register, registrationError, isRegistering } = useAuth();

	return (
		<AuthForm
			title="Create your account"
			description="Register with your email address and a password."
			submitLabel="Create account"
			pendingLabel="Creating account..."
			isSubmitting={isRegistering}
			error={registrationError}
			passwordAutoComplete="new-password"
			onSubmit={async (email, password) => {
				await register(email, password);
			}}
			footerPrompt="Already have an account?"
			footerAction="Sign in"
			onFooterAction={() => router.push("/login")}
		/>
	);
}
