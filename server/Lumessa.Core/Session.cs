using System.Buffers.Text;
using System.Security.Cryptography;
using System.Text;

namespace Lumessa.Core;

/// <summary>A controller↔client pairing. Connection ids and last state are set by the hub.</summary>
public sealed class Session
{
    /// <summary>Random bytes in a <see cref="ControllerToken"/> (256 bits).</summary>
    public const int ControllerTokenBytes = 32;

    public required string Id { get; init; }
    public required string Code { get; init; }
    public required DateTimeOffset CreatedAt { get; init; }
    public required DateTimeOffset ExpiresAt { get; init; }

    /// <summary>
    /// Secret returned only to the session's creator. Joining as controller requires
    /// it; the <see cref="Code"/> alone only ever grants the client role.
    /// </summary>
    public required string ControllerToken { get; init; }

    public string? ControllerConnectionId { get; set; }
    public string? ClientConnectionId { get; set; }

    /// <summary>Last validated state, replayed to a client when it (re)joins.</summary>
    public LightState? LastState { get; set; }

    /// <summary>A fresh opaque controller token: CSPRNG bytes, base64url.</summary>
    public static string NewControllerToken() =>
        Base64Url.EncodeToString(RandomNumberGenerator.GetBytes(ControllerTokenBytes));

    /// <summary>Constant-time check of a caller-supplied controller token.</summary>
    public bool IsControllerToken(string? token) =>
        token is not null &&
        CryptographicOperations.FixedTimeEquals(
            Encoding.UTF8.GetBytes(token), Encoding.UTF8.GetBytes(ControllerToken));
}

/// <summary>Response body of <c>POST /api/sessions</c> (camelCase on the wire).</summary>
public sealed record CreateSessionResponse(
    string SessionId,
    string Code,
    string JoinUrl,
    DateTimeOffset ExpiresAt,
    string ControllerToken);
