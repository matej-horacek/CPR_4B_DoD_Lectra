import TranscriptionStatus from "@/enum/RecordingStatus"

export type UncategorizedRecordingsView = {
    recordingId : number,
    recordingName : string,
    recordingPath : string,
    recordingLength : number,
    recordingCreated : string
}