# 0010 — The session code is the only gate

**Status:** superseded in part by [ADR 0011](0011-controller-token.md) (2026-12-07): the code now admits the client only; the controller role needs a controller token.

Originally accepted 2026-12-06; recorded 2026-12-07.

## Context

A session pairs one controller with one client. The client joins by scanning a
QR code or by typing a code, which also covers remote use: the clinician reads
the code aloud. Clinician accounts through Auth0 were built and then removed
([ADR 0003](0003-remove-auth0.md)), so nothing but the code identifies who may
join.

## Decision

Possession of the session code is the whole access check, for both roles.

- `POST /api/sessions` creates a session with a 6-character code from the
  Crockford base32 alphabet (no I, L, O or U), drawn from a cryptographic random
  generator: about 1.07 billion possible codes. A session expires an hour after
  creation.
- Codes are matched case-insensitively; a typed I or L is read as 1, O as 0,
  and U as V.
- `JoinSession(code, role)` takes the role from the caller. `"client"` joins as
  the client; anything else joins as the controller and replaces the session's
  recorded controller connection.
- Only a connection that joined as controller may `SendState`.

## Consequences

- Starting and joining a session takes no sign-up, which suits a prototype
  used in person or over a call.
- Anyone who learns a live code can drive the light, including flicker. On the
  client, the consent gate is the backstop against an unexpected flash
  ([ADR 0009](0009-photosensitivity-consent-gate.md)).
- A second caller can take the controller role from the clinician. The server
  doesn't rate-limit join attempts or code lookups. Issue
  [#25](https://github.com/Kombuchelada/lights/issues/25) plans a controller
  secret returned by `POST /api/sessions`, so that a code alone only yields the
  client role.
- Sessions live in memory on one server instance, so a restart ends them all.
- When accounts return, session creation and the controller path of
  `JoinSession` are where the checks belong (ADR 0003).

## Alternatives rejected

- **Accounts for clinicians (Auth0).** Built, switched off by a demo flag, then
  removed; see [ADR 0003](0003-remove-auth0.md).
- **A long random join token only.** It works in a QR link but can't be read
  aloud or typed on a phone in a headset, which remote use needs.

## Sources

- Code: [`SessionCode.cs`](../../server/Lumessa.Core/SessionCode.cs),
  [`SessionStore.cs`](../../server/Lumessa.Core/SessionStore.cs),
  [`ControlHub.cs`](../../server/Lumessa.Api/ControlHub.cs) (`JoinSession`,
  `SendState`), [`Program.cs`](../../server/Lumessa.Api/Program.cs)
  (`POST /api/sessions`).
- Docs: [architecture.md § Realtime & pairing](../architecture.md#3-realtime--pairing),
  [protocol.md § Session codes](../protocol.md#session-codes),
  [roadmap.md § Known Phase-1 limitations](../roadmap.md#known-phase-1-limitations).
- History: codes and pairing in
  [`7f9e0cf`](https://github.com/Kombuchelada/lights/commit/7f9e0cf); auth
  disabled by the demo flag in
  [`00e5ee0`](https://github.com/Kombuchelada/lights/commit/00e5ee0); Auth0
  removed in [PR #23](https://github.com/Kombuchelada/lights/pull/23)
  ([`9a547fb`](https://github.com/Kombuchelada/lights/commit/9a547fb)).
