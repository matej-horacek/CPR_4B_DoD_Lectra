using api.Data.Entities;

namespace api.Models;

public static class EntityMapping
{
    public static RecordingDTO Dto(this Recording recording)
    {
        return new RecordingDTO(
            recording.Id,
            recording.UserId,
            recording.SubjectId,
            recording.Title,
            recording.RecordingPath,
            recording.TranscriptPath,
            recording.CreatedAt
        );
    }
    
    public static UserDTO Dto(this User user)
    {
        return new UserDTO(
            user.Id,
            user.Email ?? string.Empty,
            user.Role,
            user.CreatedAt
        );
    }

    public static SubjectDTO Dto(this Subject subject)
    {
        return new SubjectDTO(
            subject.Id,
            subject.Name
        );
    }
}