using api.Data;
using api.Data.Entities;
using Microsoft.EntityFrameworkCore;

namespace api.Services;

public class SubjectService(AppDbContext db)
{
    public async Task<IEnumerable<Subject>> GetSubjectsAsync(int userId, CancellationToken ct)
    {
        return await db.Subjects.Where(s => s.UserId == userId).ToListAsync(ct);
    }

    public async Task<Subject> GetSubjectByIdAsync(int id, int userId, CancellationToken ct)
    {
        var subject = await db.Subjects.FirstOrDefaultAsync(s => s.Id == id && s.UserId == userId, ct);

        return subject ?? throw new NotFoundException($"Subject with id {id} not found");
    }

    public async Task EnsureOwnedAsync(int id, int userId, CancellationToken ct)
    {
        if (!await db.Subjects.AnyAsync(s => s.Id == id && s.UserId == userId, ct))
            throw new NotFoundException($"Subject with id {id} not found");
    }

    public async Task<Subject> CreateSubjectAsync(string name, int userId, CancellationToken ct)
    {
        var subject = new Subject
        {
            Name = name,
            UserId = userId,
        };

        db.Subjects.Add(subject);
        await db.SaveChangesAsync(ct);

        return subject;
    }

    public async Task<Subject> RenameSubjectAsync(int id, string newName, int userId, CancellationToken ct)
    {
        var subject = await GetSubjectByIdAsync(id, userId, ct);

        subject.Name = newName;
        await db.SaveChangesAsync(ct);

        return subject;
    }

    public async Task DeleteSubjectAsync(int id, int userId, CancellationToken ct)
    {
        var subject = await GetSubjectByIdAsync(id, userId, ct);

        db.Subjects.Remove(subject);

        await db.SaveChangesAsync(ct);
    }
}
