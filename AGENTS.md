# AGENTS.md — Lumessa

Realtime light-control for a phone-in-a-headset stimulus. An operator at the
**controller** drives a colored light on a headset **client** screen in realtime.
Eventual SaaS (accounts, Stripe, profiles, folders) is deferred. Domain vocabulary: `CONTEXT.md`.

## Layout

- `server/` — ASP.NET Core (net10.0) minimal API + **SignalR** `ControlHub`; `Lumessa.Core` (DTOs, limits, sessions), `Lumessa.Api.Tests` (xUnit).
- `apps/management/` — Angular 21 **zoneless, signals** controller. Two **looks** share `ControllerBase`: `instrument/` (default) and `classic/` ([ADR 0012](docs/adr/0012-instrument-look.md)).
- `apps/client/` — vanilla TS + Vite **PWA**, pure-black canvas renderer (Vitest: `frameAt`, `ClientSession`).
- `packages/protocol/` — shared TS types/limits; **mirrors the C# DTOs**.
- `e2e/` — Playwright smoke (own npm package): real server + both dev front-ends on 5100/4300/5273; `E2E_REUSE=1` reuses running ones.
- `docs/` — start with `architecture.md` and `protocol.md` (the wire contract); `roadmap.md` says what's
  built and what's deferred, `deployment.md` is the Railway runbook, `adr/` the decisions.
- `CHANGELOG.md`, `docs/releasing.md` — the version is the root `package.json` `version`; a `vX.Y.Z`
  tag runs `release.yml` (checks via `scripts/release-notes.mjs`, then a GitHub Release). Add
  user-visible changes under `[Unreleased]`. Never push a `v*` tag unless asked.
- Public repo, **all rights reserved** (`LICENSE`); `SECURITY.md` routes reports to private advisories.

## Setup

Node ≥ 22 (CI + Dockerfiles run Node 26; Node 20 is EOL) and the .NET 10 SDK.
From the repo root:

```
npm ci --prefix apps/management
npm ci --prefix apps/client
git config core.hooksPath .githooks                # enables the pre-commit hook (see Conventions)
```

## Run (dev)

```
cd server && dotnet run --project Lumessa.Api      # http :5000, https :5001
cd apps/management && npm start                   # :4200, proxies → :5000
cd apps/client && npm run dev                      # :5173, proxies → :5000
```

Controller "Start session" → 6-char code → client joins by code or `?code=`.

## Checks

The same gates CI (`.github/workflows/ci.yml`) runs; run them locally before you
call work done. From the repo root:

```
dotnet test server/Lumessa.sln                     # server (xUnit)
cd apps/management && npm run lint:css             # design-token lint (stylelint)
cd apps/management && npm test -- --watch=false    # controller unit tests
cd apps/management && npm run build                # controller build
cd apps/client && npm test                         # client unit tests (Vitest)
cd apps/client && npm run build                    # client typecheck + build
cd e2e && npm ci && npx playwright install chromium && npm test   # end-to-end smoke
npm run format:check                               # Prettier (root install; `npm run format` fixes)
npm run lint                                       # ESLint: protocol, client, controller
dotnet format server/Lumessa.sln --verify-no-changes   # C# style
docker run --rm -v "$PWD:/repo" -w /repo rhysd/actionlint:1.7.12 -color   # workflows
```

## Key facts / gotchas

- **.NET install:** where `dot.net`/`aka.ms` are network-blocked (sandboxed agent
  containers), install the SDK from `packages.microsoft.com` via apt
  (`dotnet-sdk-10.0`). NuGet (`api.nuget.org`) is reachable.
- JSON is **camelCase** on both SignalR and HTTP (configured in `Program.cs`).
- TS apps import `@lumessa/protocol` via a **tsconfig/vite path alias** to its `src` (no build step).
- Geometry is **normalized 0..1**; brightness is the circle's **alpha**; flicker
  is rendered client-side from `flickerHz` (gated by a consent prompt).
- Server is authoritative: all state runs through `ProtocolLimits.Sanitize`.
- **Test the copy that runs.** nm→RGB lives only in the TS `wavelengthToRgb`
  (controller); a C# twin once held all the tests while production never called it.
  For logic mirrored across C#/TS, put the test on the side production executes.
- **iOS PWA limits:** the manifest `display:fullscreen` is **Android-only** (iOS
  ignores it); the Fullscreen API is unsupported on iPhone for non-video, so
  tap-to-fullscreen no-ops there and the **status bar can't be hidden** in a
  home-screen web app (`black-translucent` over black is the best blend).
