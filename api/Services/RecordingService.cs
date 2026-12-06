using api.Data;
using api.Data.Entities;
using api.Models;
using Microsoft.EntityFrameworkCore;

namespace api.Services;

public class RecordingService(AppDbContext db)
{
    public async Task<IEnumerable<Recording>> GetRecordingsAsync(CancellationToken ct)
    {
        return await db.Recordings.ToListAsync(ct);
    }

    public async Task<Recording?> GetRecordingByIdAsync(int id, CancellationToken ct)
    {
        return await db.Recordings.FirstOrDefaultAsync(r => r.Id == id, ct);
    }

    public async Task<RecordingDTO> SaveRecordingAsync(
        string filePath,
        int userId,
        int subjectId,
        string title,
        CancellationToken ct
    )
    {
        var entity = new Recording
        {
            UserId = userId,
            SubjectId = subjectId,
            Title = title,
            RecordingPath = filePath,
        };

        db.Recordings.Add(entity);
        await db.SaveChangesAsync(ct);

        return entity.Dto();
    }

    public async Task UpdateRecordingAsync(Recording recording, CancellationToken ct)
    {
        db.Recordings.Update(recording);
        await db.SaveChangesAsync(ct);
    }

    public async Task DeleteRecordingAsync(Recording recording, CancellationToken ct)
    {
        db.Recordings.Remove(recording);
        await db.SaveChangesAsync(ct);
    }
}
