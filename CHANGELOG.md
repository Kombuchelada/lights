# Changelog

All notable changes to Lumessa are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project
adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html). The version lives in the root
`package.json`; [`docs/releasing.md`](docs/releasing.md) covers cutting a release.

## [Unreleased]

### Added

- The site footer links Ko-fi, to support the project, and [kombuchelada.github.io](https://kombuchelada.github.io)
  for help and my other projects. The README has a matching Support section.
- The project site (not the controller or client) also counts visits with
  [Cloudflare Web Analytics](https://www.cloudflare.com/web-analytics/), anonymously and without
  cookies, alongside GoatCounter. Its footer names both.
- A new look for the controller, now the default: a light instrument panel with a spectrum ruler
  you drag to set the wavelength, a binocular preview of what the client shows, keys for the color
  presets with each name printed above, and small dot-matrix readouts. It has light and dark
  themes.
- **Look** in the controller's top bar switches between the new **Instrument** look and the
  **Classic** one. The first visit after the change shows a notice that explains how to switch
  back.

- Terms of use on the controller: the operator ticks "I have read and agree" before **Start
  session**. Acceptance is remembered per browser until the terms change.
- Anonymous usage counts with [GoatCounter](https://www.goatcounter.com), without cookies: page
  visits on the site and the controller, and, from the server, each session started and each
  session a client joins. The terms and the site footer say so; operators accept the updated terms
  once.

### Changed

- The project site uses the shared Kombuchelada design, like the other Kombuchelada sites: a
  family bar at the top, a plate in the opening section listing what Lumessa runs on, how the
  client pairs and what it costs, and the same footer, now with links to ask a question and report
  a bug. Every page, section and link it had is still there. The controller and client are
  unchanged.
- Docs and the controller describe the person at the controller as the **operator**, not a
  clinician: Lumessa is a general-purpose tool and makes no clinical claims.

## [0.5.0] - 2026-12-08

The first tagged release. The session code alone no longer grants control of the light, tests now
cover the hub, the client and the realtime path, CI gains lint and format checks, and the project
has a site.

### Added

- Lint and format checks in CI, each its own named job or step: ESLint (angular-eslint for the
  controller, typescript-eslint for the client and protocol), Prettier `--check` repo-wide (TS,
  HTML, CSS, JSON, Markdown, YAML), `dotnet format --verify-no-changes` for the server, and
  actionlint for the workflows. Local `npm run lint` / `format` / `format:check` scripts, and the
  pre-commit hook now runs Prettier on staged files. README badges for each check.
- Versioned releases: this changelog, the root `package.json` version as the single source of
  truth, `scripts/release-notes.mjs`, and a release workflow that turns a `vX.Y.Z` tag into a
  GitHub Release (with a `workflow_dispatch` dry run). See `docs/releasing.md`.
- A Release badge in the README.
- Tests for the realtime path: `ControlHub` contracts over a real SignalR connection, a client
  Vitest suite (`frameAt`, the pure per-frame timing for flicker, A/B background and sweep, plus
  `ClientSession`), controller `ControlService` specs, and a Playwright end-to-end smoke
  (controller → server → client canvas → "rendered" echo) that runs as its own CI job.
- A project site on GitHub Pages, <https://kombuchelada.github.io/lights/>, with search metadata,
  a sitemap, an automatically recorded demo GIF, and a first blog post,
  [Seven passing tests for code that never ran](https://kombuchelada.github.io/lights/posts/auditing-ai-written-tests/).
- Architecture decision records 0004–0011 under `docs/adr/`, a how-it-was-built page
  (`docs/how-it-was-built.md`), and `AGENTS.md` as the guide for coding agents.

### Changed

- The client's sweep no longer pauses when the device asks for reduced motion. No stimulus (sweep,
  flicker or A/B background) changes with that setting: the motion and flashing are deliberate,
  and photosensitivity consent stays the gate for flashing (ADR 0009).
- Deploys can wait for green CI: `docs/deployment.md` documents turning on Railway's "Wait for CI"
  for each service, so a red run skips that commit's deploy.
- The repo was reformatted with Prettier once (listed in `.git-blame-ignore-revs`); the
  controller's Prettier config is now the repo-wide `.prettierrc`.
- Dependencies: `@microsoft/signalr` 10 in the client and controller, jsdom 30, Node 26 for the
  front-end images and CI, and Microsoft.NET.Test.Sdk 17.14.

### Security

- Holding the 6-character session code no longer makes anyone a controller. `POST /api/sessions`
  now also returns a `controllerToken` (never in the join link or QR code), the controller joins
  with `JoinAsController(code, controllerToken)`, and `JoinSession` admits only the client. A
  controller tab that another tab has taken over can no longer send state. Installed client PWAs
  keep working unchanged (ADR 0011).

## [0.4.0] - 2026-12-06

Controller redesign, the Lumessa rebrand and custom domains, a toolchain refresh, and a public
repo. Auth0 accounts came and went within this release.

### Added

- Controller layout: a responsive masonry card grid, a persisted compact view, and collapsible
  cards that show a live summary when collapsed, with expand-all and collapse-all.
- Connect card with three join methods (scan the QR code, type the code, open the link), plus Copy
  link and a pre-filled Email link. Once a client connects, the card collapses into a header
  session badge whose popover shows the code, the join link, and the round-trip readout.
- A "Preview - what the client sees" label on the live preview.
- The client reconnects on page refresh: the joined code is kept in `sessionStorage` and replayed
  through the `?code=` auto-join path. This replaces the long-press recovery gesture.
- Controller design-system tokens (spacing, radius, and type scales) with stylelint enforcement
  and a pre-commit hook that runs `stylelint --fix` on staged SCSS (ADR 0002).
- An inline-SVG icon set in place of emoji, a real page title, meta description, theme color, and
  SVG favicon.
- Custom domains: the controller at <https://app.lumessa.xyz> and the client at
  <https://join.lumessa.xyz>.
- Monthly grouped Dependabot updates for npm, NuGet, Actions, and Docker.
- A rewritten README, `LICENSE` (all rights reserved), `SECURITY.md`, and a `CONTEXT.md` glossary.

### Changed

- Renamed from Lights to Lumessa throughout: the C# `Lumessa.*` projects, the `@lumessa/*` npm
  scope, and all visible text. The Railway service names keep `lights-*`.
- User-facing copy says "client device" instead of assuming a headset.
- Segmented controls share their row evenly and wrap instead of clipping options.
- The controller derives the join host from the join URL the server issues.
- Node 20 (end of life) to Node 24 in the Dockerfiles and CI, with `engines` at `>=22`; in-range
  dependency updates clear the Angular runtime advisories.
- CI uses current action versions, npm caching, concurrency, and a read-only token, and runs the
  controller unit tests.
- Test audit: the nm-to-RGB tests now cover the TypeScript `wavelengthToRgb` that production runs,
  and redundant tests are gone.

### Removed

- Auth0 accounts. Operator login (server JWT validation, a controller login, account-owned
  sessions) shipped during this cycle and was then removed; anyone can start a session, and the
  6-character code is the only gate (ADR 0003).
- Dead code: the unused C# wavelength converter and `ISessionStore.Remove`/`PurgeExpired`.

### Fixed

- `https://lumessa.xyz` timed out; the apex is now a Railway custom domain whose Caddyfile 301s
  to <https://app.lumessa.xyz>.
- The compact-view toggle had no effect.
- Form controls fell back to the browser font instead of the app font.
- An undefined `--fg` token, and SCSS lint errors that turned CI red.

## [0.3.0] - 2026-05-29

Phase 3: controller ergonomics. Every addition is optional, so the protocol stays `v = 2`.

### Added

- Four in-session color memory slots (Save, then `M1`–`M4`, filled round-robin).
- A 14-swatch preset palette, adding Far Red, Black, Red-Orange, Yellow-Green, Indigo, and
  Magenta.
- ±1 fine-step buttons on each RGB channel and on wavelength, honoring the channel lock.
- Echo-back delivery confirmation: the client acknowledges each rendered state, and the controller
  shows it as rendered with the round-trip time.
- The `KITT` sweep: an optional `sweep` field the client animates locally along one axis, in mono
  and stereo, honoring `prefers-reduced-motion`.

## [0.2.0] - 2026-05-29

Phase 2: stimulus depth, as the additive `v = 2` protocol. Every new field is optional, so a `v1`
state still renders mono.

### Added

- A dual-pane stereo client renderer with render modes `mono`, `vergence`, `align`, `paired`, and
  `manual`.
- Per-eye targeting on a 13-point clock grid (center plus 12 clock hours), as a 13-bit mask per
  eye.
- Per-eye rotation with a lock, aperture (per-dot size), and eye distance (pane offset).
- An A/B alternating background, gated behind the same photosensitivity consent as flicker.

## [0.1.0] - 2026-05-29

Phase 1: the working light-control prototype (milestones M0–M7).

### Added

- Server: an ASP.NET Core minimal API and SignalR `ControlHub` with in-memory sessions,
  6-character join codes, and an authoritative `ProtocolLimits.Sanitize` on every state.
- Client: a vanilla TypeScript + Vite PWA that renders the light on a pure-black canvas, with
  fullscreen, Screen Wake Lock, and joining by code, `?code=` link, or camera QR scan.
- Controller: an Angular, zoneless, signal-based surface with RGB sliders and channel lock, a
  wavelength (nm) picker, presets, brightness, size, and X/Y position, flicker with a high-risk
  warning and a consent gate, a live preview, a QR join code, and light, dark, and system themes.
- A shared TypeScript protocol package mirroring the C# DTOs, with normalized 0..1 geometry.
- Accessibility: keyboard-operable radiogroups, WCAG AA contrast, and live-region status
  (`docs/accessibility.md`).
- Docs for the architecture, protocol, roadmap, real-device testing over HTTPS, and Railway
  deployment.

[unreleased]: https://github.com/Kombuchelada/lights/compare/v0.5.0...HEAD
[0.5.0]: https://github.com/Kombuchelada/lights/releases/tag/v0.5.0
[0.4.0]: https://github.com/Kombuchelada/lights/tree/e1723276702752befeac529e12a031bfbca06627
[0.3.0]: https://github.com/Kombuchelada/lights/tree/aff53f50b84ee9aad9ef233a2b2d7c694fe7627b
[0.2.0]: https://github.com/Kombuchelada/lights/tree/7f9e0cf9659bec7d8a9a4b1e08c22e81159c6c48
[0.1.0]: https://github.com/Kombuchelada/lights/tree/7f9e0cf9659bec7d8a9a4b1e08c22e81159c6c48
