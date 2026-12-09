import TranscriptionStatus from "@/enum/TranscriptionStatus";

export class Transcription {
	id: number;
	name: string;
	path: string | null;
	status: TranscriptionStatus;
	recordingId: number;

	constructor(
		id: number,
		name: string,
		path: string | null,
		status: TranscriptionStatus,
		recordingId: number
	) {
		this.id = id;
		this.name = name;
		this.path = path;
		this.status = status;
		this.recordingId = recordingId;
	}
}
