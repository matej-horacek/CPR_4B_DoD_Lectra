export type CapturePairsView = {
    recordingId : number,
    recordingName : string,
    recordingPath : string,
    recordingLength : number,
    groupId? : number,

    transcriptionId : number,
    transcriptionName : string,
    transcriptionPath : string,
    transcriptionStatus : string
}