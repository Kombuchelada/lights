using System.Net.Http.Json;
using System.Threading.Channels;
using Lumessa.Core;
using Lumessa.Core.Tests;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;

namespace Lumessa.Api.Tests;

/// <summary>
/// The real API (<c>Program</c>) hosted in-process, with the session store on a
/// <see cref="TestClock"/> so expiry is deterministic. Hub connections run over
/// SignalR WebSockets through the test server — no mocked hub clients.
/// Shared per test class; every test makes its own session, so they don't collide.
/// </summary>
public sealed class HubServer : IDisposable
{
    private readonly WebApplicationFactory<Program> _factory;

    public TestClock Clock { get; } = new(new DateTimeOffset(2026, 1, 1, 0, 0, 0, TimeSpan.Zero));

    public HubServer()
    {
        _factory = new WebApplicationFactory<Program>().WithWebHostBuilder(web =>
            web.ConfigureTestServices(services =>
                services.AddSingleton<ISessionStore>(new InMemorySessionStore(Clock))));
    }

    /// <summary><c>POST /api/sessions</c>, as the controller does; returns the session code.</summary>
    public async Task<string> CreateSessionAsync()
    {
        using var http = _factory.CreateClient();
        var response = await http.PostAsync("/api/sessions", null);
        response.EnsureSuccessStatusCode();
        var created = await response.Content.ReadFromJsonAsync<CreatedSession>();
        return created!.Code;
    }

    /// <summary>A started hub connection that records every server → caller message.</summary>
    public async Task<HubPeer> ConnectAsync()
    {
        var server = _factory.Server;
        var connection = new HubConnectionBuilder()
            .WithUrl(new Uri(server.BaseAddress, "/hubs/control"), o =>
            {
                o.Transports = HttpTransportType.WebSockets;
                o.HttpMessageHandlerFactory = _ => server.CreateHandler();
                o.WebSocketFactory = (context, ct) =>
                    new ValueTask<System.Net.WebSockets.WebSocket>(server.CreateWebSocketClient().ConnectAsync(context.Uri, ct));
            })
            .Build();
        var peer = new HubPeer(connection);
        await connection.StartAsync();
        return peer;
    }

    /// <summary>Connect and <c>JoinSession(code, role)</c> in one step.</summary>
    public async Task<HubPeer> JoinAsync(string code, string role)
    {
        var peer = await ConnectAsync();
        peer.Join = await peer.Connection.InvokeAsync<JoinResult>("JoinSession", code, role);
        return peer;
    }

    public void Dispose() => _factory.Dispose();

    private sealed record CreatedSession(string SessionId, string Code);
}

/// <summary>
/// One hub connection plus an inbox per server → caller event, subscribed before
/// the connection starts so messages sent during <c>JoinSession</c> aren't lost.
/// </summary>
public sealed class HubPeer : IAsyncDisposable
{
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(5);

    private readonly Channel<LightState> _states = Channel.CreateUnbounded<LightState>();
    private readonly Channel<ClientJoinedMessage> _clientJoined = Channel.CreateUnbounded<ClientJoinedMessage>();
    private readonly Channel<bool> _controllerJoined = Channel.CreateUnbounded<bool>();
    private readonly Channel<StateRenderedMessage> _rendered = Channel.CreateUnbounded<StateRenderedMessage>();

    public HubPeer(HubConnection connection)
    {
        Connection = connection;
        connection.On<LightState>("ReceiveState", s => _states.Writer.TryWrite(s));
        connection.On<ClientJoinedMessage>("ClientJoined", m => _clientJoined.Writer.TryWrite(m));
        connection.On("ControllerJoined", () => _controllerJoined.Writer.TryWrite(true));
        connection.On<StateRenderedMessage>("StateRendered", m => _rendered.Writer.TryWrite(m));
    }

    public HubConnection Connection { get; }

    /// <summary>The <c>JoinSession</c> result, when joined via <see cref="HubServer.JoinAsync"/>.</summary>
    public JoinResult? Join { get; set; }

    public Task<LightState> NextStateAsync() => Next(_states);
    public Task<ClientJoinedMessage> NextClientJoinedAsync() => Next(_clientJoined);
    public Task<bool> NextControllerJoinedAsync() => Next(_controllerJoined);
    public Task<StateRenderedMessage> NextStateRenderedAsync() => Next(_rendered);

    private static Task<T> Next<T>(Channel<T> inbox) =>
        inbox.Reader.ReadAsync().AsTask().WaitAsync(Timeout);

    public ValueTask DisposeAsync() => Connection.DisposeAsync();
}

public sealed record ClientJoinedMessage(string ConnectionId);

public sealed record StateRenderedMessage(long Ts);
