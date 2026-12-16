using api.Controllers;
using api.Data;
using api.Data.Entities;
using Google.GenAI;
using Google.GenAI.Types;
using Microsoft.EntityFrameworkCore;
using System.Diagnostics;
using System.Text;

namespace api.Services
{
    public class GeminiService
    {

        private readonly IServiceScopeFactory _scopeFactory;

        public GeminiService(IServiceScopeFactory scopeFactory)
        {
            _scopeFactory = scopeFactory;
        }

        public async Task TakeNotes(Recording recording, string transcriptPath, string model = "gemini-3.5-flash-lite")
        {
            using var reader = new StreamReader(transcriptPath);
            string text = await reader.ReadToEndAsync();

            var client = new Client();
            var generateContentConfig = new GenerateContentConfig
            {
                // ... your existing config ...
                Temperature = 0.1,
            };

            var response = await client.Models.GenerateContentAsync(
                model: model,
                contents: text,
                config: generateContentConfig
            );

            string? summary = response.Text;
            if (summary == null)
            {
                await TakeNotes(recording, transcriptPath, model);
                return;
            }
            using (var scope = _scopeFactory.CreateScope())
            {
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                try
                {
                    // Re-attach or fetch the recording in the new context so EF tracks it properly
                    db.Attach(recording);
                    await recording.UpdateState(RecordingState.OK | RecordingState.Note, db);

                    var destPath = PathUtil.GetNotePath(recording.FileGUID);
                    using (StreamWriter streamWriter = new(destPath))
                    {
                        await streamWriter.WriteAsync(summary);
                    }
                }
                catch (Exception e)
                {
                    ILogger logger = scope.ServiceProvider.GetRequiredService<ILogger>();
                    logger.LogError(e.ToString());
                    // Log your exception here so failures aren't silently swallowed
                }
            }
            await CreateScript(recording);
        }

        public async Task CreateScript(Recording recording)
        {
            using var reader = new StreamReader(PathUtil.GetNotePath(recording.FileGUID));
            string notesText = await reader.ReadToEndAsync();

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
                }
            );

            string? dialogueScript = scriptResponse.Candidates?
                .FirstOrDefault()?.Content?.Parts?
                .FirstOrDefault(p => !string.IsNullOrWhiteSpace(p.Text))?.Text;

            if (string.IsNullOrWhiteSpace(dialogueScript))
            {
                CreateScript(recording);
                return;
            }


            using (var scope = _scopeFactory.CreateScope())
            {
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                try
                {
                    // Re-attach or fetch the recording in the new context so EF tracks it properly
                    db.Attach(recording);
                    await recording.UpdateState(RecordingState.OK | RecordingState.Script, db);

                    string path = PathUtil.GetScriptPath(recording.FileGUID);
                    using StreamWriter writer = new(path);
                    await writer.WriteAsync(dialogueScript);
                }
                catch (Exception e)
                {
                    ILogger logger = scope.ServiceProvider.GetRequiredService<ILogger>();
                    logger.LogError(e.ToString());
                    // Log your exception here so failures aren't silently swallowed
                }
            }

            await CreateAudio(recording);
        }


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

        public async Task CreateAudio(Recording recording)
        {
            using var reader = new StreamReader(PathUtil.GetScriptPath(recording.FileGUID));
            string script = await reader.ReadToEndAsync(/*cancellationToken*/);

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
                config: ttsConfig//,
                //cancellationToken: cancellationToken
            );

            var inlineData = audioResponse.Candidates?
                .FirstOrDefault()?.Content?.Parts?
                .FirstOrDefault(p => p.InlineData?.Data is not null)?
                .InlineData;

            if (inlineData?.Data is null)
            {
                CreateAudio(recording);
                return;
            }

            byte[] wavBytes = inlineData.MimeType?.Contains("wav", StringComparison.OrdinalIgnoreCase) == true
                ? inlineData.Data
                : WrapPcmInWav(inlineData.Data, sampleRate: 24000, channels: 1, bitsPerSample: 16);



            using (var scope = _scopeFactory.CreateScope())
            {
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                try
                {
                    // Re-attach or fetch the recording in the new context so EF tracks it properly
                    db.Attach(recording);
                    await recording.UpdateState(RecordingState.OK | RecordingState.Voice, db);

                    var destPath = PathUtil.GetNotePath(recording.FileGUID);

                    await System.IO.File.WriteAllBytesAsync(PathUtil.GetPodcastPath(recording.FileGUID), wavBytes);
                }
                catch (Exception e)
                {
                    ILogger logger = scope.ServiceProvider.GetRequiredService<ILogger>();
                    logger.LogError(e.ToString());
                    // Log your exception here so failures aren't silently swallowed
                }
            }
        }
    }
}
