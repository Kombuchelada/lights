# 0006 — Grow the protocol additively; v2 is a superset of v1

**Status:** accepted (2026-05-29; recorded 2026-12-07)

## Context

Phase 2 added six top-level fields to `LightState` (render `mode`, `left` and
`right` eye targeting, `aperture`, `eyeDistance`, `background`), and Phase 3
added `sweep`. The three services deploy together from `main`, but the parts
don't update in lockstep in use: a headset tab opened before a deploy keeps
running the old client bundle until it reloads.

## Decision

Every field added after v1 is **optional**, and leaving it out means the old
behavior: no `mode` (or `mono`) draws the single v1 circle, no `background` is
black, no `sweep` holds the light still. The schema version `v` moved to `2` for
the Phase-2 superset. Phase 3's `sweep` joined v2 **without a bump**, because it
is one more optional field. Echo-back is a new hub method/event pair
(`AckState` → `StateRendered`), which needs no version at all.

In the code, the C# DTO declares the new fields nullable and the JSON serializer
omits nulls. Both sanitizers stamp `v = 2` on every state, and nothing reads `v`
to choose behavior; it is informational today.

## Consequences

- A v1-shaped state is still valid and renders mono. `ProtocolLimitsTests`
  (`Sanitize_V1ShapedState_DefaultsToMono`) pins that.
- An older client ignores fields it doesn't know: its `sanitizeLightState`
  builds a new object from the fields it has, so it falls back to what it can
  draw.
- A new field must reach the server's DTO and `Sanitize` first, or the server
  drops it ([ADR 0004](0004-server-authoritative-state.md)).
- A change that isn't additive, such as a field whose absence must mean
  something new or an existing field whose meaning changes, needs a version bump
  and code that reads `v`. Neither exists yet.

## Alternatives rejected

- **Bump the version on every change and reject mismatches.** A stale headset
  tab would refuse the session instead of showing the parts it understands.
- **Version per field or per message type.** More machinery than one
  monotonically growing state needs while every change has been additive.
- **A separate message for stereo states.** Two shapes of the same thing would
  need their own relay, storage and replay paths in the hub.

## Sources

- Code: [`LightState.cs`](../../server/Lumessa.Core/LightState.cs),
  [`ProtocolLimits.cs`](../../server/Lumessa.Core/ProtocolLimits.cs),
  [`packages/protocol/src/index.ts`](../../packages/protocol/src/index.ts)
  (`PROTOCOL_VERSION`), [`Program.cs`](../../server/Lumessa.Api/Program.cs)
  (null-omitting JSON).
- Docs: [protocol.md § Versioning](../protocol.md#versioning),
  [protocol.md § v2 — stimulus depth](../protocol.md#v2--stimulus-depth-phase-2),
  [protocol.md § Phase 3](../protocol.md#phase-3--sweep--echo-back),
  [roadmap.md § Phase 2](../roadmap.md#phase-2--stimulus-depth-).
- History: v2 in [`7f9e0cf`](https://github.com/Kombuchelada/lights/commit/7f9e0cf);
  `sweep` and echo-back added without a bump in
  [`0921d47`](https://github.com/Kombuchelada/lights/commit/0921d47).
