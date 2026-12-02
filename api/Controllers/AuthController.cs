using api.Models;
using api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace api.Controllers
{
    [ApiController, Route("auth")]
    public class AuthController(AuthService authService) : Controller
    {
        [HttpPost("register")]
        [AllowAnonymous]
        public async Task<AuthResponse> Register([FromBody] RegisterRequest request) =>
            await authService.RegisterAsync(request);

        [HttpPost("login")]
        [AllowAnonymous]
        public async Task<AuthResponse> Login([FromBody] LoginRequest request) =>
            await authService.LoginAsync(request);

        [HttpGet("me")]
        [Authorize]
        public async Task<UserDTO> Me() =>
            (await authService.GetUserAsync(User.GetUserId())).Dto();
    }
}
