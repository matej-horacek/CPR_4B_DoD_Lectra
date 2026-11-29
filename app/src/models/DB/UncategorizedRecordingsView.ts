import RecordingStatus from "@/enum/RecordingStatus"

export type UncategorizedRecordingsView = {
    recordingId : number,
    recordingName : string,
    recordingPath : string,
    recordingStatus : RecordingStatus,
    recordingLength : number
}