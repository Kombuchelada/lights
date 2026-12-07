using System.Buffers.Text;
using Lumessa.Core;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using Xunit;

namespace Lumessa.Api.Tests;

/// <summary>
/// <see cref="ControlHub"/> contracts over real SignalR against the in-process API.
/// See docs/protocol.md for the wire contract these pin down.
/// </summary>
public class ControlHubTests(HubServer server) : IClassFixture<HubServer>
{
    private static readonly LightState Red = new()
    {
        Color = new Rgb { R = 255, G = 0, B = 0 },
        Brightness = 0.8,
        Shape = new Shape { X = 0.25, Y = 0.75, Radius = 0.2 },
    };

    [Fact]
    public async Task SendState_IsControllerOnly()
    {
        var session = await server.CreateSessionAsync();
        await using var controller = await server.JoinAsControllerAsync(session);
        await using var client = await server.JoinAsClientAsync(session);

        var refused = await Assert.ThrowsAsync<HubException>(
            () => client.Connection.InvokeAsync("SendState", Red));
        Assert.Contains("Only the controller may send state", refused.Message);

        await controller.Connection.InvokeAsync("SendState", Red);
        Assert.Equal(Red, await client.NextStateAsync());
    }

    [Fact]
    public async Task SendState_RelaysTheSanitizedState()
    {
        var session = await server.CreateSessionAsync();
        await using var controller = await server.JoinAsControllerAsync(session);
        await using var client = await server.JoinAsClientAsync(session);

        await controller.Connection.InvokeAsync("SendState", new LightState
        {
            Color = new Rgb { R = 300, G = -5, B = 128 },
            Brightness = 2.5,
            Shape = new Shape { X = -0.5, Y = 1.5, Radius = 0.3 },
            FlickerHz = 500,
        });

        var relayed = await client.NextStateAsync();
        Assert.Equal(new Rgb { R = 255, G = 0, B = 128 }, relayed.Color);
        Assert.Equal(1.0, relayed.Brightness);
        Assert.Equal(new Shape { X = 0.0, Y = 1.0, Radius = 0.3 }, relayed.Shape);
        Assert.Equal(60.0, relayed.FlickerHz);
    }

    [Fact]
    public async Task ClientJoiningLate_ReceivesLastState()
    {
        var session = await server.CreateSessionAsync();
        await using var controller = await server.JoinAsControllerAsync(session);
        await controller.Connection.InvokeAsync("SendState", Red);

        await using var client = await server.JoinAsClientAsync(session);

        Assert.Equal(Red, client.Join!.State);
        Assert.Equal(Red, await client.NextStateAsync());
    }

    [Fact]
    public async Task ClientJoining_NudgesTheController()
    {
        var session = await server.CreateSessionAsync();
        await using var controller = await server.JoinAsControllerAsync(session);

        await using var client = await server.JoinAsClientAsync(session);

        var nudge = await controller.NextClientJoinedAsync();
        Assert.Equal(client.Connection.ConnectionId, nudge.ConnectionId);
    }

    [Fact]
    public async Task ControllerJoining_NotifiesTheClient()
    {
        var session = await server.CreateSessionAsync();
        await using var client = await server.JoinAsClientAsync(session);

        await using var controller = await server.JoinAsControllerAsync(session);

        await client.NextControllerJoinedAsync();
    }

    [Fact]
    public async Task AckState_FromClient_ReachesControllerAsStateRendered()
    {
        var session = await server.CreateSessionAsync();
        await using var controller = await server.JoinAsControllerAsync(session);
        await using var client = await server.JoinAsClientAsync(session);

        await client.Connection.InvokeAsync("AckState", 1_767_225_600_123L);

        Assert.Equal(1_767_225_600_123L, (await controller.NextStateRenderedAsync()).Ts);
    }

    [Theory]
    [InlineData("JoinSession", false)]
    [InlineData("JoinSession", true)]
    [InlineData("JoinAsController", false)]
    [InlineData("JoinAsController", true)]
    public async Task Join_RejectsUnknownOrExpiredCode(string method, bool expired)
    {
        CreatedSession session;
        if (expired)
        {
            session = await server.CreateSessionAsync();
            server.Clock.UtcNow += TimeSpan.FromHours(1); // sessions live exactly 1 h
        }
        else
        {
            // Valid alphabet, never issued; a well-formed token from a live session.
            session = (await server.CreateSessionAsync()) with { Code = "ZZZZZZ" };
        }

        await using var peer = await server.ConnectAsync();
        var secondArg = method == "JoinSession" ? "client" : session.ControllerToken;
        var rejected = await Assert.ThrowsAsync<HubException>(
            () => peer.Connection.InvokeAsync<JoinResult>(method, session.Code, secondArg));
        Assert.Contains("Session not found or expired", rejected.Message);
    }

