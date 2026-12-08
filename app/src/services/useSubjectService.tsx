import type { BulkSubjectInput, Subject } from "@/models/DB/Database";
import { useMutation } from "@tanstack/react-query";
import { api } from "../../api/axios";
import { useDatabase } from "../../hooks/useDatabase";

type RemoteSubject = {
	id: number;
	name: string;
};

const subjectsEndpoint = process.env.EXPO_PUBLIC_ENDPNT_SUBJECTS ?? "";
const defaultSubjectColor = "#c4c5cb";

function isObject(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

function parseSubjectsResponse(data: unknown): RemoteSubject[] {
	if (!Array.isArray(data)) {
		throw new Error("Subjects API returned an invalid response");
	}

	return data.map((subject: unknown, index: number) => {
		if (!isObject(subject)) {
			throw new Error(`Invalid subject at index ${index}`);
		}

		const id = Number(subject.id);
		if (
			!Number.isSafeInteger(id) ||
			id <= 0 ||
			typeof subject.name !== "string" ||
			!subject.name.trim()
		) {
			throw new Error(`Invalid subject at index ${index}`);
		}

		return {id, name: subject.name};
	});
}

function useSubjectService() {
	const database = useDatabase();

	const getRemoteSubjects = async (): Promise<RemoteSubject[]> => {
		if (!subjectsEndpoint) throw new Error("Subjects API endpoint is not configured");
		const response = await api.get<unknown>(subjectsEndpoint);
		return parseSubjectsResponse(response.data);
	};

	const syncSubjects = async (
		subjects: RemoteSubject[],
		newSubject?: {id: number; color: string}
	): Promise<number[]> => {
		const now = new Date().toISOString();
		const localSubjects: BulkSubjectInput[] = subjects.map(({id, name}) => ({
			id,
			name,
			color: newSubject?.id === id ? newSubject.color : defaultSubjectColor,
			createdAt: now,
			updatedAt: now,
		}));
		return database.bulkCreateSubjects(localSubjects);
	};

	const createMutation = useMutation({
		mutationFn: async ({name, color}: {name: string; color?: string}): Promise<Subject> => {
			const cleanName = name.trim();
			if (!cleanName) throw new Error("Subject name cannot be empty");
			if (!subjectsEndpoint) throw new Error("Subjects API endpoint is not configured");

			console.log("Get remote");
			const existing = await getRemoteSubjects();
			const previousIds = new Set(existing.map(({id}) => id));
			console.log("Update remote");
			await api.post(subjectsEndpoint, null, {params: {name: cleanName}});

			console.log("Get remote");
			const updated = await getRemoteSubjects();
			const created = updated.filter(({id}) => !previousIds.has(id));
			await syncSubjects(
				updated,
				created.length === 1 ?
					{id: created[0].id, color: color ?? defaultSubjectColor}
				:	undefined
			);

			if (created.length !== 1) {
				throw new Error(
					`Subject was created, but expected one new subject and found ${created.length}`
				);
			}

			const subject = await database.getSubject(created[0].id);
			if (!subject) throw new Error("Created subject was not saved locally");
			return subject;
		},
	});

	const updateMutation = useMutation({
		mutationFn: async ({id, name}: {id: number; name: string}) => {
			const cleanName = name.trim();
			if (!cleanName) throw new Error("Subject name cannot be empty");
			if (!Number.isSafeInteger(id) || id <= 0) {
				throw new Error("Subject ID must be a positive safe integer");
			}
			if (!(await database.getSubject(id))) throw new Error("Subject was not found");
			if (!subjectsEndpoint) throw new Error("Subjects API endpoint is not configured");

			await api.patch<void>(`${subjectsEndpoint.replace(/\/+$/, "")}/${id}`, {
				newName: cleanName,
			});
			await database.renameSubject(id, cleanName);
			const subject = await database.getSubject(id);
			if (!subject) throw new Error("Updated subject was not saved locally");
			return subject;
		},
	});

	const deleteMutation = useMutation({
		mutationFn: async (id: number) => {
			if (!Number.isSafeInteger(id) || id <= 0) {
				throw new Error("Subject ID must be a positive safe integer");
			}
			if (!(await database.getSubject(id))) throw new Error("Subject was not found");
			if (!subjectsEndpoint) throw new Error("Subjects API endpoint is not configured");

			await api.delete(`${subjectsEndpoint.replace(/\/+$/, "")}/${id}`);
			await database.deleteSubject(id);
		},
	});

	const reloadMutation = useMutation({
		mutationFn: async () => {
			const subjects = await getRemoteSubjects();
			await syncSubjects(subjects);
			return database.getSubjects();
		},
	});

	return {
		getLessonsBySubjectId: (subjectId: number) => database.getLessons(subjectId),
		getSubjects: () => database.getSubjects(),
		createSubject: (name: string, color?: string) => createMutation.mutateAsync({name, color}),
		isCreatingSubject: createMutation.isPending,
		updateSubject: (id: number, name: string) => updateMutation.mutateAsync({id, name}),
		isUpdatingSubject: updateMutation.isPending,
		deleteSubject: (id: number) => deleteMutation.mutateAsync(id),
		isDeletingSubject: deleteMutation.isPending,
		reloadSubjects: () => reloadMutation.mutateAsync(),
		isReloadingSubjects: reloadMutation.isPending,
	};
}

export default useSubjectService;
