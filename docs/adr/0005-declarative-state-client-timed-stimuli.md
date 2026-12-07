# 0005 — Sync declarative state; time the stimuli on the client

**Status:** accepted (2026-05-29; recorded 2026-12-07)

## Context

Several parts of the stimulus change over time: flicker (up to 60 Hz), the A/B
background (up to 60 Hz) and the `KITT` sweep (up to 5 Hz). The headset phone
reaches the server over Wi-Fi or mobile data through Railway, so message
delivery has jitter, and connections drop and come back.

## Decision

The wire carries **what the stimulus is, not when each frame happens**. One
message, a full `LightState` snapshot, describes the whole stimulus, with time
expressed as rates (`flickerHz`, `background.hz`, `sweep.hz`). There is no
per-flash or per-frame message.

- The controller sends the complete state every time, not a diff. Input is
  throttled to at most one send per 50 ms, with leading and trailing edges so
  the final value always lands.
- The server keeps the last sanitized state and replays it to a client that
  joins or rejoins; it also tells the controller (`ClientJoined`), which pushes
  a fresh snapshot.
- The client runs its own `requestAnimationFrame` loop. It toggles the flicker
  and A/B phases once half a period has passed since the last toggle, and
  computes the sweep position as a sine of `performance.now()`. It redraws only
  when the state or a phase changes, and every frame while the sweep runs.

## Consequences

- Timing doesn't depend on the network. A late message delays a parameter
  change; it doesn't make a flash irregular.
- Traffic is bounded by the throttle (about 20 messages a second at most), not
  by the stimulus rate.
- Resync is one message. A reconnecting or late-joining client is correct as
  soon as it gets the latest snapshot.
- The controller doesn't know the phase of the flashes on the headset; it knows
  the rate it asked for.
- Rates are limited by the display. The loop toggles at most once per animation
  frame, and only on frame boundaries, so a rate near or above half the screen's
  refresh rate (30 Hz on a 60 Hz screen) can't be shown exactly, and other
  rates are rounded to whole frames.
- A timed sequence ("red for 10 s, then blue") isn't expressible in one state.
  It would need the controller to send states over time, or a new field.

## Alternatives rejected

- **Per-frame commands from the controller.** 60 Hz flicker would be 120
  messages a second through the server, and network jitter would land directly
  in the flash timing.
- **A timing loop on the server.** The same jitter problem, plus server load
  per session.
- **Sending diffs instead of snapshots.** A client that joins, reconnects or
  misses a message needs the full picture anyway; a full snapshot is small and
  heals itself.

## Sources

- Code: [`renderer.ts`](../../apps/client/src/renderer.ts) (the rAF loop),
  [`control.service.ts`](../../apps/management/src/app/control/control.service.ts)
  (`scheduleSend`, `pushState`), [`ControlHub.cs`](../../server/Lumessa.Api/ControlHub.cs)
  (`LastState` replay, `ClientJoined`).
- Docs: [protocol.md § Flicker is state, not frames](../protocol.md#flicker-is-state-not-frames),
  [protocol.md § Throttling](../protocol.md#throttling),
  [architecture.md § Realtime & pairing](../architecture.md#3-realtime--pairing),
  [architecture.md § Design principles](../architecture.md#4-design-principles).
- History: flicker and A/B in
  [`7f9e0cf`](https://github.com/Kombuchelada/lights/commit/7f9e0cf); the sweep,
  animated the same way, in
  [`0921d47`](https://github.com/Kombuchelada/lights/commit/0921d47).
