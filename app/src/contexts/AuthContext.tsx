import { useAuthenticationService } from "@/services/useAuthenticationService";
import {
    createContext,
    type PropsWithChildren,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useState,
} from "react";

type AuthContextValue = {
	session: string | null;
	isLoading: boolean;
	initializationError: Error | null;
	login: (email: string, password: string) => Promise<string | undefined>;
	register: (email: string, password: string) => Promise<string | undefined>;
	logout: () => Promise<void>;
	loginError: string | undefined;
	registrationError: string | undefined;
	isLogining: boolean;
	isRegistering: boolean;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({children}: PropsWithChildren) {
	const authentication = useAuthenticationService();
	const {login, register, logout, tryActiveLogin} = authentication;
	const [session, setSession] = useState<string | null>(null);
	const [isLoading, setIsLoading] = useState(true);
	const [initializationError, setInitializationError] = useState<Error | null>(null);

	useEffect(() => {
		let isMounted = true;

		void tryActiveLogin()
			.then((token) => {
				if (isMounted) {
					setSession(token ?? null);
					setIsLoading(false);
				}
			})
			.catch((error: unknown) => {
				if (isMounted) {
					setInitializationError(
						error instanceof Error ? error : new Error(String(error))
					);
					setIsLoading(false);
				}
			});

		return () => {
			isMounted = false;
		};
	}, [tryActiveLogin]);

	const loginCallback = useCallback(
		async (email: string, password: string) => {
			const token = await login(email, password);
			setSession(token ?? null);
			return token;
		},
		[login]
	);

	const registerCallback = useCallback(
		async (email: string, password: string) => {
			const token = await register(email, password);
			setSession(token ?? null);
			return token;
		},
		[register]
	);

	const logoutCallback = useCallback(async () => {
		await logout();
		setSession(null);
	}, [logout]);

	const value = useMemo<AuthContextValue>(
		() => ({
			session,
			isLoading,
			initializationError,
			login: loginCallback,
			register: registerCallback,
			logout: logoutCallback,
			loginError: authentication.authError,
			registrationError: authentication.registrationError,
			isLogining: authentication.isLogining,
			isRegistering: authentication.isRegistering,
		}),
		[
			session,
			isLoading,
			initializationError,
			loginCallback,
			registerCallback,
			logoutCallback,
			authentication.authError,
			authentication.registrationError,
			authentication.isLogining,
			authentication.isRegistering,
		]
	);

	return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
	const context = useContext(AuthContext);
	if (context == null) {
		throw new Error("useAuth must be used within an AuthProvider");
	}
	return context;
}
