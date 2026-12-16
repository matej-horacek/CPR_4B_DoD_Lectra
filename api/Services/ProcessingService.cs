using api.Data;
using api.Data.Entities;
using api.Models;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Build.Framework;
using Microsoft.EntityFrameworkCore;

namespace api.Services;



public class ProcessingService
{
    
    IWhisperClient whisperClient;
    AppDbContext db;
    GeminiService geminiService;
    public ProcessingService(AppDbContext db, IWhisperClient whisperClient, GeminiService geminiService)
    {
        this.db = db;
        this.whisperClient = whisperClient;
        this.geminiService = geminiService;
    }

    public async Task<int> StartTranscription(Recording recording)
    {
        var baseUrl = $"http://lectora-api:8080";
        // /processing/{id}/transcribe​
        var callbackUrl = $"{baseUrl}/processing/{recording.Id}/transcription-callback";

        try
        {
            await using var readStream = File.OpenRead(PathUtil.GetSoundPath(recording.FileGUID, recording.Extension));
            var accepted = await whisperClient.EnqueueTranscriptionAsync(
                readStream,
                $"{recording.FileGUID}{recording.Extension}",
                callbackUrl,
                jobId: recording.Id.ToString()
            );

            return 0;
        }
        catch (WhisperException ex)
        {
            return -1;
        }
    }

    public async Task AcceptTranscription(WhisperCallbackPayload payload, Recording recording, byte[] rawBytes)
    {
        await File.WriteAllBytesAsync(PathUtil.GetTranscriptPath(recording.FileGUID), rawBytes);
        await File.WriteAllTextAsync(PathUtil.GetTranscriptTXTPath(recording.FileGUID), payload.Text ?? string.Empty);

        await recording.UpdateState(RecordingState.OK | RecordingState.Transcribe, db);

        await geminiService.TakeNotes(recording, PathUtil.GetTranscriptTXTPath(recording.FileGUID));
    }
}

