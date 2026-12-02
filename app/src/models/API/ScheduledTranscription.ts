import { Recording } from "../Recording";

export class ScheduledTranscription{
    referenceTranscriptionId : number;
    recording : Recording;
    
    constructor (recording: Recording, referenceId : number){
        this.recording = recording;
        this.referenceTranscriptionId = referenceId;
    }
    

}