# 0008 — Echo-back: the client confirms each state it renders

**Status:** accepted (2026-05-29; recorded 2026-12-07)

## Context

The clinician watches a live preview on the controller, but the preview is drawn
from the controller's own state. Nothing showed that the client had received
the same thing, or how long that took. Sending a state only proves the server
accepted it.

## Decision

Add a round trip. The controller stamps each state it sends with `ts`
(`Date.now()`). When the client receives a state, it hands it to the renderer
and calls `AckState(ts)`. The server relays that to the controller as
`StateRendered { ts }`.

- **Throttled, latest wins.** The client acks at most every 100 ms, with a
  trailing send, so the controller always hears about the newest state without
  one ack per update.
- **One clock.** Round-trip time is `now − ts` on the controller, so the two
  devices' clocks never need to agree.
- **The controller ignores stale acks** (a `ts` no newer than the last one) and
  shows "✓ Rendered on client" once the latest confirmed `ts` has caught up with
  the latest sent. It clears the confirmation when the client leaves.
- It adds a hub method and an event, and no `LightState` fields, so there was no
  version change ([ADR 0006](0006-additive-protocol-versioning.md)).

## Consequences

- The clinician sees delivery to the client and its latency, not just a local
  preview.
- "Rendered" means the client accepted the state for drawing. The canvas paints
  on the next animation frame, and if the person at the client declined
  flashing ([ADR 0009](0009-photosensitivity-consent-gate.md)) the client still
  acks while holding the light steady. A confirmation isn't proof the flash is visible.
- The server doesn't check the ack's sender's role; any connection that joined
  the session can ack.

## Alternatives rejected

- **Use the `SendState` invocation's completion.** It resolves when the server
  method returns, which says nothing about the client.
- **Ack every state.** Up to 20 acks a second per client, for no more
  information than the newest one gives, because each state replaces the last
  ([ADR 0005](0005-declarative-state-client-timed-stimuli.md)).
- **Measure latency on the server or with synced clocks.** Clock sync between
  phones and browsers is its own problem; a round trip on one clock avoids it.

## Sources

- Code: [`connection.ts`](../../apps/client/src/connection.ts) (`ackRendered`),
  [`main.ts`](../../apps/client/src/main.ts) (`onState`),
  [`ControlHub.cs`](../../server/Lumessa.Api/ControlHub.cs) (`AckState`),
  [`control.service.ts`](../../apps/management/src/app/control/control.service.ts)
  (`StateRendered` handler), [`app.ts`](../../apps/management/src/app/app.ts) (`rendered`).
- Docs: [protocol.md § Phase 3](../protocol.md#phase-3--sweep--echo-back),
  [roadmap.md § Phase 3](../roadmap.md#phase-3--controller-ergonomics-).
- History: [`0921d47`](https://github.com/Kombuchelada/lights/commit/0921d47).
