import { useState } from "react";
import {
	KeyboardAvoidingView,
	Platform,
	Pressable,
	ScrollView,
	Text,
	TextInput,
	View,
} from "react-native";

type AuthFormProps = {
	title: string;
	description: string;
	submitLabel: string;
	pendingLabel: string;
	isSubmitting: boolean;
	error?: string;
	passwordAutoComplete: "current-password" | "new-password";
	onSubmit: (email: string, password: string) => Promise<void>;
	footerPrompt: string;
	footerAction: string;
	onFooterAction: () => void;
};

export function AuthForm({
	title,
	description,
	submitLabel,
	pendingLabel,
	isSubmitting,
	error,
	passwordAutoComplete,
	onSubmit,
	footerPrompt,
	footerAction,
	onFooterAction,
}: AuthFormProps) {
	const [email, setEmail] = useState("");
	const [password, setPassword] = useState("");
	const [requestError, setRequestError] = useState<string | null>(null);
	const canSubmit = email.trim().length > 0 && password.length > 0 && !isSubmitting;

	const submit = async () => {
		setRequestError(null);
		try {
			await onSubmit(email.trim(), password);
		} catch (submitError: unknown) {
			setRequestError(
				submitError instanceof Error ? submitError.message : "The request failed."
			);
		}
	};

	return (
		<KeyboardAvoidingView
			className="flex-1 bg-[#111215]"
			behavior={Platform.OS === "ios" ? "padding" : "height"}
		>
			<ScrollView
				contentContainerClassName="grow justify-center px-6 py-10"
				keyboardShouldPersistTaps="handled"
			>
				<View className="w-full max-w-[420px] self-center">
					<Text className="text-[28px] font-bold text-[#f5f5f7]">{title}</Text>
					<Text className="mt-2 mb-8 text-[16px] leading-[23px] text-[#b1b2b9]">
						{description}
					</Text>

					<View className="mb-5">
						<Text className="mb-2 text-[14px] font-semibold text-[#f5f5f7]">
							Email
						</Text>
						<TextInput
							accessibilityLabel="Email"
							autoCapitalize="none"
							autoComplete="email"
							autoCorrect={false}
							keyboardType="email-address"
							onChangeText={(value) => {
								setEmail(value);
								setRequestError(null);
							}}
							placeholder="you@example.com"
							placeholderTextColor="#85868e"
							returnKeyType="next"
							className="min-h-[54px] rounded-xl border border-[#383941] bg-[#1b1c21] px-4 text-[16px] text-[#f5f5f7]"
							value={email}
						/>
					</View>

					<View className="mb-5">
						<Text className="mb-2 text-[14px] font-semibold text-[#f5f5f7]">
							Password
						</Text>
						<TextInput
							accessibilityLabel="Password"
							autoCapitalize="none"
							autoComplete={passwordAutoComplete}
							onChangeText={(value) => {
								setPassword(value);
								setRequestError(null);
							}}
							onSubmitEditing={() => {
								if (canSubmit) void submit();
							}}
							placeholder="Enter your password"
							placeholderTextColor="#85868e"
							returnKeyType="go"
							secureTextEntry
							className="min-h-[54px] rounded-xl border border-[#383941] bg-[#1b1c21] px-4 text-[16px] text-[#f5f5f7]"
							value={password}
						/>
					</View>

					{(requestError ?? error) ? (
						<Text
							accessibilityLiveRegion="polite"
							className="mb-4 text-[14px] leading-5 text-[#ff8e8e]"
						>
							{requestError ?? error}
						</Text>
					) : null}

					<Pressable
						accessibilityRole="button"
						disabled={!canSubmit}
						onPress={() => void submit()}
						className="mt-1 min-h-[54px] items-center justify-center rounded-xl bg-[#f5f5f7] active:opacity-80 disabled:opacity-50"
					>
						<Text className="text-[16px] font-bold text-[#111215]">
							{isSubmitting ? pendingLabel : submitLabel}
						</Text>
					</Pressable>

					<View className="mt-7 min-h-11 flex-row items-center justify-center">
						<Text className="mr-1.5 text-[14px] text-[#b1b2b9]">
							{footerPrompt}
						</Text>
						<Pressable
							accessibilityRole="button"
							disabled={isSubmitting}
							hitSlop={8}
							onPress={onFooterAction}
							className="min-h-11 justify-center disabled:opacity-50"
						>
							<Text className="text-[14px] font-bold text-[#f5f5f7] underline">
								{footerAction}
							</Text>
						</Pressable>
					</View>
				</View>
			</ScrollView>
		</KeyboardAvoidingView>
	);
}
