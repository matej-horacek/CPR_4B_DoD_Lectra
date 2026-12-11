namespace api.Data.Entities;

public class Recording
{
    public int Id { get; set; }
    public int? UserId { get; set; }
    public int SubjectId { get; set; }
    public string Title { get; set; } = null!;
    public string RecordingPath { get; set; } = null!;
    public string? TranscriptPath { get; set; }
    public string? NotesPath { get; set; }
    public string? ScriptPath { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;

    public User? User { get; set; }
    public Subject Subject { get; set; } = null!;
    public ICollection<ProcessingResult> ProcessingResults { get; set; } = [];
}
