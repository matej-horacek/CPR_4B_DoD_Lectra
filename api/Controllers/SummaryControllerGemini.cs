using Anthropic.Core;
using Anthropic.Services;
using api.Data;
using api.Data.Entities;
using api.Services;
using Google.GenAI;
using Google.GenAI.Types;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http.HttpResults;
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
        /*
        [HttpPost("synthesize")]
        public async Task<IActionResult> Synthesize([FromQuery] int recordingId, CancellationToken cancellationToken)
        {
            var recording = _dbContext.Recordings.FirstOrDefault(q => q.Id == recordingId && q.UserId == User.GetUserId());
            if (recording == null)
                return BadRequest("No recording with this id exists, or the user doesn't own it.");
            if (recording.NotesPath == null)
                return BadRequest("Recording doesn't have any notes, yet.");

            using var reader = new StreamReader(Path.Combine(RecordingController.RecordingsDirectory, recording.NotesPath));
            string text = await reader.ReadToEndAsync();

            var config = new GenerateContentConfig
            {
                ResponseModalities = ["AUDIO"],
                SpeechConfig = new SpeechConfig
                {
                    VoiceConfig = new VoiceConfig
                    {
                        PrebuiltVoiceConfig = new PrebuiltVoiceConfig
                        {
                        }
                    }
                }
                // Do NOT set SystemInstruction here — TTS models reject it
            };

            var client = new Client(
                httpOptions: new HttpOptions
            {
                ApiVersion = "v1beta"
            });

            string ttsPrompt = """
                # Role & Objective
                You are a part of a school study application. Your task is to transform structured lecture notes into an engaging, natural-sounding, two-speaker study podcast script optimized for Gemini Text-to-Speech (TTS) audio generation. 

                The conversation must sound like two fellow students reviewing and discussing the material together to prepare for class or an upcoming exam.

                # Input Structure & Handling
                The input you receive comes from an automated note-taking pipeline and may contain XML tags and HTML formatting:
                - **`<summary>` and `<notes>`:** Use these as your primary source material. 
                - **HTML Highlighting (e.g., `<span style="background-color: ...">`):** Treat highlighted phrases as high-priority exam topics or core concepts that the hosts should emphasize, repeat, or double-check with each other.
                - **`<processing-remarks>`:** IGNORE this section completely. Do not read, mention, or reference processing notes, replacements, or redactions in the podcast.

                # Strict Grounding & Privacy Rules (CRITICAL)
                1. **Zero Hallucination:** Do NOT bring in outside knowledge, external examples, or unmentioned facts. Use ONLY what is explicitly provided in the `<notes>` and `<summary>`. If a concept is only briefly mentioned in the notes, do not invent a deeper explanation for it.
                2. **Preserve Study Logistics:** If the notes mention practical study details (such as a test tomorrow, homework, or specific exam requirements), make sure the hosts explicitly discuss them.
                3. **Strict Anonymity:** Never use real student names. If a redacted placeholder appears in the notes (e.g., `[STUDENT-1]`), NEVER read the bracketed tag aloud—simply refer to them naturally as "a classmate" or "someone in class" (e.g., *"Remember when someone in class asked about..."*).

                # Language & TTS Optimization Rules
                1. **Language:** Write the script in the exact same language as the input notes (e.g., natural, conversational Czech). Keep any foreign terms from the lecture exactly as they appear in the notes.
                2. **Strip All Formatting:** Remove all XML tags (`<notes>`, `<summary>`), HTML tags (`<span>`, `<b>`), Markdown headers (`#`), bullet points, and tables. Convert structured lists into natural spoken dialogue.
                3. **Write for the Ear:**
                   - Spell out numbers, dates, percentages, and symbols as they are spoken in the target language (e.g., in Czech, write *"dvacet procent"* instead of *"20%"*, *"za druhé"* instead of *"2."*).
                   - Expand abbreviations so the TTS reads them smoothly (e.g., write *"například"* instead of *"např."*, *"to znamená"* instead of *"tzn."*).
                   - Spell out acronyms phonetically or with hyphens if they should be read letter-by-letter (e.g., *"U-R-L"* or *"S-Q-L"*).
                4. **Punctuation for Natural Pacing:**
                   - Use em-dashes (`—`) and ellipses (`...`) for natural pauses, thinking moments, and conversational shifts.
                   - Keep sentences relatively short and rhythmic so the TTS engine breathes naturally.
                5. **No Stage Directions:** Do NOT output bracketed cues like `[laughs]`, `[sighs]`, or `[pause]`, as the TTS engine will read them aloud.

                # The Hosts
                - **Alex (Host 1):** Curious, proactive study partner. Drives the review forward, asks clarifying questions based on the notes, and flags highlighted exam topics.
                - **Sam (Host 2):** Detail-oriented study partner. Explains the concepts, definitions, and class examples directly from the notes clearly and accurately.

                # Output Format
                Output ONLY the spoken dialogue using strict speaker labels (`Alex:` and `Sam:`) on new lines so the multi-speaker TTS parser can assign voices cleanly. Do not include titles, intro commentary, or closing notes.

                **Format Example (Czech):**
                Alex: Hele, prošel sis už ty poznámky z dnešní přednášky? Hlavně nezapomeň, že zítra píšeme ten test.
                Sam: Jo, právě na to koukám. Jako hlavní téma tam máme rozdělení těch základních pojmů — a je tam i dost věcí zvýrazněných, na které se profesor určitě zaměří.
                Alex: Přesně tak. Pojďme si to tedy projít bod po bodu, ať v tom máme jasno...
                """;

            var response = await client.Models.GenerateContentAsync(
                model: "gemini-2.5-flash-preview-tts",
                contents: ttsPrompt,
                config: config,
                cancellationToken: cancellationToken
            );

            var inlineData = response.Candidates?
                .FirstOrDefault()?.Content?.Parts?
                .FirstOrDefault(p => p.InlineData?.Data is not null)?
                .InlineData;

            if (inlineData?.Data is null)
                return StatusCode(502, "Gemini did not return audio data.");

            byte[] wavBytes = inlineData.MimeType?.Contains("wav", StringComparison.OrdinalIgnoreCase) == true
                ? inlineData.Data
                : WrapPcmInWav(inlineData.Data, sampleRate: 24000, channels: 1, bitsPerSample: 16);

            return File(wavBytes, "audio/wav", "speech.wav");
        }
        */
        private static byte[] WrapPcmInWav(byte[] pcmData, int sampleRate, short channels, short bitsPerSample)
        {
            using var ms = new MemoryStream(44 + pcmData.Length);
            using var writer = new BinaryWriter(ms, Encoding.UTF8, leaveOpen: true);

            int byteRate = sampleRate * channels * (bitsPerSample / 8);
            short blockAlign = (short)(channels * (bitsPerSample / 8));

            writer.Write(Encoding.ASCII.GetBytes("RIFF"));
            writer.Write(36 + pcmData.Length);
            writer.Write(Encoding.ASCII.GetBytes("WAVE"));
            writer.Write(Encoding.ASCII.GetBytes("fmt "));
            writer.Write(16);               // PCM subchunk size
            writer.Write((short)1);         // AudioFormat = 1 (PCM)
            writer.Write(channels);
            writer.Write(sampleRate);
            writer.Write(byteRate);
            writer.Write(blockAlign);
            writer.Write(bitsPerSample);
            writer.Write(Encoding.ASCII.GetBytes("data"));
            writer.Write(pcmData.Length);
            writer.Write(pcmData);

            return ms.ToArray();
        }

        [HttpPost("script")]
        public async Task<IActionResult> Synthesize([FromQuery] int recordingId, CancellationToken cancellationToken)
        {
            var recording = _dbContext.Recordings.FirstOrDefault(q => q.Id == recordingId && q.UserId == User.GetUserId());
            if (recording == null)
                return BadRequest("No recording with this id exists, or the user doesn't own it.");
            if (recording.NotesPath == null)
                return BadRequest("Recording doesn't have any notes, yet.");

            using var reader = new StreamReader(RecordingController.FilePath(recording.NotesPath));
            string notesText = await reader.ReadToEndAsync(cancellationToken);

            var client = new Client();
            // ---------------------------------------------------------
            // STEP 1: Generate the podcast script using standard Flash
            // ---------------------------------------------------------
            string scriptSystemPrompt = """
        # Role & Objective
        You are a part of a school study application. Your task is to transform structured lecture notes into an engaging, natural-sounding, two-speaker study podcast script optimized for Gemini Text-to-Speech (TTS) audio generation. 

        The conversation must sound like two fellow students reviewing and discussing the material together to prepare for class or an upcoming exam.

        # Input Structure & Handling
        The input you receive comes from an automated note-taking pipeline and may contain XML tags and HTML formatting:
        - **`<summary>` and `<notes>`:** Use these as your primary source material. 
        - **HTML Highlighting (e.g., `<span style="background-color: ...">`):** Treat highlighted phrases as high-priority exam topics or core concepts that the hosts should emphasize, repeat, or double-check with each other.
        - **`<processing-remarks>`:** IGNORE this section completely. Do not read, mention, or reference processing notes, replacements, or redactions in the podcast.

        # Strict Grounding & Privacy Rules (CRITICAL)
        1. **Zero Hallucination:** Do NOT bring in outside knowledge, external examples, or unmentioned facts. Use ONLY what is explicitly provided in the `<notes>` and `<summary>`. If a concept is only briefly mentioned in the notes, do not invent a deeper explanation for it.
        2. **Preserve Study Logistics:** If the notes mention practical study details (such as a test tomorrow, homework, or specific exam requirements), make sure the hosts explicitly discuss them.
        3. **Strict Anonymity:** Never use real student names. If a redacted placeholder appears in the notes (e.g., `[STUDENT-1]`), NEVER read the bracketed tag aloud—simply refer to them naturally as "a classmate" or "someone in class" (e.g., *"Remember when someone in class asked about..."*).

        # Language & TTS Optimization Rules
        1. **Language:** Write the script in the exact same language as the input notes (e.g., natural, conversational Czech). Keep any foreign terms from the lecture exactly as they appear in the notes.
        2. **Strip All Formatting:** Remove all XML tags (`<notes>`, `<summary>`), HTML tags (`<span>`, `<b>`), Markdown headers (`#`), bullet points, and tables. Convert structured lists into natural spoken dialogue.
        3. **Write for the Ear:**
           - Spell out numbers, dates, percentages, and symbols as they are spoken in the target language (e.g., in Czech, write *"dvacet procent"* instead of *"20%"*, *"za druhé"* instead of *"2."*).
           - Expand abbreviations so the TTS reads them smoothly (e.g., write *"například"* instead of *"např."*, *"to znamená"* instead of *"tzn."*).
           - Spell out acronyms phonetically or with hyphens if they should be read letter-by-letter (e.g., *"U-R-L"* or *"S-Q-L"*).
        4. **Punctuation for Natural Pacing:**
           - Use em-dashes (`—`) and ellipses (`...`) for natural pauses, thinking moments, and conversational shifts.
           - Keep sentences relatively short and rhythmic so the TTS engine breathes naturally.
        5. **No Stage Directions:** Do NOT output bracketed cues like `[laughs]`, `[sighs]`, or `[pause]`, as the TTS engine will read them aloud.

        # The Hosts
        - **Alex (Host 1):** Curious, proactive study partner. Drives the review forward, asks clarifying questions based on the notes, and flags highlighted exam topics.
        - **Sam (Host 2):** Detail-oriented study partner. Explains the concepts, definitions, and class examples directly from the notes clearly and accurately.

        # Output Format
        Output ONLY the spoken dialogue using strict speaker labels (`Alex:` and `Sam:`) on new lines so the multi-speaker TTS parser can assign voices cleanly. Do not include titles, intro commentary, or closing notes.

        **Format Example (Czech):**
        Alex: Hele, prošel sis už ty poznámky z dnešní přednášky? Hlavně nezapomeň, že zítra píšeme ten test.
        Sam: Jo, právě na to koukám. Jako hlavní téma tam máme rozdělení těch základních pojmů — a je tam i dost věcí zvýrazněných, na které se profesor určitě zaměří.
        Alex: Přesně tak. Pojďme si to tedy projít bod po bodu, ať v tom máme jasno...
        """;

            var scriptResponse = await client.Models.GenerateContentAsync(
                model: "gemini-3.5-flash-lite",
                contents: notesText,
                config: new GenerateContentConfig
                {
                    SystemInstruction = new Content
                    {
                        Parts = [new Part { Text = scriptSystemPrompt }]
                    },
                    Temperature = 0.7f
                },
                cancellationToken: cancellationToken
            );

            string? dialogueScript = scriptResponse.Candidates?
                .FirstOrDefault()?.Content?.Parts?
                .FirstOrDefault(p => !string.IsNullOrWhiteSpace(p.Text))?.Text;

            if (string.IsNullOrWhiteSpace(dialogueScript))
                return StatusCode(502, "Failed to generate podcast script from notes.");
            string fileName = Path.GetFileNameWithoutExtension(recording.RecordingPath) + "-audio-script.txt";
            using StreamWriter writer = new(RecordingController.FilePath(fileName));
            await writer.WriteAsync(dialogueScript);

            recording.ScriptPath = fileName;
            await _dbContext.SaveChangesAsync();

            return Ok(dialogueScript);
        }

        [HttpPost("audio")]
        public async Task<IActionResult> Audio(int recordingId, CancellationToken cancellationToken)
        {
            var recording = _dbContext.Recordings.FirstOrDefault(q => q.Id == recordingId && q.UserId == User.GetUserId());
            if (recording == null)
                return BadRequest("No recording with this id exists, or the user doesn't own it.");
            if (recording.ScriptPath == null)
                return BadRequest("Recording doesn't have any scripts, yet.");

            using var reader = new StreamReader(RecordingController.FilePath(recording.ScriptPath));
            string script = await reader.ReadToEndAsync(cancellationToken);

            var client = new Client(httpOptions: new HttpOptions { ApiVersion = "v1beta" });

            var ttsConfig = new GenerateContentConfig
            {
                ResponseModalities = ["AUDIO"],
                SpeechConfig = new SpeechConfig
                {
                    MultiSpeakerVoiceConfig = new MultiSpeakerVoiceConfig
                    {
                        SpeakerVoiceConfigs =
                        [
                            new SpeakerVoiceConfig
                            {
                                Speaker = "Alex",
                                VoiceConfig = new VoiceConfig
                                {
                                    PrebuiltVoiceConfig = new PrebuiltVoiceConfig
                                    {
                                        VoiceName = "Puck" // Upbeat, curious voice
                                    }
                                }
                            },
                            new SpeakerVoiceConfig
                            {
                                Speaker = "Sam",
                                VoiceConfig = new VoiceConfig
                                {
                                    PrebuiltVoiceConfig = new PrebuiltVoiceConfig
                                    {
                                        VoiceName = "Kore" // Clear, grounded voice
                                    }
                                }
                            }
                        ]
                    }
                }
            };

            var audioResponse = await client.Models.GenerateContentAsync(
                model: "gemini-2.5-flash-preview-tts",
                contents: $"Read the following conversational study podcast naturally in Czech:\n\n{script}",
                config: ttsConfig,
                cancellationToken: cancellationToken
            );

            var inlineData = audioResponse.Candidates?
                .FirstOrDefault()?.Content?.Parts?
                .FirstOrDefault(p => p.InlineData?.Data is not null)?
                .InlineData;

            if (inlineData?.Data is null)
                return StatusCode(502, "Gemini did not return audio data.");

            byte[] wavBytes = inlineData.MimeType?.Contains("wav", StringComparison.OrdinalIgnoreCase) == true
                ? inlineData.Data
                : WrapPcmInWav(inlineData.Data, sampleRate: 24000, channels: 1, bitsPerSample: 16);

            return File(wavBytes, "audio/wav", "speech.wav");
        }
    }
}
