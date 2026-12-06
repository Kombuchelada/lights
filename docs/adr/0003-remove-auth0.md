# 0003 — Remove Auth0; no accounts for now

**Status:** accepted (supersedes the Auth0 clinician-auth integration)

Lumessa shipped clinician login through Auth0 (custom domain
`login.lumessa.xyz`, JWT bearer on `POST /api/sessions` and the hub's
controller role, sessions scoped to the account's `sub`). In practice it was
already switched off in production by a demo flag, and accounts aren't needed
at this stage. We're taking a different approach to identity later, so we
removed Auth0 entirely: the server's JWT middleware and package, the
`OwnerSub` session field, the SPA SDK, its interceptor and login/logout UI,
and the Railway `Auth0__*` variables. The Auth0 tenant
(`dev-en23jhoni7eu3ibw`) and its `login.lumessa.xyz` custom domain/DNS record
are retired outside the repo.

**Consequence:** anyone who can reach the controller can start a session, and
the 6-char session code is the only gate for both controller and client. CORS
stays an env allowlist. When accounts return, start from the session-create
endpoint and the hub's `JoinSession` controller path — those are where the old
checks lived (see git history before this ADR for the Auth0 version).
