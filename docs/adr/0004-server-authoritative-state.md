# 0004 — The server sanitizes every state it stores or relays

**Status:** accepted (2026-05-29; recorded 2026-12-07)

## Context

A `LightState` decides what a person in a headset sees, including whether a
light flashes. It arrives at the hub as JSON from whoever holds the session code:
usually the Angular controller, but anything that speaks SignalR can call
`SendState`. The client is a phone strapped to someone's face, with no UI for
reacting to a bad frame.

## Decision

The server is authoritative. `ControlHub.SendState` runs every incoming state
through `ProtocolLimits.Sanitize` before it stores it as the session's
`LastState` or relays it with `ReceiveState`. The client only ever receives the
sanitized copy, both live and when it joins or rejoins. `Sanitize` builds a new
`LightState` rather than editing the input:

- every number is clamped to its limit (flicker and A/B to 0–60 Hz, sweep to
  0–5 Hz, geometry to 0..1, and so on); non-finite values fall back to the minimum;
- enums are normalized (`source` → `rgb` unless `wavelength`, unknown `mode` →
  `mono`, sweep `axis` → `x` unless `y`); eye masks are clamped to
  `0..0x1fff`, so an oversized mask becomes all 13 dots, not its low bits;
- `v` is stamped with the current version (2);
- fields the C# DTO doesn't know are dropped, because the server relays its own
  record, not the caller's JSON.

The TypeScript twin, `sanitizeLightState` in `@lumessa/protocol`, applies the
same limits on the controller (every edit, for instant feedback) and again in the
client renderer (`Renderer.setState`). Those are convenience and defense; the
server's copy is the one that decides.

## Consequences

- Renderers can trust what they get. Out-of-range or malformed values are clamped,
  not rejected, so a slider overshoot never drops a frame.
- The rules live twice, in C# and TypeScript, kept in step by hand. Both run in
  production. If they drift, the controller's preview and the client disagree.
  The C# copy is covered by `ProtocolLimitsTests`; the TypeScript copy has no
  tests of its own.
- A new `LightState` field does nothing until it is added to the C# DTO and to
  `Sanitize`: the server strips it silently.
- The server can clamp a flicker rate but can't see whether the person at the
  client agreed to flashing. That gate is on the client
  ([ADR 0009](0009-photosensitivity-consent-gate.md)).

## Alternatives rejected

- **Validate only in the controller UI.** Any other hub caller could send any
  value, and the stored `LastState` replayed to a joining client could be junk.
- **Validate only in the client renderer.** Every renderer would have to defend
  itself, and the server would store and replay states it never checked.
- **Reject invalid states with an error.** A rejected frame leaves the client on
  the previous state while the controller shows the new one; clamping keeps them
  tracking each other.

## Sources

- Code: [`ProtocolLimits.cs`](../../server/Lumessa.Core/ProtocolLimits.cs),
  [`ControlHub.cs`](../../server/Lumessa.Api/ControlHub.cs) (`SendState`),
  [`packages/protocol/src/index.ts`](../../packages/protocol/src/index.ts)
  (`sanitizeLightState`, `LIMITS`).
- Docs: [protocol.md § Validation & clamping](../protocol.md#validation--clamping),
  [architecture.md § Design principles](../architecture.md#4-design-principles).
- History: introduced in
  [`7f9e0cf`](https://github.com/Kombuchelada/lights/commit/7f9e0cf) (the
  prototype); extended to the sweep in
  [`0921d47`](https://github.com/Kombuchelada/lights/commit/0921d47).
