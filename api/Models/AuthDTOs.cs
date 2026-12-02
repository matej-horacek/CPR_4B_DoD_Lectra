using api.Data.Entities;

namespace api.Models;

public record RegisterRequest(string Email, string Password);

public record LoginRequest(string Email, string Password);

public record UserDTO(int Id, string Email, UserRole Role, DateTimeOffset CreatedAt);

public record AuthResponse(string AccessToken, DateTimeOffset ExpiresAt, UserDTO User);
