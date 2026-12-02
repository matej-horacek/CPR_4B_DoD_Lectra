import TranscriptionStatus from "@/enum/RecordingStatus";

export type TranscriptionRequest = {
    referenceId : number;
    state: string
}