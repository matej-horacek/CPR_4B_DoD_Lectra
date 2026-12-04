using System.Security.Claims;
using System.Text;
using api.Data.Entities;
using api.Models;
using Microsoft.AspNetCore.Identity;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;

namespace api.Services;

public class AuthService(UserManager<User> userManager, IConfiguration cfg)
{
    public async Task<AuthResponse> RegisterAsync(RegisterRequest request)
    {
        var user = new User
        {
            UserName = request.Email,
            Email = request.Email,
        };

        var result = await userManager.CreateAsync(user, request.Password);
        if (!result.Succeeded)
        {
            var messages = result.Errors
                .Where(e => e.Code != nameof(IdentityErrorDescriber.DuplicateUserName))
                .Select(e => e.Description);

            throw new InvalidRequestException(string.Join(" ", messages));
        }
        
        return CreateAuthResponse(user);
    }

    public async Task<AuthResponse> LoginAsync(LoginRequest request)
    {
        var user = await userManager.FindByEmailAsync(request.Email);
        if (user is null || !await userManager.CheckPasswordAsync(user, request.Password))
            throw new UnauthorizedException("Invalid email or password.");

        return CreateAuthResponse(user);
    }

    public async Task<User> GetUserAsync(int id) =>
        await userManager.FindByIdAsync(id.ToString())
        ?? throw new UnauthorizedException("The user this token belongs to no longer exists.");

    private AuthResponse CreateAuthResponse(User user)
    {
        var issuer = cfg["JWT_ISSUER"] ?? throw new ArgumentException("JWT_ISSUER not found");
        var audience = cfg["JWT_AUDIENCE"] ?? throw new ArgumentException("JWT_AUDIENCE not found");
        var secret = cfg["JWT_SECRET"] ?? throw new ArgumentException("JWT_SECRET not found");
        var expiresMinutes = int.Parse(cfg["JWT_EXPIRES_MINUTES"] ?? "60");

        var expiresAt = DateTimeOffset.UtcNow.AddMinutes(expiresMinutes);

        var descriptor = new SecurityTokenDescriptor
        {
            Issuer = issuer,
            Audience = audience,
            Expires = expiresAt.UtcDateTime,
            Subject = new ClaimsIdentity(
                [
                    new Claim(JwtRegisteredClaimNames.Sub, user.Id.ToString()),
                    new Claim(JwtRegisteredClaimNames.Email, user.Email ?? string.Empty),
                    new Claim(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString()),
                    new Claim("role", user.Role.ToString()),
                ]
            ),
            SigningCredentials = new SigningCredentials(
                new SymmetricSecurityKey(Encoding.UTF8.GetBytes(secret)),
                SecurityAlgorithms.HmacSha256
            ),
        };

        var token = new JsonWebTokenHandler().CreateToken(descriptor);

        return new AuthResponse(token, expiresAt, user.Dto());
    }
}
