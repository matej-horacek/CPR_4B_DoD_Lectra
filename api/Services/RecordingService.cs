using api.Data;
using api.Data.Entities;
using api.Models;
using Microsoft.EntityFrameworkCore;

namespace api.Services;

public class RecordingService
{
    AppDbContext db;

    

    public RecordingService(AppDbContext db)
    {
        this.db = db;

        Console.Write("init!");
    }


    public async Task<IEnumerable<Recording>> GetRecordingsAsync(CancellationToken ct)
    {
        return await db.Recordings.ToListAsync(ct);
    }

    public async Task<Recording?> GetRecordingByIdAsync(int id, CancellationToken ct)
    {
        return await db.Recordings.FirstOrDefaultAsync(r => r.Id == id, ct);
    }
    
    public async Task<Recording?> GetRecordingByIdAsync(int id, int userId, CancellationToken ct)
    {
        return await db.Recordings.FirstOrDefaultAsync(r => r.Id == id && r.UserId == userId, ct);
    }

    public async Task<RecordingDTO> SaveRecordingAsync(
        IFormFile file,
        int userId,
        int subjectId,
        string title,
        CancellationToken ct
    )
    {
        var ext = Path.GetExtension(file.FileName);
        if (string.IsNullOrWhiteSpace(ext))
            throw new Exception("no extension");

        Guid guid = Guid.CreateVersion7();

        string newDir = PathUtil.GetDirectory(guid.ToString());
        Directory.CreateDirectory(newDir);

        await using (var destination = new FileStream(
            PathUtil.GetSoundPathDir(newDir, ext),
            FileMode.CreateNew,
            FileAccess.Write,
            FileShare.None,
            bufferSize: 81920,
            useAsync: true
        ))
        {
            await file.CopyToAsync(destination, ct);
        }

        var entity = new Recording
        {
            FileGUID = guid.ToString(),
            UserId = userId,
            SubjectId = subjectId,
            Title = title,
            Extension = ext
        };

        db.Recordings.Add(entity);
        await db.SaveChangesAsync(ct);
        await entity.UpdateState(RecordingState.OK | RecordingState.Upload, db);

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
