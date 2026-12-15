using api.Data;
using api.Services;
using Google.GenAI;
using Google.GenAI.Types;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using System.Text;

namespace api.Controllers
{
    [ApiController, Route("summary-gemini"), Authorize]
    public class SummaryControllerGemini : ControllerBase
    {
        private readonly AppDbContext _dbContext;
        private GeminiService _geminiService;
        private ProcessingService _processingService;
        ILogger<RecordingController> _logger;
        public SummaryControllerGemini(
            IWhisperClient whisperClient,
            AppDbContext dbContext,
            IConfiguration config,
            GeminiService geminiService,
            ProcessingService processingService,

            ILogger<RecordingController> logger)
        {
            _dbContext = dbContext;
            _geminiService = geminiService;
            _processingService = processingService;
            _logger = logger;

        }


        [HttpGet("model-list")]
        public async Task<IActionResult> ListModels()
        {
            var client = new Client();
            return Ok(await client.Models.ListAsync());
        }

        [HttpPost("notes")]
        public async Task<IActionResult> CreateNotes([FromQuery] int recordingId, [FromQuery] string model, [FromQuery] bool? forceNew)
        {
            var recording = _dbContext.Recordings.FirstOrDefault(q => q.Id == recordingId && q.UserId == User.GetUserId());
            if(recording == null)
                return BadRequest("No recording with this id exists, or the user doesn't own it.");

            if(forceNew != true && 
                System.IO.File.Exists(PathUtil.GetNotePath(recording.FileGUID)))
            {
                using var readerA = new StreamReader(PathUtil.GetNotePath(recording.FileGUID));
                string textA = await readerA.ReadToEndAsync();
                return Ok(textA);
            }

            string path = PathUtil.GetTranscriptTXTPath(recording.FileGUID);
            _geminiService.TakeNotes(recording, path, model);

            return Accepted();
        }

        [HttpGet("notes")]
        public async Task<IActionResult> GetNotes([FromQuery] int recordingId, CancellationToken cancellationToken)
        {

            var recording = _dbContext.Recordings.FirstOrDefault(q => q.Id == recordingId && q.UserId == User.GetUserId());
            if (recording == null)
                return BadRequest("No recording with this id exists, or the user doesn't own it.");

            return File(await System.IO.File.ReadAllBytesAsync(PathUtil.GetNotePath(recording.FileGUID)), "text/plain");
        }



        [HttpPost("script")]
        public async Task<IActionResult> CreateScript([FromQuery] int recordingId, CancellationToken cancellationToken)
        {

            var recording = _dbContext.Recordings.FirstOrDefault(q => q.Id == recordingId && q.UserId == User.GetUserId());
            if (recording == null)
                return BadRequest("No recording with this id exists, or the user doesn't own it.");/*
            if (recording.NotesPath == null)
                return BadRequest("Recording doesn't have any notes, yet.");*/

            _geminiService.CreateScript(recording);


            return Accepted();
        }

        [HttpGet("script")]
        public async Task<IActionResult> GetScript([FromQuery] int recordingId, CancellationToken cancellationToken)
        {

            var recording = _dbContext.Recordings.FirstOrDefault(q => q.Id == recordingId && q.UserId == User.GetUserId());
            if (recording == null)
                return BadRequest("No recording with this id exists, or the user doesn't own it.");

            return File(await System.IO.File.ReadAllBytesAsync(PathUtil.GetScriptPath(recording.FileGUID)), "text/plain");
        }

        [HttpPost("audio")]
        public async Task<IActionResult> CreateAudio(int recordingId, CancellationToken cancellationToken)
        {
            var recording = _dbContext.Recordings.FirstOrDefault(q => q.Id == recordingId && q.UserId == User.GetUserId());
            if (recording == null)
                return BadRequest("No recording with this id exists, or the user doesn't own it.");

            _geminiService.CreateAudio(recording);

            return Accepted();
        }


        [HttpGet("audio")]
        public async Task<IActionResult> GetAudio(int recordingId, CancellationToken cancellationToken)
        {
            var recording = _dbContext.Recordings.FirstOrDefault(q => q.Id == recordingId && q.UserId == User.GetUserId());
            if (recording == null)
                return BadRequest("No recording with this id exists, or the user doesn't own it.");

            return File(await System.IO.File.ReadAllBytesAsync(PathUtil.GetPodcastPath(recording.FileGUID)), "audio/wav");
        }
    }
}
