using Anthropic.Services;
using api.Data;
using api.Services;
using Google.GenAI;
using Google.GenAI.Types;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using System.Text;

namespace api.Controllers
{
    [ApiController, Route("summary-gemini"), Authorize]
    public class SummaryControllerGemini : ControllerBase
    {
        private readonly AppDbContext _dbContext;
        //private readonly IConfiguration _config;

        public SummaryControllerGemini(
            IWhisperClient whisperClient,
            AppDbContext dbContext,
            IConfiguration config,
            RecordingService recordingService,
            ILogger<RecordingController> logger)
        {
            _dbContext = dbContext;
        }


        [HttpGet]
        public async Task<IActionResult> ListModels()
        {
            var client = new Client();
            return Ok(await client.Models.ListAsync());
        }

        [HttpPost]
        public async Task<IActionResult> Summarize([FromQuery] int recordingId, [FromQuery] string model, [FromQuery] bool? forceNew)
        {
            
            var recording = _dbContext.Recordings.FirstOrDefault(q => q.Id == recordingId && q.UserId == User.GetUserId());
            if(recording == null)
                return BadRequest("No recording with this id exists, or the user doesn't own it.");
            if(recording.TranscriptPath == null)
                return BadRequest("Recording doesn't have a transcript, yet.");

            if(forceNew != true && recording.NotesPath != null)
            {
                using var readerA = new StreamReader(Path.Combine(RecordingController.RecordingsDirectory, recording.NotesPath));
                string textA = await readerA.ReadToEndAsync();
                return Ok(textA);
            }

            // Read the uploaded file
            using var reader = new StreamReader(Path.Combine(RecordingController.RecordingsDirectory, recording.TranscriptPath));
            string text = await reader.ReadToEndAsync();

            // Initialize Claude
            var client = new Client();
            var generateContentConfig =
                new GenerateContentConfig
                {
                    SystemInstruction = new Content
                    {
                        Parts = new List<Part> {
                          new Part()
                          {
                              Text = """
                                You are a part of a school note-taking application. Your task is to output study notes grounded in the transcript, while also doing the following: fixing obvious text-to-speech and grammatical mistakes, removing side blabbering and keep only the relevant main teaching explanation (exception to this is when a student voices a question and it leads to an explanation valuable to studying the given thing). Keep things relevant to studying, for example that tomorrow there is a test scheduled, or similar.

                                The final response should absolutely not contain any student-identifying information - student names, student surnames, etc. If they are not to be removed by the previous rules, redact them, while keeping placeholders with the same identifiers so that continuity is enabled - for example Jan NovÃ¡k -> Jan [STUDENT-1]. Do not confuse names from explanation with student names.

                                Do not try to bring in your own knowledge. Use only what's explicitly provided in the transcript. Do not try to explicitly summarize the teaching, what's lengthily explained in detail in the source text should keep its level of detail in the notes. A text transcription is created from speech. Level like Whisper: mostly understandable Czech from a regular lecture. I can tolerate the noise in the classroom, but not an invented subject.

                                From the transcription, notes are created: headings, concepts, points, an example, if it was heard in class. Just as I would write them down in a notebook. Wrap them in the <notes> and </notes> tags.

                                A summary is also created: a short summary of the main idea of the lesson, significantly shorter than the transcription. Wrap it with a <summary> </summary> tags.

                                Foreign terms from the lecture remain as they were heard. Add HTML background coloring to key things, like Google AI Overview does. As a footnote, tell with what which words were replaced, and other replacements, in <processing-remarks> </processing-remarks> tags. Each remark should be:

                                <processing-remark>
                                <type>PROCESSING_NOTE|REPLACEMENT|REDACTION</type>
                                <reason>...</reason>
                                <content>...</content>
                                <processing-remark/>
                                """
                          }
                      }
                    },
                    Temperature = 0.1,
                };
            var response = await client.Models.GenerateContentAsync(
                model: model,
                contents: text,
                config: generateContentConfig
            );
            string? summary = response.Text;
            if (summary == null)
                return Problem("Model returned empty");

            string notePath = Path.GetFileNameWithoutExtension(recording.RecordingPath) + "-summary.txt";
            recording.NotesPath = notePath;
            await _dbContext.SaveChangesAsync();


            var destPath = Path.Combine(RecordingController.RecordingsDirectory, notePath);
            using (StreamWriter streamWriter = new(destPath))
            {
                await streamWriter.WriteAsync(summary);
            }

            /*// Extract the summary
            var summary = new StringBuilder();

            foreach (var block in response.Text)
            {
                if (block.TryPickText(out var textBlock))
                    summary.Append(textBlock.Text);
            }
*/
            return Ok(new { summary = response.Text });// summary.ToString() });
        }

    }
}
