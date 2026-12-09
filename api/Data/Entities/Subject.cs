namespace api.Data.Entities;

public class Subject
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public string Name { get; set; } = null!;

    public User User { get; set; } = null!;
    public ICollection<Recording> Recordings { get; set; } = [];
}