- **Client escape hatch:** a page **refresh re-attempts the last session** — the
  joined code is kept in `sessionStorage` (cleared on `onSessionEnded`) and replayed
  through the same auto-join path as a `?code=` URL. The join overlay also
  auto-shows when the controller or session drops (`onControllerLeft`/`onSessionEnded`).
- **Controller looks:** a new control goes in **both** `instrument/instrument.html` and
  `classic/classic.html`; logic goes in `controller-base.ts`. Instrument styles use the
  `html[data-look='instrument']` tokens; the session code is never set in the dot-matrix face.
- **Controller icons** are inline SVG via `<app-icon name="…">` (`src/app/icon.ts`) —
  add a path there; don't use emoji (they render inconsistently per platform).
- **Terms of use:** the controller's **Start session** stays disabled until the operator
  accepts the click-through in `apps/management/src/app/terms.ts` (kept in `localStorage`
  per `TERMS_VERSION`; bump it when the text changes). Say **operator**, never
  "clinician", and make no treatment or diagnosis claims anywhere (`CONTEXT.md`).
- **Node 25+ `localStorage`:** Node's own global `localStorage` is undefined without
  `--localstorage-file` and shadows jsdom's, so the controller's `npm test` sets
  `NODE_OPTIONS=--no-experimental-webstorage`. Keep it, or storage tests fail on CI's Node 26.
- **Usage analytics:** GoatCounter (`lumessa.goatcounter.com`), cookieless. `count.js` on the
  Pages site (footer partial) and the controller's `index.html`; the server records
  `session-created`/`client-joined` events (`UsageEvents.cs`, on only when `GoatCounter__Url` +
  `GoatCounter__Token` are set). Read counts with `scripts/usage-stats.sh [days]`. Keep it
  anonymous: no IPs, user agents or personal data from the server, and the terms say so.
- `pkill -f "Lumessa.Api"` self-matches the shell if the pattern is in the script — kill by port (`fuser -k 5000/tcp`) instead.

## Conventions

- **Branching:** branch from the current `origin/main` and open a PR. A merge to `main` deploys to
  production, so the maintainer decides when.
- No model identifiers in artifacts (commits, docs, code).
- **Controller CSS:** consume **design tokens** (`var(--…)`) — never hardcode a
  color/spacing/radius/type value where a token exists. Tokens live in
  `apps/management/src/styles.scss`; the full language + scales are in
  `docs/design-system.md` (decision: `docs/adr/0002`). `npm run lint:css`
  (stylelint) enforces this in CI, phased per axis (color now). A committed
  **pre-commit hook** (`.githooks/pre-commit`, enabled via `core.hooksPath` — see
  Setup) runs `stylelint --fix` on staged management SCSS and re-stages it, so
  formatting lapses never reach CI; if it can't auto-fix, it blocks the commit.
  The client PWA is out of scope — it's a thin single-tool renderer.
- **Lint/format:** ESLint per package (`npm run lint`; root `npm run lint` runs
  all three), Prettier repo-wide from the root install (`npm run format:check` /
  `format`; config `.prettierrc`), `dotnet format` for `server/`, actionlint for
  workflows: each is its own CI job/step. The pre-commit hook also runs Prettier
  on fully staged files and re-stages them. Mechanical reformat commits go in
  `.git-blame-ignore-revs`.

## No accounts

Anyone can start a session. The 6-char code admits the client only; the controller joins with the
token `POST /api/sessions` returned ([ADR 0011](docs/adr/0011-controller-token.md)). Auth0 was removed
on purpose: don't reintroduce it ([ADR 0003](docs/adr/0003-remove-auth0.md)).

## Deployed (live on Railway)

Controller at https://app.lumessa.xyz, client at https://join.lumessa.xyz, the server private behind
their Caddy proxies. `docs/deployment.md` has the services, domains and DNS.

- A push to `main` rebuilds all three services once CI is green (Railway's **Wait for CI**, a dashboard
  toggle). A red run skips that commit's deploy.
- Railway project `lights` = `557f1afb-43e1-4dea-b4e3-6eb1878557c7`.
- In a Caddyfile, proxy `/api` and `/hubs` in `handle {}` blocks _before_ the SPA `try_files` fallback,
  or API calls get rewritten to `index.html` (405).
- US "color" spelling throughout.
