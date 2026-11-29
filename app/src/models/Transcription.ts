export class Transcription {
    id : number;
    name : string;
    path : string;
    recordingId : number;

    constructor (
        id : number,
        name : string,
        path : string,
        recordingId : number,
    ){
        this.id = id;
        this.name = name;
        this.path = path;
        this.recordingId = recordingId;
    }
}