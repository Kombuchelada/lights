using System.Text.Json;
using System.Text.Json.Serialization;
using Lumessa.Api;
using Lumessa.Core;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddSingleton<ISessionStore, InMemorySessionStore>();

// Anonymous usage counts → GoatCounter (off unless GoatCounter__Url + GoatCounter__Token are set).
builder.Services.AddHttpClient(GoatCounterUsageEvents.HttpClientName, c => c.Timeout = TimeSpan.FromSeconds(10));
builder.Services.AddSingleton<GoatCounterUsageEvents>();
builder.Services.AddSingleton<IUsageEvents>(sp => sp.GetRequiredService<GoatCounterUsageEvents>());
builder.Services.AddHostedService(sp => sp.GetRequiredService<GoatCounterUsageEvents>());

builder.Services
    .AddSignalR()
    .AddJsonProtocol(options =>
    {
        options.PayloadSerializerOptions.PropertyNamingPolicy = JsonNamingPolicy.CamelCase;
        options.PayloadSerializerOptions.DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull;
    });

builder.Services.ConfigureHttpJsonOptions(options =>
{
    options.SerializerOptions.PropertyNamingPolicy = JsonNamingPolicy.CamelCase;
    options.SerializerOptions.DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull;
});

// CORS: the management (4200) and client (5173) dev servers call the API and hub
// from other origins. In prod, Caddy serves the front-ends same-origin so CORS
// isn't exercised — but we keep a tight allowlist regardless. Origins come from
// the Cors__AllowedOrigins env var (comma/space-separated); dev defaults included.
const string CorsPolicy = "lumessa-cors";
var allowedOrigins = (builder.Configuration["Cors:AllowedOrigins"] ?? string.Empty)
    .Split([',', ' ', ';'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
    .Concat(["http://localhost:4200", "http://localhost:5173", "https://app.lumessa.xyz", "https://join.lumessa.xyz"])
    .Distinct(StringComparer.OrdinalIgnoreCase)
    .ToArray();
builder.Services.AddCors(options =>
{
    options.AddPolicy(CorsPolicy, policy => policy
        .WithOrigins(allowedOrigins)
        .AllowAnyHeader()
        .AllowAnyMethod()
        .AllowCredentials());
});

var app = builder.Build();

app.UseCors(CorsPolicy);

app.MapGet("/healthz", () => Results.Ok(new { status = "ok" }));

// Controller creates a session and receives a code + QR-able join URL, plus the
// controller token that alone grants the controller role (never put in joinUrl).
app.MapPost("/api/sessions", (ISessionStore store, IUsageEvents usage, IConfiguration config) =>
{
    var session = store.Create(TimeSpan.FromHours(1));
    usage.Record("session-created", session.Id);
    var clientBase = (config["Client:BaseUrl"] ?? "http://localhost:5173").TrimEnd('/');
    return Results.Ok(new CreateSessionResponse(
        SessionId: session.Id,
        Code: session.Code,
        JoinUrl: $"{clientBase}/?code={session.Code}",
        ExpiresAt: session.ExpiresAt,
        ControllerToken: session.ControllerToken));
});

// Lightweight existence check for the client's manual code entry.
app.MapGet("/api/sessions/{code}", (string code, ISessionStore store) =>
{
    var session = store.GetByCode(code);
    return session is null
        ? Results.NotFound(new { error = "not_found" })
        : Results.Ok(new { sessionId = session.Id, expiresAt = session.ExpiresAt });
});

app.MapHub<ControlHub>("/hubs/control");

app.Run();
