namespace api.Data.Entities;

public enum ProcessingStep
{
    Transcription,
    Extraction,
    WritingScript,
    CreatingAudio,
    Done,
}

public enum UserRole
{
    Admin,
    User,
}
