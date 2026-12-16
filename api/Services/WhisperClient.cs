using System.Net.Http.Headers;
using System.Text.Json;

namespace api.Services;

public class WhisperClient : IWhisperClient
{
    private readonly HttpClient _httpClient;
    private readonly ILogger<WhisperClient> _logger;
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNameCaseInsensitive = true,
        PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower
    };

    public WhisperClient(HttpClient httpClient, ILogger<WhisperClient> logger)
    {
        _httpClient = httpClient;
        _logger = logger;
    }

    public async Task<WhisperJobAcceptedResponse> EnqueueTranscriptionAsync(
        Stream audioStream, 
        string fileName, 
        string callbackUrl, 
        string? jobId = null,
        string? language = null, 
        string? model = null, 
        CancellationToken ct = default)
    {
        using var form = CreateMultipartForm(audioStream, fileName, callbackUrl, jobId.ToString(), language, model);

        _logger.LogInformation(
            "Submitting audio file {FileName} to Whisper service at {BaseAddress}transcribe (callback: {CallbackUrl})...",
            fileName, _httpClient.BaseAddress, callbackUrl);

        HttpResponseMessage response;
        try
        {
            response = await _httpClient.PostAsync("transcribe", form, ct);
        }
        catch (HttpRequestException ex)
        {
            _logger.LogError(ex, "Failed to connect to Whisper service at {BaseAddress}", _httpClient.BaseAddress);
            throw new WhisperException($"Unable to contact Whisper service: {ex.Message}", innerException: ex);
        }

        if (!response.IsSuccessStatusCode)
        {
            var errorContent = await response.Content.ReadAsStringAsync(ct);
            _logger.LogError("Whisper service returned error {StatusCode}: {Error}", response.StatusCode, errorContent);
            throw new WhisperException($"Whisper service error ({(int)response.StatusCode}): {errorContent}", (int)response.StatusCode);
        }

        var jsonStream = await response.Content.ReadAsStreamAsync(ct);
        var result = await JsonSerializer.DeserializeAsync<WhisperJobAcceptedResponse>(jsonStream, JsonOptions, ct);

        if (result == null)
        {
            throw new WhisperException("Received empty response from Whisper service.");
        }

        _logger.LogInformation("Whisper queued transcription job {JobId} for {FileName} (status: {Status})",
            result.JobId, fileName, result.Status);

        return result;
    }

    private static MultipartFormDataContent CreateMultipartForm(
        Stream audioStream,
        string fileName,
        string callbackUrl,
        string? jobId,
        string? language,
        string? model)
    {
        var form = new MultipartFormDataContent();

        var streamContent = new StreamContent(audioStream);
        streamContent.Headers.ContentType = new MediaTypeHeaderValue("application/octet-stream");
        form.Add(streamContent, "file", fileName);

        form.Add(new StringContent("json"), "format");
        form.Add(new StringContent(callbackUrl), "callback_url");

        if (!string.IsNullOrWhiteSpace(jobId))
        {
            form.Add(new StringContent(jobId), "job_id");
        }

        if (!string.IsNullOrWhiteSpace(model))
        {
            form.Add(new StringContent(model), "model");
        }

        if (!string.IsNullOrWhiteSpace(language))
        {
            form.Add(new StringContent(language), "language");
        }

        return form;
    }
}
