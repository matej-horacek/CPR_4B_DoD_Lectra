using System.Text.Json;
using api.Models;
using api.Services;
using Microsoft.AspNetCore.Authorization;
using api.Data;
using api.Data.Entities;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace api.Controllers
{
    [ApiController, Route("recordings"), Authorize]
    public class RecordingController : Controller
    {
        private readonly IWhisperClient _whisperClient;
        private readonly AppDbContext _dbContext;
        private readonly IConfiguration _config;
        private readonly ILogger<RecordingController> _logger;
        private readonly RecordingService _recordingService;
        private readonly SubjectService _subjectService;

        public static string RecordingsDirectory => Path.Combine("/var/recordings");
        public static string FilePath(string name) => Path.Combine(RecordingsDirectory, name);

        public RecordingController(
            IWhisperClient whisperClient,
            AppDbContext dbContext,
            IConfiguration config,
            RecordingService recordingService,
            SubjectService subjectService,
            ILogger<RecordingController> logger)
        {
           
		     var id = Guid.CreateVersion7();
            _whisperClient = whisperClient;
            _dbContext = dbContext;
            _config = config;
            _recordingService = recordingService;
            _subjectService = subjectService;
            _logger = logger;
/*
            var directory = Path.Combine("/var/recordings");
            if (!string.IsNullOrWhiteSpace(configuredPath))
            {
                _recordingsDirectory = configuredPath;
            }
            else if (OperatingSystem.IsWindows() && !Directory.Exists("/var/recordings"))
            {
                _recordingsDirectory = Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "..", "..", "..", "..", "data"));
            }
            else
            {
                _recordingsDirectory = Path.Combine("/var", "recordings");
            }
*/
            Directory.CreateDirectory(RecordingsDirectory);
            //Directory.CreateDirectory(_recordingsDirectory);
        }


        [HttpPost("upload")]
        [RequestSizeLimit(100 * 1024 * 1024)] // 100 MB
        [RequestFormLimits(MultipartBodyLengthLimit = 100 * 1024 * 1024)]
        public async Task<IActionResult> Upload(
            IFormFile file,
            [FromForm] RecordingUploadRequest request,
            CancellationToken ct = default)
        {
            if (file == null || file.Length == 0)
                return BadRequest("No audio file provided.");
            
            await _subjectService.EnsureOwnedAsync(request.SubjectId, User.GetUserId(), ct);

            var id = Guid.CreateVersion7();
            var ext = Path.GetExtension(file.FileName);
            if (string.IsNullOrWhiteSpace(ext))
                ext = ".mp3";

            var audioFileName = $"{id}{ext}";
            var audioFilePath = Path.Combine(RecordingsDirectory, audioFileName);

            try
            {

                await using (var destination = new FileStream(
                    audioFilePath,
                    FileMode.CreateNew,
                    FileAccess.Write,
                    FileShare.None,
                    bufferSize: 81920,
                    useAsync: true
                ))
                {
                    await file.CopyToAsync(destination, ct);
                }
                
                _logger.LogInformation("Audio file saved: {Path} ({Size} bytes)", audioFilePath, file.Length);

                RecordingDTO recording = await _recordingService.SaveRecordingAsync(
                    audioFileName,
                    User.GetUserId(),
                    request.SubjectId,
                    request.Title,
                    ct
                );

                return Ok(recording);
            }
            
            catch (Exception ex)
            {
                _logger.LogError(ex, "Failed to upload file {FileName}", file.FileName);
                throw;
            }
        }

        [HttpGet]
        public async Task<IEnumerable<RecordingDTO>> GetAll(CancellationToken ct) =>
            (await _recordingService.GetRecordingsAsync(ct)).Select(r => r.Dto());

        [HttpPatch]
        [Route("{id:int}/title")]
        public async Task<IActionResult> PatchTitle(
            [FromRoute] int id,
            [FromBody] string newTitle,
            CancellationToken ct
        )
        {
            var recording = await _recordingService.GetRecordingByIdAsync(id, ct);
            if (recording is null)
                return NotFound();

            recording.Title = newTitle;
            await _recordingService.UpdateRecordingAsync(recording, ct);

            return Ok(recording.Dto());
        }

        [HttpPatch]
        [Route("{id:int}/subject")]
        public async Task<IActionResult> PatchSubject(
            [FromRoute] int id,
            [FromBody] int newSubjectId,
            CancellationToken ct
        )
        {
            var recording = await _recordingService.GetRecordingByIdAsync(id, ct);
            if (recording is null)
                return NotFound();

            await _subjectService.EnsureOwnedAsync(newSubjectId, User.GetUserId(), ct);

            recording.SubjectId = newSubjectId;
            await _recordingService.UpdateRecordingAsync(recording, ct);

            return Ok(recording.Dto());
        }

        [HttpDelete]
        [Route("{id:int}")]
        public async Task<IActionResult> Delete([FromRoute] int id, CancellationToken ct)
        {
            var recording = await _recordingService.GetRecordingByIdAsync(id, ct);
            if (recording is null)
                return NotFound();

            await _recordingService.DeleteRecordingAsync(recording, ct);

            System.IO.File.Delete(recording.RecordingPath);

            return NoContent();
        }

        private static readonly JsonSerializerOptions CallbackJsonOptions = new()
        {
            PropertyNameCaseInsensitive = true,
            PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower
        };

        [HttpPost("{id}/transcribe")]
        public async Task<IActionResult> Transcribe(
            int id,
            [FromQuery] string? language = null,
            [FromQuery] string? model = null,
            CancellationToken ct = default)
        {
            var recording = await FindRecordingAsync(id, ct);
            if(recording == null)
                return NotFound($"Recording with ID '{id}' doesn't exist.");

            var audioFile = Directory.GetFiles(RecordingsDirectory, $"{recording.RecordingPath}.*")
                .FirstOrDefault(f => !f.EndsWith(".txt") && !f.EndsWith(".json"));

            if (audioFile == null && recording != null && System.IO.File.Exists(recording.RecordingPath))
                audioFile = recording.RecordingPath;

            if (audioFile == null || !System.IO.File.Exists(audioFile))
                return NotFound($"Recording with ID '{id}' was not found in storage.");

            //var configuredBaseUrl = _config["API_CALLBACK_BASE_URL"];
            var baseUrl = $"http://lectora-api:8080";//{Request.Scheme}://{Request.Host}";
            /*!string.IsNullOrWhiteSpace(configuredBaseUrl)
                ? configuredBaseUrl.TrimEnd('/')
                : $"{Request.Scheme}://{Request.Host}";*/
            var callbackUrl = $"{baseUrl}/recordings/{id}/transcription-callback";

            _logger.LogInformation("Queueing async transcription for recording {Id} ({File}) with callback {CallbackUrl}",
                id, audioFile, callbackUrl);

            try
            {
                await using var readStream = System.IO.File.OpenRead(audioFile);
                var accepted = await _whisperClient.EnqueueTranscriptionAsync(
                    readStream,
                    Path.GetFileName(audioFile),
                    callbackUrl,
                    jobId: id,
                    language: language,
                    model: model,
                    ct: ct
                );

                if (recording != null)
                {
                    recording.ProcessingResults.Add(new ProcessingResult
                    {
                        Step = ProcessingStep.Transcription,
                        Message = $"Queued (job {accepted.JobId})",
                        CreatedAt = DateTimeOffset.UtcNow
                    });
                    await _dbContext.SaveChangesAsync(ct);
                }

                return Accepted(new
                {
                    id,
                    jobId = accepted.JobId,
                    status = accepted.Status,
                    callbackUrl
                });
            }
            catch (WhisperException ex)
            {
                _logger.LogError(ex, "Failed to queue Whisper transcription for {Id}: {Message}", id, ex.Message);

                if (recording != null)
                {
                    recording.ProcessingResults.Add(new ProcessingResult
                    {
                        Step = ProcessingStep.Transcription,
                        Message = $"Failed to queue: {ex.Message}",
                        CreatedAt = DateTimeOffset.UtcNow
                    });
                    await _dbContext.SaveChangesAsync(ct);
                }

                return StatusCode(ex.StatusCode ?? StatusCodes.Status502BadGateway, new
                {
                    id,
                    error = ex.Message
                });
            }
        }

        [AllowAnonymous]
        //[Host()]
        [HttpPost("{id}/transcription-callback")]
        [RequestSizeLimit(50 * 1024 * 1024)]
        public async Task<IActionResult> TranscriptionCallback(
            int id,
            IFormFile file,
            [FromForm] string? status = null,
            [FromForm] string? job_id = null,
            CancellationToken ct = default)
        {
            if (file == null || file.Length == 0)
                return BadRequest("Transcription result file is required.");

            byte[] rawBytes;
            using (var ms = new MemoryStream())
            {
                await file.CopyToAsync(ms, ct);
                rawBytes = ms.ToArray();
            }

            WhisperCallbackPayload? payload;
            try
            {
                payload = JsonSerializer.Deserialize<WhisperCallbackPayload>(rawBytes, CallbackJsonOptions);
            }
            catch (JsonException ex)
            {
                _logger.LogWarning(ex, "Received invalid JSON callback file for recording {Id}", id);
                return BadRequest("Invalid JSON result file.");
            }

            if (payload == null)
                return BadRequest("Empty transcription result file.");

            var effectiveStatus = status ?? payload.Status ?? "completed";
            var recording = await FindRecordingAsync(id, ct);

            if (effectiveStatus.Equals("failed", StringComparison.OrdinalIgnoreCase))
            {
                var errorMsg = payload.Error ?? "Unknown transcription error.";
                _logger.LogError("Async transcription failed for recording {Id} (job {JobId}): {Error}",
                    id, job_id ?? payload.JobId, errorMsg);

                if (recording != null)
                {
                    recording.ProcessingResults.Add(new ProcessingResult
                    {
                        Step = ProcessingStep.Transcription,
                        Message = $"Failed: {errorMsg}",
                        CreatedAt = DateTimeOffset.UtcNow
                    });
                    await _dbContext.SaveChangesAsync(ct);
                }

                return Ok(new { id, status = "failed", error = errorMsg });
            }

            var textFile = $"{id}.txt";
            var jsonFilePath = Path.Combine(RecordingsDirectory, $"{id}.json");
            var textFilePath = Path.Combine(RecordingsDirectory, textFile);

            await System.IO.File.WriteAllBytesAsync(jsonFilePath, rawBytes, ct);
            await System.IO.File.WriteAllTextAsync(textFilePath, payload.Text ?? string.Empty, ct);

            if (recording != null)
            {
                recording.TranscriptPath = textFile;
                recording.ProcessingResults.Add(new ProcessingResult
                {
                    Step = ProcessingStep.Transcription,
                    Message = $"Completed ({payload.Language}, {payload.AudioSeconds}s audio)",
                    CreatedAt = DateTimeOffset.UtcNow
                });
                await _dbContext.SaveChangesAsync(ct);
            }

            _logger.LogInformation("Saved async transcription callback for recording {Id} ({Language}, {AudioSeconds}s)",
                id, payload.Language, payload.AudioSeconds);

            return Ok(new
            {
                id,
                transcriptPath = textFilePath,
                resultPath = jsonFilePath
            });
        }

        private async Task<Recording?> FindRecordingAsync(int id, CancellationToken ct)
        {
            return await _dbContext.Recordings.FirstOrDefaultAsync(r => r.Id == id, ct);
        }

        [HttpGet("{id}/transcript")]
        public async Task<IActionResult> GetTranscript(string id, CancellationToken ct = default)
        {
            var textFilePath = Path.Combine(RecordingsDirectory, $"{id}.txt");
            if (!System.IO.File.Exists(textFilePath))
                return NotFound($"Transcript for recording '{id}' not found.");

            var text = await System.IO.File.ReadAllTextAsync(textFilePath, ct);
            return Ok(new
            {
                id,
                text,
                filePath = textFilePath
            });
        }

        [HttpGet("{id}/transcript/file")]
        public IActionResult DownloadTranscriptFile(string id)
        {
            var textFilePath = Path.Combine(RecordingsDirectory, $"{id}.txt");
            if (!System.IO.File.Exists(textFilePath))
                return NotFound($"Transcript text file for recording '{id}' not found.");

            return PhysicalFile(textFilePath, "text/plain; charset=utf-8", $"{id}.txt");
        }
    }
}
