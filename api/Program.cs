using System.Text;
using api.Data;
using api.Data.Entities;
using api.Services;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi;
using Npgsql;
using Scalar.AspNetCore;
using Microsoft.AspNetCore.HttpOverrides;



var builder = WebApplication.CreateBuilder(args);
var cfg = builder.Configuration;

var connectionString = new NpgsqlConnectionStringBuilder
{
    Host     = cfg["POSTGRES_HOST"] ?? "localhost",
    Port     = int.Parse(cfg["POSTGRES_PORT"] ?? "5432"),
    Database = cfg["POSTGRES_DB"] ?? "lectora",
    Username = cfg["POSTGRES_USER"] ?? "postgres",
    Password = cfg["POSTGRES_PASSWORD"] ?? "postgres",
}.ConnectionString;

builder.Services.Configure<ForwardedHeadersOptions>(options =>
{
    options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    // Clear known networks/proxies so it trusts your Docker/reverse-proxy network
    options.KnownIPNetworks.Clear();
    options.KnownProxies.Clear();
});
var myAllowSpecificOrigins = "_myAllowSpecificOrigins";

builder.Services.AddCors(options =>
{
    options.AddPolicy(name: myAllowSpecificOrigins,
        policy =>
        {
            policy.AllowAnyOrigin()// Replace with your frontend URL
                  .AllowAnyHeader()
                  .AllowAnyMethod();
                  //.AllowCredentials(); // Only include if your frontend sends cookies/auth credentials
        });
});

PathUtil.Init();


builder.Services.AddScoped<RecordingService>();
builder.Services.AddScoped<ProcessingService>();
builder.Services.AddScoped<GeminiService>();
builder.Services.AddScoped<SubjectService>();
builder.Services.AddScoped<AuthService>();

builder.Services.AddDbContext<AppDbContext>(o => o
    .UseNpgsql(connectionString)
    .UseSnakeCaseNamingConvention());
builder.Services.AddIdentityCore<User>(o =>
        {
            o.User.RequireUniqueEmail = true;
            o.Password.RequireNonAlphanumeric = false;
            o.Password.RequireUppercase = false;
            o.Password.RequireLowercase = false;
            o.Password.RequireDigit = false;
        }
    )
    .AddEntityFrameworkStores<AppDbContext>();

var jwtSecret = cfg["JWT_SECRET"] ?? throw new ArgumentException("JWT_SECRET not found");
if (Encoding.UTF8.GetByteCount(jwtSecret) < 32)
    throw new ArgumentException("JWT_SECRET must be at least 32 bytes long");

builder.Services
    .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(o =>
    {
        o.MapInboundClaims = false;
        o.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidIssuer = cfg["JWT_ISSUER"] ?? throw new ArgumentException("JWT_ISSUER not found"),
            ValidateAudience = true,
            ValidAudience = cfg["JWT_AUDIENCE"] ?? throw new ArgumentException("JWT_AUDIENCE not found"),
            ValidateLifetime = true,
            ValidateIssuerSigningKey = true,
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtSecret)),
            ClockSkew = TimeSpan.FromMinutes(1),
            NameClaimType = JwtRegisteredClaimNames.Sub,
            RoleClaimType = "role",
        };
    });
builder.Services.AddAuthorization();

builder.Services.AddProblemDetails();
builder.Services.AddExceptionHandler<ServiceExceptionHandler>();


builder.Services.AddHttpClient<IWhisperClient, WhisperClient>((sp, client) =>
{
    var whisperUrl = cfg["WHISPER_URL"] ?? "http://localhost:8000";
    if (!whisperUrl.EndsWith('/'))
    {
        whisperUrl += "/";
    }
    client.BaseAddress = new Uri(whisperUrl);
    // /transcribe returns 202 immediately; timeout only covers audio upload transfer
    client.Timeout = TimeSpan.FromMinutes(5);
});

builder.Services.AddControllers();
builder.Services.AddOpenApi(o => o.AddDocumentTransformer((doc, _, _) =>
{
    doc.Components ??= new OpenApiComponents();
    doc.Components.SecuritySchemes ??= new Dictionary<string, IOpenApiSecurityScheme>();
    doc.Components.SecuritySchemes["Bearer"] = new OpenApiSecurityScheme
    {
        Type = SecuritySchemeType.Http,
        Scheme = "bearer",
        BearerFormat = "JWT",
    };
    doc.Security ??= [];
    doc.Security.Add(new OpenApiSecurityRequirement
    {
        [new OpenApiSecuritySchemeReference("Bearer", doc)] = [],
    });
    return Task.CompletedTask;
}));

var app = builder.Build();

app.UseForwardedHeaders();
app.UseCors(myAllowSpecificOrigins);

using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    db.Database.Migrate();
    if(db.Users.Count() == 0)
        db.Users.Add(new() { Id = 1});
}

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
    app.MapScalarApiReference();
}

app.UseExceptionHandler();

app.UseAuthentication();
app.UseAuthorization();

app.MapGet("/health", () => Results.Ok());   // Docker healthcheck
app.MapControllers();
app.Run();