    [Fact]
    public async Task CreateSession_IssuesAControllerTokenThatStaysOutOfTheJoinUrl()
    {
        var first = await server.CreateSessionAsync();
        var second = await server.CreateSessionAsync();

        Assert.True(Base64Url.DecodeFromChars(first.ControllerToken).Length >= 16, "token carries >= 128 bits");
        Assert.NotEqual(first.ControllerToken, second.ControllerToken);
        Assert.DoesNotContain(first.ControllerToken!, first.JoinUrl); // non-null: the decode above
    }

    /// <summary>
    /// The controller slot needs the session's token: a code-only <c>JoinSession</c>
    /// with any non-client role, or <c>JoinAsController</c> with a wrong/missing token,
    /// is refused and leaves the real controller in place.
    /// </summary>
    [Theory]
    [InlineData("JoinSession", "controller", "controller token")]
    [InlineData("JoinSession", "admin", "controller token")]
    [InlineData("JoinAsController", "not-the-token", "Invalid controller token")]
    [InlineData("JoinAsController", "", "Invalid controller token")]
    [InlineData("JoinAsController", null, "Invalid controller token")]
    [InlineData("JoinAsController", OtherSessionsToken, "Invalid controller token")]
    public async Task ControllerSlot_IsRefusedWithoutTheToken(string method, string? arg, string refusal)
    {
        var session = await server.CreateSessionAsync();
        if (arg == OtherSessionsToken) arg = (await server.CreateSessionAsync()).ControllerToken;
        await using var controller = await server.JoinAsControllerAsync(session);

        await using var intruder = await server.ConnectAsync();
        var refused = await Assert.ThrowsAsync<HubException>(
            () => intruder.Connection.InvokeAsync<JoinResult>(method, session.Code, arg));
        Assert.Contains(refusal, refused.Message);

        var sendRefused = await Assert.ThrowsAsync<HubException>(
            () => intruder.Connection.InvokeAsync("SendState", Red));
        Assert.Contains("Join a session before sending state", sendRefused.Message);

        // The slot still belongs to the real controller: nudges and acks reach it.
        await using var client = await server.JoinAsClientAsync(session);
        Assert.Equal(client.Connection.ConnectionId, (await controller.NextClientJoinedAsync()).ConnectionId);
        await client.Connection.InvokeAsync("AckState", 42L);
        Assert.Equal(42L, (await controller.NextStateRenderedAsync()).Ts);
    }

    /// <summary>
    /// A refreshed (or duplicated) controller page: a new connection with the same
    /// token takes the slot and the light as it stands, while the old connection is
    /// still up. The old one can no longer drive the light, and when it finally
    /// drops, neither the slot nor the headset notices.
    /// </summary>
    [Fact]
    public async Task ControllerRejoiningWithTheToken_TakesTheSlot()
    {
        var session = await server.CreateSessionAsync();
        var before = await server.JoinAsControllerAsync(session);
        await before.Connection.InvokeAsync("SendState", Red);

        await using var after = await server.JoinAsControllerAsync(session);
        Assert.Equal("controller", after.Join!.Role);
        Assert.Equal(Red, after.Join.State);

        await using var client = await server.JoinAsClientAsync(session);
        Assert.Equal(client.Connection.ConnectionId, (await after.NextClientJoinedAsync()).ConnectionId);

        var displaced = await Assert.ThrowsAsync<HubException>(
            () => before.Connection.InvokeAsync("SendState", Red with { Brightness = 0.1 }));
        Assert.Contains("Another connection has taken over the controller slot", displaced.Message);

        await before.DisposeAsync();
        // The ack round-trip orders behind the old connection's disconnect.
        await client.Connection.InvokeAsync("AckState", 7L);
        Assert.Equal(7L, (await after.NextStateRenderedAsync()).Ts);
        Assert.Equal(0, client.PendingControllerLeft);
    }

    /// <summary>A peer that disconnects is announced to the other side of the session.</summary>
    [Theory]
    [InlineData("controller")]
    [InlineData("client")]
    public async Task Disconnecting_IsAnnouncedToTheOtherPeer(string leaver)
    {
        var session = await server.CreateSessionAsync();
        var controller = await server.JoinAsControllerAsync(session);
        var client = await server.JoinAsClientAsync(session);

        if (leaver == "controller")
        {
            await using var stays = client;
            await controller.DisposeAsync();
            await client.NextControllerLeftAsync();
        }
        else
        {
            await using var stays = controller;
            await client.DisposeAsync();
            await controller.NextClientLeftAsync();
        }
    }

    private const string OtherSessionsToken = "<another session's token>";
}
