using Anthropic;
using Anthropic.Models.Messages;
using Microsoft.AspNetCore.Mvc;
using System.Text;

namespace api.Controllers
{
    [ApiController, Route("summary-claude")]
    public class SummaryControllerClaude : ControllerBase
    {
        [HttpPost]
        public async Task<IActionResult> Summarize([FromForm] IFormFile file)
        {
            if (file == null || file.Length == 0)
                return BadRequest("No file provided.");

            // Read the uploaded file
            using var reader = new StreamReader(file.OpenReadStream());
            string text = await reader.ReadToEndAsync();

            // Initialize Claude
            var client = new AnthropicClient();
            // Construct the request
            var parameters = new MessageCreateParams
            {
                Model = Model.ClaudeHaiku5_5,
                MaxTokens = 4096,
                System = """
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
                    """,
                Messages = [new UserMessageParam { Content = text }],
            };

            // Send the request
            var response = await client.Messages.Create(parameters);

            // Extract the summary
            var summary = new StringBuilder();

            foreach (var block in response.Content)
            {
                if (block.TryPickText(out var textBlock))
                    summary.Append(textBlock.Text);
            }

            return Ok(new { summary = summary.ToString() });
        }
    }
}
