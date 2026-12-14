

export type ProcessingRemarkType = "PROCESSING_NOTE" | "REPLACEMENT" | "REDACTION" | string;

export type ProcessingRemark = {
	type: ProcessingRemarkType;
	reason: string;
	content: string;
};

export type ParsedGeneratedText = {
	summary: string | null;
	notes: string | null;
	remarks: ProcessingRemark[];
	untagged: boolean;
};

const stripCodeFence = (text: string) =>
	text
		.trim()
		.replace(/^```[a-z]*\s*\n?/i, "")
		.replace(/\n?```\s*$/, "")
		.trim();

const extractTag = (text: string, tag: string): string | null => {
	const match = text.match(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, "i"));
	const value = match?.[1].trim();
	return value ? value : null;
};

const parseRemarks = (text: string): ProcessingRemark[] => {
	const remarks: ProcessingRemark[] = [];
	const remarkEnd = [
		"<\\/processing-remark>", // proper closing tag
		"<processing-remark\\s*\\/>", // the prompt's self-closing variant
		"(?=<processing-remark>)", // the next remark starts
		"<\\/processing-remarks>", // the list ends
		"$", // the text ends
	].join("|");
	const remarkPattern = new RegExp(`<processing-remark>([\\s\\S]*?)(?:${remarkEnd})`, "gi");
	for (const match of text.matchAll(remarkPattern)) {
		const body = match[1];
		const content = extractTag(body, "content");
		const reason = extractTag(body, "reason");
		if (!content && !reason) continue;
		remarks.push({
			type: extractTag(body, "type") ?? "PROCESSING_NOTE",
			reason: reason ?? "",
			content: content ?? "",
		});
	}
	return remarks;
};

export function parseGeneratedText(text: string | null | undefined): ParsedGeneratedText {
	if (!text?.trim()) {
		return {summary: null, notes: null, remarks: [], untagged: false};
	}

	const clean = stripCodeFence(text);
	const summary = extractTag(clean, "summary");
	const notes = extractTag(clean, "notes");
	const remarksBlock = extractTag(clean, "processing-remarks") ?? "";
	const remarks = parseRemarks(remarksBlock || clean);
	const untagged = summary == null && notes == null && remarks.length === 0;

	return {summary, notes, remarks, untagged};
}

export function pickGeneratedPart(
	part: "summary" | "notes",
	...sources: (string | null | undefined)[]
): string | null {
	for (const source of sources) {
		const parsed = parseGeneratedText(source);
		if (parsed[part]) return parsed[part];
	}
	const own = sources[0];
	const parsedOwn = parseGeneratedText(own);
	return parsedOwn.untagged && own ? stripCodeFence(own) : null;
}

export function collectRemarks(...sources: (string | null | undefined)[]): ProcessingRemark[] {
	const seen = new Set<string>();
	const remarks: ProcessingRemark[] = [];
	for (const source of sources) {
		for (const remark of parseGeneratedText(source).remarks) {
			const key = `${remark.type}|${remark.reason}|${remark.content}`;
			if (seen.has(key)) continue;
			seen.add(key);
			remarks.push(remark);
		}
	}
	return remarks;
}

/** 75_000 → "1:15", 3_725_000 → "1:02:05". */
export function formatClock(milliseconds: number): string {
	const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000));
	const hours = Math.floor(totalSeconds / 3600);
	const minutes = Math.floor((totalSeconds % 3600) / 60);
	const seconds = totalSeconds % 60;
	const pad = (value: number) => String(value).padStart(2, "0");
	return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`;
}

/** 75_000 → "1 min", 3_725_000 → "1 h 2 min", 20_000 → "20 s". */
export function formatLength(milliseconds: number): string {
	const totalSeconds = Math.max(0, Math.round(milliseconds / 1000));
	if (totalSeconds < 60) return `${totalSeconds} s`;
	const totalMinutes = Math.round(totalSeconds / 60);
	const hours = Math.floor(totalMinutes / 60);
	const minutes = totalMinutes % 60;
	return hours > 0 ? `${hours} h ${minutes} min` : `${minutes} min`;
}
