using System.Net;
using System.Text.Json;
using System.Threading.Channels;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace Lumessa.Api.Tests;

/// <summary>
/// Usage counting as GoatCounter receives it: the real API with GoatCounter configured,
/// and the outbound HTTP captured where it would leave the process.
/// </summary>
public class UsageEventsTests(UsageEventsTests.ReportingHubServer server) : IClassFixture<UsageEventsTests.ReportingHubServer>
{
    [Fact]
    public async Task SessionStartAndClientJoin_AreCountedPerSession()
    {
        var session = await server.CreateSessionAsync();
        var created = await server.GoatCounter.NextHitAsync();

        var client = await server.JoinAsClientAsync(session);
        await client.DisposeAsync();
        await using var rejoined = await server.JoinAsClientAsync(session);
        var joined = await server.GoatCounter.NextHitAsync();
        var rejoinedHit = await server.GoatCounter.NextHitAsync();

        Assert.Equal(new SentHit("session-created", true, session.SessionId), created);
        Assert.Equal(new SentHit("client-joined", true, session.SessionId), joined);
        // Same session key, so GoatCounter counts the rejoin (e.g. a refresh) once.
        Assert.Equal(joined, rejoinedHit);
    }

    public sealed record SentHit(string Path, bool Event, string Session);

    public sealed class ReportingHubServer() : HubServer(web =>
    {
        web.UseSetting("GoatCounter:Url", "https://example.goatcounter.com");
        web.UseSetting("GoatCounter:Token", "test-token");
        web.ConfigureTestServices(services => services
            .AddHttpClient(GoatCounterUsageEvents.HttpClientName)
            .ConfigurePrimaryHttpMessageHandler(() => Recorder));
    })
    {
        // Static: the base constructor's callback runs before instance fields exist.
        private static readonly RecordingHandler Recorder = new();

        public RecordingHandler GoatCounter => Recorder;
    }

    /// <summary>Stands in for goatcounter.com: queues the hits of each authenticated count call.</summary>
    public sealed class RecordingHandler : HttpMessageHandler
    {
        private readonly Channel<SentHit> _hits = Channel.CreateUnbounded<SentHit>();

        public async Task<SentHit> NextHitAsync()
        {
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(5));
            return await _hits.Reader.ReadAsync(timeout.Token);
        }

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            // A failed check here would only be logged by the sender, so fail the reader instead.
            // GoatCounter rejects a chunked body, so the request must carry its length.
            var sized = request.Content?.Headers.ContentLength is not null;
            var call = $"{request.Method} {request.RequestUri} {request.Headers.Authorization} sized={sized}";
            if (call != "POST https://example.goatcounter.com/api/v0/count Bearer test-token sized=True")
            {
                _hits.Writer.TryComplete(new InvalidOperationException($"Unexpected GoatCounter call: {call}"));
                return new HttpResponseMessage(HttpStatusCode.BadRequest);
            }

            using var body = JsonDocument.Parse(await request.Content!.ReadAsStringAsync(ct));
            foreach (var hit in body.RootElement.GetProperty("hits").EnumerateArray())
            {
                await _hits.Writer.WriteAsync(new SentHit(
                    hit.GetProperty("path").GetString()!,
                    hit.GetProperty("event").GetBoolean(),
                    hit.GetProperty("session").GetString()!), ct);
            }

            return new HttpResponseMessage(HttpStatusCode.Accepted);
        }
    }
}
