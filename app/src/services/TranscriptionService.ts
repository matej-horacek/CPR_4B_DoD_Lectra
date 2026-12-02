import TranscriptionStatus from "@/enum/RecordingStatus";
import { ScheduledTranscription } from "@/models/API/ScheduledTranscription";
import { TranscriptionRequest } from "@/models/API/TranscriptionRequest";
import { Recording } from "@/models/Recording";
import { Transcription } from "@/models/Transcription";
import * as dotenv from "dotenv";

export class TranscriptionService {
    
    env = dotenv.parse('.env')

    async requestRecordingTranscription(recording : Recording) : Promise<Transcription>{

        const response = await fetch(this.env['TRANSCRIPTION_ENDPOINT'] + this.env['TRANSCRIPTION_CREATION_ENDPOINT'])

        if (!response.ok) {
            throw new Error(response.statusText);
        }

        const result = await response.json() as TranscriptionRequest

        if(recording.id==null){
            throw new Error("Request failed due to missing recording id of a recording the transcription was requested for")
        }

        return new Transcription(result.referenceId, recording.recordingName, null, TranscriptionStatus.Processing, recording.id)
    }

}