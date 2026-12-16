import { useMutation } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { publicApi, setApiAccessToken } from "../../api/axios";
import { useDatabase } from "../../hooks/useDatabase";

type CreatedUser = {
	id: number;
	email: string;
	role: number;
	createdAt: string;
};

type AuthSuccessResponse = {
	accessToken: string;
	expiresAt: string;
	user: CreatedUser;
};

type AuthFailResponse = {
	type: string;
	title: string;
	status: number;
	detail: string;
	traceId: string;
};

type AuthBody = {
	email: string;
	password: string;
};

const authEndpoint = process.env.EXPO_PUBLIC_ENDPNT_AUTH ?? "";
const registerEndpoint = process.env.EXPO_PUBLIC_ENDPNT_AUTH_REGISTER ?? "";
const loginEndpoint = process.env.EXPO_PUBLIC_ENDPNT_AUTH_LOGIN ?? "";

export function useAuthenticationService() {
	const database = useDatabase();
	const [bearerToken, setBearerToken] = useState<string | undefined>();
	const [loginError, setLoginError] = useState<string | undefined>();
	// const [hasActiveSession, setHasActiveSession] = useState<boolean>(false);
	const [registrationError, setRegistrationError] = useState<string | undefined>(undefined);

	const registerUser = async (
		body: AuthBody
	): Promise<AuthSuccessResponse | AuthFailResponse> => {
		const response = await publicApi.post<AuthSuccessResponse | AuthFailResponse>(
			authEndpoint + registerEndpoint,
			body
		);

		if (response.status >= 500) {
			throw new Error("Malfuntioning API");
		}

		if (response == null) {
			throw new Error("Api fetch failed");
		}

		const data = response.data as AuthSuccessResponse;

		if (data?.accessToken == null) {
			return response.data as AuthFailResponse;
		}

		return data;
	};

	const loginUser = async (body: AuthBody): Promise<AuthSuccessResponse | AuthFailResponse> => {
		let response;
		try {
			console.log(process.env.EXPO_PUBLIC_BASE_URL);
			response = await publicApi.post<AuthSuccessResponse | AuthFailResponse>(
				authEndpoint + loginEndpoint,
				body
			);
		} catch (e) {
			console.log(e);
			throw new Error("Failed");
		}

		if (response.status >= 500) {
			throw new Error("Malfuntioning API");
		}

		if (response == null) {
			throw new Error("Api fetch failed");
		}

		const data = response.data as AuthSuccessResponse;

		if (data?.accessToken == null) {
			return response.data as AuthFailResponse;
		}

		return data;
	};

	const registrationMutation = useMutation({
		mutationFn: registerUser,
	});
	const registerMutate = registrationMutation.mutateAsync;

	const loginMutation = useMutation({
		mutationFn: loginUser,
	});
	const loginMutate = loginMutation.mutateAsync;

	const register = useCallback(
		async (email: string, password: string) => {
			setRegistrationError(undefined);
			setBearerToken(undefined);
			setApiAccessToken(null);
			await database.deactivateAllUserSessions();
			const res = await registerMutate({email, password});

			if ((res as AuthSuccessResponse).accessToken == null) {
				setRegistrationError((res as AuthFailResponse).title);
				return undefined;
			}

			const data = res as AuthSuccessResponse;

			await database.createSession(data.user.id, data.expiresAt, data.accessToken);
			setBearerToken(data.accessToken);
			setApiAccessToken(data.accessToken);
			return data.accessToken;
		},
		[database, registerMutate]
	);

	const login = useCallback(
		async (email: string, password: string) => {
			setLoginError(undefined);
			setBearerToken(undefined);
			setApiAccessToken(null);
			await database.deactivateAllUserSessions();
			const res = await loginMutate({email, password});
			console.log("nope");
			if ((res as AuthSuccessResponse).accessToken == null) {
				setLoginError((res as AuthFailResponse).title);
				return undefined;
			}

			const data = res as AuthSuccessResponse;
			if (!(await database.userExists(data.user.id))) {
				await database.createUser(data.user);
			}
			await database.createSession(data.user.id, data.expiresAt, data.accessToken);

			setBearerToken(data.accessToken);
			setApiAccessToken(data.accessToken);
			return data.accessToken;
		},
		[database, loginMutate]
	);

	const tryActiveLogin = useCallback(async () => {
		const session = await database.getFirstActiveSession();
		const token = session?.accessToken;
		setBearerToken(token);
		setApiAccessToken(token ?? null);
		return token;
	}, [database]);

	const logout = useCallback(async () => {
		setLoginError(undefined);
		setBearerToken(undefined);
		await database.deactivateAllUserSessions();
		setApiAccessToken(null);
	}, [database]);

	return {
		register,
		isRegistering: registrationMutation.isPending,
		registrationError: registrationError,

		login,
		isLogining: loginMutation.isPending,
		authError: loginError,

		tryActiveLogin,
		logout,

		bearerToken: bearerToken,
	};
}
