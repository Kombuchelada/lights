using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Threading.Channels;

namespace Lumessa.Api;

/// <summary>
/// Anonymous usage counting: how many sessions start and how many reach a client.
/// Best effort — recording never blocks or fails the caller.
/// </summary>
public interface IUsageEvents
{
    /// <summary>Count <paramref name="name"/> once for <paramref name="sessionId"/>.</summary>
    void Record(string name, string sessionId);
}

/// <summary>
/// Sends usage events to GoatCounter's <c>/api/v0/count</c> as events, keyed by the
/// Lumessa session id (GoatCounter uses it only to group, and doesn't store it), so a
/// refresh that rejoins the same session counts once. No IP, user agent, or other
/// personal data is sent. Off unless both <c>GoatCounter:Url</c> and
/// <c>GoatCounter:Token</c> are set, so dev and tests never report.
/// </summary>
public sealed class GoatCounterUsageEvents : BackgroundService, IUsageEvents
{
    public const string HttpClientName = "goatcounter";

    /// <summary>GoatCounter accepts up to 100 hits per request.</summary>
    private const int MaxBatch = 100;

    private readonly Channel<Hit> _queue = Channel.CreateBounded<Hit>(
        new BoundedChannelOptions(1000) { FullMode = BoundedChannelFullMode.DropWrite, SingleReader = true });

    private readonly IHttpClientFactory _http;
    private readonly ILogger<GoatCounterUsageEvents> _logger;
    private readonly Uri? _countUrl;
    private readonly string? _token;

    public GoatCounterUsageEvents(IHttpClientFactory http, IConfiguration config, ILogger<GoatCounterUsageEvents> logger)
    {
        _http = http;
        _logger = logger;
        _token = config["GoatCounter:Token"];
        if (Uri.TryCreate(config["GoatCounter:Url"], UriKind.Absolute, out var site) && !string.IsNullOrWhiteSpace(_token))
        {
            _countUrl = new Uri(site, "/api/v0/count");
        }
    }

    public void Record(string name, string sessionId)
    {
        if (_countUrl is not null)
        {
            _queue.Writer.TryWrite(new Hit(name, sessionId));
        }
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (_countUrl is null)
        {
            return;
        }

        await foreach (var first in _queue.Reader.ReadAllAsync(stoppingToken))
        {
            var hits = new List<Hit> { first };
            while (hits.Count < MaxBatch && _queue.Reader.TryRead(out var next))
            {
                hits.Add(next);
            }

            try
            {
                // A sized body, not JsonContent's chunked stream: GoatCounter rejects chunked requests.
                using var request = new HttpRequestMessage(HttpMethod.Post, _countUrl)
                {
                    Content = new StringContent(JsonSerializer.Serialize(new CountRequest(hits)), Encoding.UTF8, "application/json"),
                };
                request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _token);
                using var response = await _http.CreateClient(HttpClientName).SendAsync(request, stoppingToken);
                if (!response.IsSuccessStatusCode)
                {
                    _logger.LogWarning("GoatCounter refused {Count} usage events: {Status}", hits.Count, (int)response.StatusCode);
                }
            }
            catch (Exception ex) when (ex is not OperationCanceledException || !stoppingToken.IsCancellationRequested)
            {
                _logger.LogWarning(ex, "Could not send {Count} usage events to GoatCounter", hits.Count);
            }
        }
    }

    /// <summary>One <c>/api/v0/count</c> hit: an event named <see cref="Path"/>.</summary>
    private sealed record Hit(
        [property: JsonPropertyName("path")] string Path,
        [property: JsonPropertyName("session")] string Session)
    {
        [JsonPropertyName("event")]
        public bool Event => true;
    }

    /// <summary>The <c>/api/v0/count</c> body. An empty filter: there are no IPs to filter on.</summary>
    private sealed record CountRequest([property: JsonPropertyName("hits")] IReadOnlyList<Hit> Hits)
    {
        [JsonPropertyName("filter")]
        public string[] Filter => [];
    }
}
