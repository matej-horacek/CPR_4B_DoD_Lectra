import { create } from "axios";

const baseURL = process.env.EXPO_PUBLIC_BASE_URL;
let accessToken: string | null = null;

export function setApiAccessToken(token: string | null) {
	accessToken = token;
}

export const api = create({baseURL});

api.interceptors.request.use((config) => {
	if (!accessToken) {
		throw new Error("Cannot call authenticated API without an access token");
	}

	config.headers.set("Authorization", `Bearer ${accessToken}`);
	return config;
});

export const publicApi = create({baseURL});
