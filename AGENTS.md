# AGENTS.md — Lumessa

Realtime light-control for a phone-in-a-headset stimulus. An operator at the
**controller** drives a colored light on a headset **client** screen in realtime.
Eventual SaaS (accounts, Stripe, profiles, folders) — deferred; Phase 1 is the
working light-control prototype. Domain vocabulary: `CONTEXT.md`.

## Layout

- `server/` — ASP.NET Core (net10.0) minimal API + **SignalR** `ControlHub`; `Lumessa.Core` (DTOs, limits, sessions), `Lumessa.Api.Tests` (xUnit).
- `apps/management/` — Angular 21 **zoneless, signals** controller. Two **looks** share `ControllerBase`: `instrument/` (default) and `classic/` ([ADR 0012](docs/adr/0012-instrument-look.md)).
- `apps/client/` — vanilla TS + Vite **PWA**, pure-black canvas renderer (Vitest: `frameAt`, `ClientSession`).
- `packages/protocol/` — shared TS types/limits; **mirrors the C# DTOs**.
- `e2e/` — Playwright smoke (own npm package): real server + both dev front-ends on 5100/4300/5273; `E2E_REUSE=1` reuses running ones.
- `docs/architecture.md`, `docs/protocol.md`, `docs/roadmap.md` — design, wire contract, feature roadmap (read these).
- `docs/deployment.md`, `docs/adr/` — Railway hosting runbook + architecture decision records.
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
- Drop to `net9.0` in the `.csproj`s if only .NET 9 is installed.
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

- **Branching:** `main` is the source of truth (and the deploy trunk). Start work
  from the current `origin/main` so you never build on stale code. When done, keep
  `main` aligned by fast-forwarding it to your branch (see Deployed below).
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

## Status

