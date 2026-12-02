using System.Security.Claims;
using api.Services;
using Microsoft.IdentityModel.JsonWebTokens;

namespace api.Controllers;

public static class ClaimsPrincipalExtensions
{
    public static int GetUserId(this ClaimsPrincipal principal)
    {
        var value =
            principal.FindFirstValue(JwtRegisteredClaimNames.Sub)
            ?? principal.FindFirstValue(ClaimTypes.NameIdentifier);

        return int.TryParse(value, out var id)
            ? id
            : throw new UnauthorizedException("Access token does not contain a valid user id.");
    }
}
