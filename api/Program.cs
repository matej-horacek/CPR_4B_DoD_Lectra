using api.Data;
using api.Data.Entities;
using api.Services;
using Microsoft.EntityFrameworkCore;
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
    options.KnownNetworks.Clear();
    options.KnownProxies.Clear();
});
builder.Services.AddScoped<RecordingService>();
builder.Services.AddScoped<SubjectService>();

builder.Services.AddDbContext<AppDbContext>(o => o
    .UseNpgsql(connectionString)
    .UseSnakeCaseNamingConvention());

builder.Services.AddIdentityCore<User>()
    .AddEntityFrameworkStores<AppDbContext>();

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
builder.Services.AddOpenApi();

var app = builder.Build();

app.UseForwardedHeaders();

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

app.MapGet("/health", () => Results.Ok());   // Docker healthcheck
app.MapControllers();
app.Run();
