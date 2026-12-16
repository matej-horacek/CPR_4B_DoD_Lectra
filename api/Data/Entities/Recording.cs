namespace api.Data.Entities;

[Flags]
public enum RecordingState
{
    OK = 0,
    Running = 1,
    Fail = 1 << 1,

    // while(((val >> 10) & 0x1) != 1)
    Upload = 1 << 10,
    Transcribe = 1 << 11,
    Note = 1 << 12,
    Script = 1 << 13,
    Voice = 1 << 14
}

public class Recording
{
    public int Id { get; set; }
    public string FileGUID { get; set; }

    public int? UserId { get; set; }
    public int SubjectId { get; set; }
    public string Title { get; set; } = null!;
    public string Extension { get; set; } = null!;
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;

    public User? User { get; set; }
    public Subject Subject { get; set; } = null!;
    public ICollection<ProcessingResult> ProcessingResults { get; set; } = [];

    public DateTimeOffset LastChange { get; private set; } = DateTimeOffset.UtcNow;
    public RecordingState RecordingState { get; private set; }

    public async Task UpdateState(RecordingState newState, AppDbContext appDbContext)
    {
        RecordingState = newState;
        LastChange = DateTimeOffset.UtcNow;
        await appDbContext.SaveChangesAsync();
    }
}
