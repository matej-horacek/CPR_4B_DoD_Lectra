import TranscriptionStatus from "@/enum/RecordingStatus";


export class Recording {
    id? : number
    filePath? : string
    recordingName : string
    length: number
    categorized : boolean

    constructor(
        length : number,
        recordingName : string,
        categorized : boolean,
        filePath? : string,
    ){
        this.filePath = filePath;
        this.length = length;
        this.recordingName = recordingName;
        this.categorized = categorized;
    }
}