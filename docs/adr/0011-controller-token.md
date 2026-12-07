# 0011 — A controller token gates the controller role

**Status:** accepted (2026-12-07). Supersedes the controller half of
[ADR 0010](0010-session-code-as-only-gate.md).

## Context

[ADR 0010](0010-session-code-as-only-gate.md) made the 6-character session code
the whole access check for both roles, with `JoinSession(code, role)` taking
the role from the caller. The code is deliberately shared with the headset: it
is typed, sent as a `?code=` link and shown as a QR. So anyone who saw it could
join as `"controller"`, replace the session's controller connection and drive a
light that can flicker. For a stimulus that is gated behind photosensitivity
consent, the person who can change it must be the person who started the
session.

## Decision

- `POST /api/sessions` returns a `controllerToken` (32 bytes from a
  cryptographic random generator, base64url) to the session's creator only. It
  is never part of `joinUrl` or the QR.
- The controller joins with `JoinAsController(code, controllerToken)`. The code
  alone (`JoinSession`) admits the client only; a code-only attempt to join as
  controller is refused, not downgraded.
- The controller tab keeps the token in `sessionStorage` beside the code, so a
  page refresh rejoins as controller.
- A matching token takes the controller slot from an older connection (a
  refresh or a duplicated tab), and the older connection's `SendState` is then
  refused.

Details are in [`docs/protocol.md`](../protocol.md) › Controller token, and
the hub tests in `server/Lumessa.Api.Tests` cover each rule over real SignalR.

## Consequences

- Seeing the code, the link or the QR is no longer enough to drive the light.
- Still no accounts ([ADR 0003](0003-remove-auth0.md)): the token is a bearer
  secret held by one browser tab. Closing that tab's session storage loses
  control of the session; starting a new session is the recovery.
- A replaced controller tab still shows "connected"; its edits stop reaching
  the client. Telling that tab it was replaced is a possible follow-up.

## Alternatives rejected

- **Accounts:** removed in ADR 0003 for a different future approach.
- **A second, longer code for the controller:** the same idea with worse
  ergonomics; the token never needs typing because it never leaves the tab
  that created the session.
- **First controller to join wins, later ones refused:** breaks refresh and
  duplicated tabs, which are the normal ways a controller reconnects.
