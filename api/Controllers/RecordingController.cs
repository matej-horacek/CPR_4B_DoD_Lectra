using System.Text.Json;
using api.Models;
using api.Services;
using Microsoft.AspNetCore.Authorization;
using api.Data;
using api.Data.Entities;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.Http.HttpResults;
using System.Text.Json.Serialization;

namespace api.Controllers
{
    [ApiController, Route("recordings"), Authorize]
    public class RecordingController : Controller
    {
        private readonly AppDbContext _dbContext;
        private readonly IConfiguration _config;
        private readonly ILogger<RecordingController> _logger;

        private readonly RecordingService _recordingService;
        private readonly ProcessingService _processingService;
        private readonly SubjectService _subjectService;

        public RecordingController(
            AppDbContext dbContext,
            IConfiguration config,
            RecordingService recordingService,
            ProcessingService processing,
            SubjectService subjectService,
            ILogger<RecordingController> logger)
        {
            _dbContext = dbContext;
            _config = config;
            _recordingService = recordingService;
            _processingService = processing;
            _subjectService = subjectService;
            _logger = logger;
        }


        record State(RecordingState state, DateTimeOffset date);
        [HttpGet("get-state")]
        public async Task<IActionResult> GetRecordingState(int recordingId, CancellationToken ct = default)
        {
            var recording = await _recordingService.GetRecordingByIdAsync(recordingId, User.GetUserId(), ct);
            if (recording == null)
                return NotFound("No recording with this id exists!");

            

            return Ok(new State(recording.RecordingState, recording.LastChange ));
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

            try
            {
                RecordingDTO recording = await _recordingService.SaveRecordingAsync(
                    file,
                    User.GetUserId(),
                    request.SubjectId,
                    request.Title,
                    ct
                );
                _logger.LogInformation("Audio file saved: {Path} ({Size} bytes)", recording.Id, file.Length);

                var rec = await _recordingService.GetRecordingByIdAsync(recording.Id, ct);
                var a = await _processingService.StartTranscription(rec!);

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

            System.IO.File.Delete(PathUtil.GetDirectory(recording.FileGUID));

            return NoContent();
        }
    }
}