- **Current suites (2026-12-13):** server 39/39
  (`dotnet test server/Lumessa.sln`), management 17/17 (`npm test -- --watch=false`),
  client 20/20 (`npm test`), e2e 1/1. The per-phase counts below are
  what each phase verified at the time; the test audit
  ([PR #22](https://github.com/Kombuchelada/lights/pull/22)) and the Auth0
  removal ([PR #23](https://github.com/Kombuchelada/lights/pull/23)) later
  dropped tests.
- ✅ **M0** scaffold + docs + protocol. ✅ **M1** realtime core. ✅ **Phase-1
  control surface (M2–M6):** client renderer/PWA; controller RGB sliders + channel
  lock, wavelength (nm) picker, brightness/size, X/Y position, flicker + high-risk
  warning, live preview, QR join code, light/dark/system theme (defaults system),
  baseline a11y. Verified: management build clean + 5/5 unit tests; server 20/20.
  Controller theming/QR via `@lumessa/protocol` + the `qrcode` dep (allowed CommonJS).
  Client join: type code, `?code=` URL, **or in-app camera QR scan** (`scanner.ts`;
  native `BarcodeDetector` with a lazy-loaded `jsqr` fallback for iOS — needs HTTPS).
- ✅ **M7 complete:** docs polish; deeper a11y audit (radiogroup roving-tabindex/arrow
  keys via `radiogroup.directive.ts`, WCAG AA contrast fix with a `--accent-fill` token,
  live-region status, preview `aria-hidden` — see `docs/accessibility.md`); HTTPS/LAN
  real-device **testing guide** + opt-in dev TLS (`DEV_TLS_CERT`/`DEV_TLS_KEY` in the
  client `vite.config.ts`) in `docs/testing.md`. Phase 1 is feature-complete; the only
  open item — the human-in-the-loop physical device run — is now ✅ done (maintainer
  manual end-to-end pass, logged in `docs/testing.md`).
- ✅ **Phase 2 complete (stimulus depth):** additive **`v = 2`** protocol superset
  (every new field optional ⇒ a v1 state still renders mono) + a dual-pane
  **stereo** client renderer. Adds per-eye **13-bit clock-grid** targeting
  (`left`/`right.positions`; center + 12 clock hours), render `mode`
  (mono/vergence/align/paired/manual — `KITT` stays Phase 3), per-eye
  `rotationDeg` (+ lock), `aperture` (per-dot size), `eyeDistance` (pane offset),
  and an **A/B background** (`background.color`/`hz`) gated behind the existing
  photosensitivity consent. Dual-pane stereo is our design. Verified: server
  24/24, management 7/7, all builds clean. ✅ User-tested on a real device.
- ✅ **Phase 3 complete (controller ergonomics):** ephemeral **color memory
  slots** (Save + `M1–M4`, round-robin, controller-local signal); **fuller preset
  palette** (14 swatches incl. Far Red/Black/Red-Orange/Yellow-Green/Indigo/Magenta);
  per-channel **±1 fine-step** buttons (RGB + nm, lock-aware); **echo-back**
  delivery confirmation (client `AckState(ts)` → server `StateRendered` →
  controller shows ✓ rendered + round-trip ms); and the **`KITT` sweep** (additive
  optional `sweep` field, still `v = 2`; client animates position sinusoidally via
  rAF, works mono + stereo; reduced-motion settings change no stimulus, ADR 0009). Verified: server
  27/27, management 10/10, all builds clean. ✅ User-tested on a real device (incl. the sweep).
- ✅ **Tests + controller role (#25):** `ControlHub` contracts over real SignalR
  (`HubServer`/`HubPeer` harness), controller token, client `frameAt` (each frame a
  pure function of state + clock) and `ClientSession`, one Playwright smoke in its
  own CI job. Suites and commands: README › Tests. Verified: server 38/38,
  management 15/15, client 21/21, e2e 1/1, all builds clean.
- ✅ **Instrument look ([PR #52](https://github.com/Kombuchelada/lights/pull/52)):** the
  controller defaults to the instrument look; Classic stays selectable under **Look**, and a
  one-time notice says how to switch back ([ADR 0012](docs/adr/0012-instrument-look.md)).
  Live 2026-12-13.
- **No accounts/auth (Auth0 removed):** anyone can start a session; the 6-char code
  admits the client only — the controller joins with `JoinAsController(code,
controllerToken)`, the token returned by `POST /api/sessions` (kept in the
  controller tab's `sessionStorage`). A matching token takes the slot from an older
  connection (refresh, duplicated tab), whose `SendState` is then refused
  ([ADR 0011](docs/adr/0011-controller-token.md)). Auth0 was built then removed for a different future approach
  — see `docs/adr/0003-remove-auth0.md`; don't reintroduce it.
- **Deferred:** the rest of the SaaS roadmap (persistence/profiles, Stripe,
  scale-out, accounts). Full list in `docs/roadmap.md`.

## Deployed (live on Railway)

- ✅ **Live in production** on Railway (runbook: `docs/deployment.md`; decision: `docs/adr/0001-hosting-on-railway.md`). US "color" spelling throughout.
  - Controller: https://app.lumessa.xyz
  - Client (PWA): https://join.lumessa.xyz
  - Apex `https://lumessa.xyz` 301-redirects to the controller — a custom domain on lights-management (Namecheap **ALIAS**) redirected by its Caddyfile; Namecheap's URL-redirect record is HTTP-only, don't use it. Custom domains on **Namecheap** (BasicDNS); see `docs/deployment.md` for the DNS records. The `*-production.up.railway.app` defaults are retired in favor of these.
  - Server: private (`lights-server.railway.internal:8080`); front-ends run **Caddy** proxying `/api`+`/hubs` over private networking (same-origin, no CORS).
- **Deploys are Railway-native:** push to **`main`** → all three services auto-rebuild. Keep `main` aligned with the dev branch (`git branch -f main HEAD && git push origin main`). Railway's **Wait for CI** is on for all three services (a dashboard toggle; see `docs/deployment.md` → Deploys wait for green CI), so they rebuild only after CI is green; a red run on `main` skips that commit's deploy. `ci.yml` itself doesn't deploy.
- Railway project `lights` = `557f1afb-43e1-4dea-b4e3-6eb1878557c7`.
- **Caddyfile gotcha:** proxy `/api`+`/hubs` via `handle {}` blocks _before_ the SPA `try_files` fallback, or API calls get rewritten to `index.html` (405). See the Caddyfiles' comments.
