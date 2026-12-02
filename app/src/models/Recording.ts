import RecordingStatus from "@/enum/RecordingStatus";


export class Recording {
    id? : number
    filePath? : string
    recordingName : string
    status: RecordingStatus
    length: number
    categorized : boolean

    constructor(
        length : number,
        recordingName : string,
        status : RecordingStatus,
        categorized : boolean,
        filePath? : string,
    ){
        this.filePath = filePath;
        this.length = length;
        this.recordingName = recordingName;
        this.status = status;
        this.categorized = categorized;
    }
}