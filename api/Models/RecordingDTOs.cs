using api.Data.Entities;

namespace api.Models;

public record RecordingDTO(
    int Id,
    int? UserId,
    int SubjectId,
    string Title,
    DateTimeOffset CreatedAt
);

public record RecordingUploadRequest(int SubjectId, string Title);
