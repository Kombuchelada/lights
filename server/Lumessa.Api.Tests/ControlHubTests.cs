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
        var code = await server.CreateSessionAsync();
        await using var controller = await server.JoinAsync(code, "controller");
        await using var client = await server.JoinAsync(code, "client");

        var refused = await Assert.ThrowsAsync<HubException>(
            () => client.Connection.InvokeAsync("SendState", Red));
        Assert.Contains("Only the controller may send state", refused.Message);

        await controller.Connection.InvokeAsync("SendState", Red);
        Assert.Equal(Red, await client.NextStateAsync());
    }

    [Fact]
    public async Task SendState_RelaysTheSanitizedState()
    {
        var code = await server.CreateSessionAsync();
        await using var controller = await server.JoinAsync(code, "controller");
        await using var client = await server.JoinAsync(code, "client");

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
        var code = await server.CreateSessionAsync();
        await using var controller = await server.JoinAsync(code, "controller");
        await controller.Connection.InvokeAsync("SendState", Red);

        await using var client = await server.JoinAsync(code, "client");

        Assert.Equal(Red, client.Join!.State);
        Assert.Equal(Red, await client.NextStateAsync());
    }

    [Fact]
    public async Task ClientJoining_NudgesTheController()
    {
        var code = await server.CreateSessionAsync();
        await using var controller = await server.JoinAsync(code, "controller");

        await using var client = await server.JoinAsync(code, "client");

        var nudge = await controller.NextClientJoinedAsync();
        Assert.Equal(client.Connection.ConnectionId, nudge.ConnectionId);
    }

    [Fact]
    public async Task ControllerJoining_NotifiesTheClient()
    {
        var code = await server.CreateSessionAsync();
        await using var client = await server.JoinAsync(code, "client");

        await using var controller = await server.JoinAsync(code, "controller");

        Assert.True(await client.NextControllerJoinedAsync());
    }

    [Fact]
    public async Task AckState_FromClient_ReachesControllerAsStateRendered()
    {
        var code = await server.CreateSessionAsync();
        await using var controller = await server.JoinAsync(code, "controller");
        await using var client = await server.JoinAsync(code, "client");

        await client.Connection.InvokeAsync("AckState", 1_767_225_600_123L);

        Assert.Equal(1_767_225_600_123L, (await controller.NextStateRenderedAsync()).Ts);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task JoinSession_RejectsUnknownOrExpiredCode(bool expired)
    {
        string code;
        if (expired)
        {
            code = await server.CreateSessionAsync();
            server.Clock.UtcNow += TimeSpan.FromHours(1); // sessions live exactly 1 h
        }
        else
        {
            code = "ZZZZZZ"; // valid alphabet, never issued
        }

        await using var peer = await server.ConnectAsync();
        var rejected = await Assert.ThrowsAsync<HubException>(
            () => peer.Connection.InvokeAsync<JoinResult>("JoinSession", code, "client"));
        Assert.Contains("Session not found or expired", rejected.Message);
    }
}
