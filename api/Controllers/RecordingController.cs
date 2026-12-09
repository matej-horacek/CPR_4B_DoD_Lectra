using api.Models;
using api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace api.Controllers
{
    [ApiController, Route("recordings"), Authorize]
    public class RecordingController(RecordingService recordingService, SubjectService subjectService) : Controller
    {
        [HttpPost]
        [Route("upload")]
        public async Task<IActionResult> Upload(
            IFormFile file,
            [FromForm] RecordingUploadRequest request,
            CancellationToken ct
        )
        {
            await subjectService.EnsureOwnedAsync(request.SubjectId, User.GetUserId(), ct);

            var id = Guid.CreateVersion7();

            var directory = Path.Combine("/var/recordings");

            Directory.CreateDirectory(directory);

            var filePath = Path.Combine(directory, $"{id}.mp3");

            try
            {
                await using var destination = new FileStream(
                    filePath,
                    FileMode.CreateNew,
                    FileAccess.Write,
                    FileShare.None,
                    bufferSize: 81920,
                    useAsync: true
                );

                await file.CopyToAsync(destination, ct);

                RecordingDTO recording = await recordingService.SaveRecordingAsync(
                    filePath,
                    User.GetUserId(),
                    request.SubjectId,
                    request.Title,
                    ct
                );

                return Ok(recording);
            }
            catch
            {
                if (System.IO.File.Exists(filePath))
                    System.IO.File.Delete(filePath);

                throw;
            }
        }

        [HttpGet]
        public async Task<IEnumerable<RecordingDTO>> GetAll(CancellationToken ct) =>
            (await recordingService.GetRecordingsAsync(ct)).Select(r => r.Dto());

        [HttpPatch]
        [Route("{id:int}/title")]
        public async Task<IActionResult> PatchTitle(
            [FromRoute] int id,
            [FromBody] string newTitle,
            CancellationToken ct
        )
        {
            var recording = await recordingService.GetRecordingByIdAsync(id, ct);
            if (recording is null)
                return NotFound();

            recording.Title = newTitle;
            await recordingService.UpdateRecordingAsync(recording, ct);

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
            var recording = await recordingService.GetRecordingByIdAsync(id, ct);
            if (recording is null)
                return NotFound();

            await subjectService.EnsureOwnedAsync(newSubjectId, User.GetUserId(), ct);

            recording.SubjectId = newSubjectId;
            await recordingService.UpdateRecordingAsync(recording, ct);

            return Ok(recording.Dto());
        }

        [HttpDelete]
        [Route("{id:int}")]
        public async Task<IActionResult> Delete([FromRoute] int id, CancellationToken ct)
        {
            var recording = await recordingService.GetRecordingByIdAsync(id, ct);
            if (recording is null)
                return NotFound();

            await recordingService.DeleteRecordingAsync(recording, ct);

            System.IO.File.Delete(recording.FilePath);

            return NoContent();
        }
    }
}
