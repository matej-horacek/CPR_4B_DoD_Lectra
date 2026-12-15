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
            // summary.ToString() });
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

        [HttpPost("audio")]
        public async Task<IActionResult> CreateAudio(int recordingId, CancellationToken cancellationToken)
        {
            var recording = _dbContext.Recordings.FirstOrDefault(q => q.Id == recordingId && q.UserId == User.GetUserId());
            if (recording == null)
                return BadRequest("No recording with this id exists, or the user doesn't own it.");

            _geminiService.CreateAudio(recording);

            return Accepted();
            //return File(wavBytes, "audio/wav", "speech.wav");
        }
    }
}
