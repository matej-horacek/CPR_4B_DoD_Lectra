using Anthropic.Models.Beta.Environments;
using api.Data;
using api.Data.Entities;
using api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.VisualBasic;
using System.Text.Json;

namespace api.Controllers
{
    [ApiController, Route("processing"), Authorize]
    public class ProcessingController : Controller
    {
        private readonly IWhisperClient _whisperClient;
        private readonly AppDbContext _dbContext;
        private readonly IConfiguration _config;
        private readonly ILogger<RecordingController> _logger;

        private readonly RecordingService _recordingService;
        private readonly ProcessingService _processingService;

        public ProcessingController(
            IWhisperClient whisperClient,
            AppDbContext dbContext,
            IConfiguration config,
            RecordingService recordingService,
            ProcessingService processingService,
            ILogger<RecordingController> logger)
        {
            _whisperClient = whisperClient;
            _dbContext = dbContext;
            _config = config;
            _recordingService = recordingService;
            _processingService = processingService;
            _logger = logger;
        }

        [HttpPost("{id}/transcribe")]
        public async Task<IActionResult> Transcribe(
            int id,
            [FromQuery] string? language = null,
            [FromQuery] string? model = null,
            CancellationToken ct = default)
        {
            var recording = await _recordingService.GetRecordingByIdAsync(id, User.GetUserId(), ct);
            if (recording == null)
                return NotFound($"Recording with ID '{id}' doesn't exist.");

            int result = await _processingService.StartTranscription(recording);

            if (result == 0)
                return Accepted();
            else if (result == 10)
                return Ok();
            else
                return Problem("Failed to start");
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

            _logger.LogInformation(status);
            var effectiveStatus = status ?? payload.Status ?? "completed";

            var recording = (await _recordingService.GetRecordingByIdAsync(id, ct))!;
            if (effectiveStatus.Equals("failed", StringComparison.OrdinalIgnoreCase))
            {
                await _processingService.StartTranscription(recording);
                return Ok();
            }
            
            await _processingService.AcceptTranscription(payload, recording, rawBytes);
            

            return Ok();
        }

        [HttpGet("{id}/transcript")]
        public async Task<IActionResult> GetTranscript(int id, CancellationToken ct = default)
        {
            var recording = await _recordingService.GetRecordingByIdAsync(id, User.GetUserId(), ct);
            if (recording == null)
                return NotFound();

            var textFilePath = PathUtil.GetTranscriptTXTPath(recording.FileGUID);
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
        public async Task<IActionResult> DownloadTranscriptFile(int id, CancellationToken ct = default)
        {
            var recording = await _recordingService.GetRecordingByIdAsync(id, User.GetUserId(), ct);
            if (recording == null)
                return NotFound();

            var textFilePath = PathUtil.GetTranscriptTXTPath(recording.FileGUID);
            if (!System.IO.File.Exists(textFilePath))
                return NotFound($"Transcript text file for recording '{id}' not found.");

            return PhysicalFile(textFilePath, "text/plain; charset=utf-8", $"{id}.txt");
        }


        private static readonly JsonSerializerOptions CallbackJsonOptions = new()
        {
            PropertyNameCaseInsensitive = true,
            PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower
        };
    }

}