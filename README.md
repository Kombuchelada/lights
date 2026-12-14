<h1 align="center">Lumessa</h1>

<p align="center">
  Realtime light-stimulus control for a phone-in-a-headset display.
  <br />
  <a href="https://app.lumessa.xyz"><strong>Controller</strong></a> ·
  <a href="https://join.lumessa.xyz"><strong>Client</strong></a> ·
  <a href="https://kombuchelada.github.io/lights/"><strong>Website</strong></a> ·
  <a href="docs/architecture.md">Architecture</a> ·
  <a href="docs/protocol.md">Protocol</a> ·
  <a href="docs/roadmap.md">Roadmap</a>
</p>

<p align="center">
  <a href="https://github.com/Kombuchelada/lights/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/Kombuchelada/lights/actions/workflows/ci.yml/badge.svg" /></a>
  <a href="https://github.com/Kombuchelada/lights/releases"><img alt="Release" src="https://img.shields.io/github/v/release/Kombuchelada/lights?sort=semver" /></a>
  <a href="#checks"><img alt="Lint: ESLint" src="https://img.shields.io/badge/lint-ESLint-4B32C3?logo=eslint&logoColor=white" /></a>
  <a href="#checks"><img alt="Code style: Prettier" src="https://img.shields.io/badge/code_style-Prettier-F7B93E?logo=prettier&logoColor=white" /></a>
  <a href="#checks"><img alt="C# style: dotnet format" src="https://img.shields.io/badge/C%23_style-dotnet_format-512BD4?logo=dotnet&logoColor=white" /></a>
  <a href="#checks"><img alt="Workflows: actionlint" src="https://img.shields.io/badge/workflows-actionlint-2088FF?logo=githubactions&logoColor=white" /></a>
  <img alt=".NET 10" src="https://img.shields.io/badge/.NET-10-512BD4?logo=dotnet&logoColor=white" />
  <img alt="Angular 21" src="https://img.shields.io/badge/Angular-21-DD0031?logo=angular&logoColor=white" />
  <img alt="SignalR" src="https://img.shields.io/badge/realtime-SignalR-0078D4" />
  <img alt="PWA" src="https://img.shields.io/badge/client-PWA-5A0FC8" />
</p>

<p align="center">
  <a href="docs/images/demo.mp4"><img alt="Demo: the controller (left) drives the client (right, a phone in a headset) in realtime. The client joins by typing the session code. Then the light on the client dims and brightens, shrinks and grows, moves to new positions on the screen, and sweeps slowly from side to side, each change following the controller's sliders." src="docs/images/demo.gif" width="960" /></a>
  <br />
  <sub>Recorded automatically from a local stack (<a href="docs/images/demo.mp4">MP4</a>).</sub>
</p>

An operator uses the **controller** to drive a colored light on a **client** screen:
a phone in a Cardboard-style headset, or any browser. Every change reaches the
client in realtime, and the controller confirms when it has rendered.

> [!WARNING]
> Lumessa can flash the screen. Flashing light can trigger seizures in people with
> photosensitive epilepsy. Flicker and background alternation are clamped, flagged
> in the high-risk 15–25 Hz band, and only render after the person at the client
> gives explicit consent. **Lumessa is not a medical device.**

## Features

- **Color**: RGB sliders with ±1 fine steps, channel lock, 14 presets, a custom
  picker, four in-session memory slots, and spectral color by wavelength
  (380–780 nm).
- **Light**: brightness, size, and X/Y position, using normalized geometry so the
  same state renders the same way on any screen.
- **Stereo / VR**: a dual-pane renderer with per-eye 13-point clock-grid
  targeting. Modes are vergence, align, paired, and manual. Each eye has its own
  rotation, and there are controls for aperture and eye distance.
- **Temporal stimuli**: flicker, an A/B alternating background, and a sweep that
  oscillates the light along one axis. The client animates all three locally, so
  timing doesn't depend on the network.
- **Pairing**: start a session, then join it from the client with a 6-character
  code, a QR code (the client can scan it with its own camera), or a link.
- **Controller UX**: light, dark, and system themes, a compact view, collapsible
  cards with live summaries, and a sticky live preview. It is keyboard-operable
  and meets WCAG AA ([audit](docs/accessibility.md)).
- **Client**: an installable PWA that paints pure black around the light, with
  Screen Wake Lock, tap-to-fullscreen, and reconnect on refresh.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/controller-dark.png" />
  <img alt="The Lumessa controller: a live stereo preview above cards for color, position, stereo targeting, flicker, A/B background, and sweep." src="docs/assets/controller-light.png" />
</picture>

<p align="center">
  <img alt="The client rendering a two-pane stereo stimulus on a black screen." src="docs/assets/client-stereo.png" width="640" />
</p>

## How it works

```
 Controller (Angular)                         Client (Vite PWA)
  ─ starts a session (no account)              ─ joins by code
  ─ POST /api/sessions → code + QR             ─ renders state on a canvas
          │                                              ▲
          │ SendState(LightState)        ReceiveState    │
          ▼                                              │
        ┌──────────────────────────────────────────────────┐
        │ ASP.NET Core · SignalR /hubs/control              │
        │ validates + clamps every state · relays per group │
        │ keeps the last state to resync rejoining clients  │
        └──────────────────────────────────────────────────┘
```

Clients receive the stimulus as declarative **state**, never per-frame commands.
The server is authoritative: every `LightState` passes through
`ProtocolLimits.Sanitize`. The wire contract is versioned, and `v2` is a strict
superset of `v1`. See [`docs/protocol.md`](docs/protocol.md).

| Path                                      | What it is                                                                                                                                             |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [`server/`](server)                       | ASP.NET Core (.NET 10) minimal API + SignalR hub. `Lumessa.Core` holds the domain (DTOs, limits, sessions); `Lumessa.Api.Tests` holds the xUnit tests. |
| [`apps/management/`](apps/management)     | The controller: Angular 21, zoneless and signal-based, using token-based SCSS ([design system](docs/design-system.md)).                                |
| [`apps/client/`](apps/client)             | The client: vanilla TypeScript + Vite PWA with a canvas renderer.                                                                                      |
| [`packages/protocol/`](packages/protocol) | Shared TypeScript protocol types and limits, mirroring the C# DTOs. The apps consume it through a path alias, so it needs no build step.               |
| [`docs/`](docs)                           | Architecture, protocol, roadmap, testing, deployment, and ADRs.                                                                                        |

## Getting started

**Prerequisites:** Node.js 22 or later, and the .NET 10 SDK.

```bash
# Server: http://localhost:5000
cd server && dotnet run --project Lumessa.Api

# Controller: http://localhost:4200
cd apps/management && npm install && npm start

# Client: http://localhost:5173
cd apps/client && npm install && npm run dev
```

Both front-ends proxy `/api` and `/hubs` to the server. In the controller, click
**Start session**, then open the client and enter the code. No account or login
is needed.

To test on a real phone (camera scanning, fullscreen, wake lock, and PWA install
all need HTTPS), see [`docs/testing.md`](docs/testing.md).

### Tests

| Suite                   | What it covers                                                                                                           | Run it                                                            |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| Server (xUnit)          | Limits, sessions, and the `ControlHub` contracts over real SignalR                                                       | `dotnet test server/Lumessa.sln`                                  |
| Controller (Vitest)     | `ControlService` (controller token, rejoin) and the app shell                                                            | `cd apps/management && npm test -- --watch=false`                 |
| Client (Vitest)         | `frameAt` (what each frame shows) and `ClientSession` (join, auto-join, code memory)                                     | `cd apps/client && npm test`                                      |
| End-to-end (Playwright) | One smoke of controller → server → client: the client canvas follows the controller and the controller sees "✓ Rendered" | `cd e2e && npm ci && npx playwright install chromium && npm test` |

The end-to-end run starts its own server and both front-ends on ports 5100, 4300
and 5273, so it never touches a dev stack on the default ports; set
`E2E_SERVER_PORT`, `E2E_CONTROLLER_PORT` or `E2E_CLIENT_PORT` to move them. It
needs `npm ci` in `apps/management` and `apps/client` first. If those ports are
already taken the run fails rather than test someone else's servers; set
`E2E_REUSE=1` to reuse servers you started yourself.

Alongside the suites, `cd apps/management && npm run lint:css` checks the design
tokens, and `npm run build` in each app typechecks and builds it. CI runs all of
these on every push and pull request.

Tests go on the copy of the code that production runs. The story behind that
rule: [Seven passing tests for code that never ran](https://kombuchelada.github.io/lights/posts/auditing-ai-written-tests/).

### Demo recording

The demo above is the output of a script, not a screen capture by hand. It
starts its own server, controller, and client on free local ports, drives the
controller and the client side by side with Playwright, and encodes
`docs/images/demo.mp4`, `demo.gif`, and `demo-poster.png` with ffmpeg:

```bash
npm ci --prefix apps/management && npm ci --prefix apps/client && npm ci --prefix scripts/demo
npx --prefix scripts/demo playwright install chromium-headless-shell   # once
node scripts/demo/record.mjs            # --help for ports, size, and pacing options
```

It needs ffmpeg and the .NET SDK, and stops only the processes it started.

### Checks

Lint and format checks, each its own job or step in CI (the CI badge above is their combined
status):

```bash
npm install                                      # once, at the repo root: Prettier
npm run format:check                             # Prettier: TS, HTML, CSS, JSON, Markdown, YAML
npm run format                                   # ...and fix it
npm run lint                                     # ESLint in protocol, client, and controller
cd apps/management && npm run lint               # ESLint, one package (also apps/client, packages/protocol)
dotnet format server/Lumessa.sln --verify-no-changes   # C# style (drop the flag to fix)
docker run --rm -v "$PWD:/repo" -w /repo rhysd/actionlint:1.7.12 -color   # workflows
```

The pre-commit hook (`.githooks/pre-commit`, on via `git config core.hooksPath .githooks`)
runs Prettier on staged files and re-stages them, so formatting rarely reaches CI. `git blame`
skips the one-time reformat with `git config blame.ignoreRevsFile .git-blame-ignore-revs`.

## Deployment

Production runs on [Railway](https://railway.com) as three services. Two Caddy
front-ends proxy `/api` and `/hubs` over private networking to the private API
service. Pushes to `main` deploy automatically. See
[`docs/deployment.md`](docs/deployment.md) and
[ADR 0001](docs/adr/0001-hosting-on-railway.md).

| Service    | URL                        |
| ---------- | -------------------------- |
| Controller | <https://app.lumessa.xyz>  |
| Client     | <https://join.lumessa.xyz> |

## How it's built

I built Lumessa with AI coding agents writing nearly all of the code, tests and
docs. I owned the product and safety decisions, the protocol design, testing on
real devices, review and acceptance, and deployment. Agents work from
[`AGENTS.md`](AGENTS.md) and the ADRs below, and larger changes run as spec
issues split into tickets for parallel agents, ending in a PR I review.
[How I built it](docs/how-it-was-built.md) covers the workflow and three examples
from the history, including tests that covered code production never ran.

## Documentation

| Doc                                        | Covers                                                                              |
| ------------------------------------------ | ----------------------------------------------------------------------------------- |
| [Architecture](docs/architecture.md)       | Components, pairing and session lifecycle, design principles                        |
| [Protocol](docs/protocol.md)               | The hub methods and events, `LightState`, limits, and versioning                    |
| [Roadmap](docs/roadmap.md)                 | What's built, what's next, and what's deferred                                      |
| [Testing](docs/testing.md)                 | HTTPS/LAN setup for real devices and the manual test scripts                        |
| [Accessibility](docs/accessibility.md)     | The audit findings and the a11y checklist                                           |
| [Design system](docs/design-system.md)     | Controller tokens and how stylelint enforces them                                   |
| [Deployment](docs/deployment.md)           | The Railway services, domains, and DNS                                              |
| [Releasing](docs/releasing.md)             | Versioning, cutting a release, and the release workflow ([changelog](CHANGELOG.md)) |
| [Glossary](CONTEXT.md)                     | Domain vocabulary                                                                   |
| [How I built it](docs/how-it-was-built.md) | The agent workflow, what I owned, and worked examples                               |
| [`AGENTS.md`](AGENTS.md)                   | The guide AI agents work from: layout, checks, conventions, gotchas                 |

### Architecture decision records

| ADR                                                             | Decision                                               |
| --------------------------------------------------------------- | ------------------------------------------------------ |
| [0001](docs/adr/0001-hosting-on-railway.md)                     | Host on Railway                                        |
| [0002](docs/adr/0002-css-design-system-over-framework.md)       | Handcrafted CSS with tokens, not a UI framework        |
| [0003](docs/adr/0003-remove-auth0.md)                           | Remove Auth0; no accounts for now                      |
| [0004](docs/adr/0004-server-authoritative-state.md)             | The server sanitizes every state it stores or relays   |
| [0005](docs/adr/0005-declarative-state-client-timed-stimuli.md) | Sync declarative state; time the stimuli on the client |
| [0006](docs/adr/0006-additive-protocol-versioning.md)           | Grow the protocol additively; v2 is a superset of v1   |
| [0007](docs/adr/0007-dual-pane-stereo-clock-grid.md)            | Dual-pane stereo render with clock-grid targeting      |
| [0008](docs/adr/0008-echo-back-delivery-confirmation.md)        | Echo-back: the client confirms each state it renders   |
| [0009](docs/adr/0009-photosensitivity-consent-gate.md)          | Gate every flash behind consent on the client          |
| [0010](docs/adr/0010-session-code-as-only-gate.md)              | The session code is the only gate                      |
| [0011](docs/adr/0011-controller-token.md)                       | A controller token gates the controller role           |

## Security

Report vulnerabilities privately; see [`SECURITY.md`](SECURITY.md).

## Support

- **Questions and ideas:** ask in [Discussions](https://github.com/Kombuchelada/kombuchelada.github.io/discussions), one forum for all my projects.
- **Bugs:** [open an issue](https://github.com/Kombuchelada/lights/issues/new/choose).
- **No GitHub account:** [other ways to reach me](https://kombuchelada.github.io/#help).

If Lumessa is useful to you, you can [support my work on Ko-fi](https://ko-fi.com/captain_dan).

## License

Copyright © 2026 Daniel Lynch. All rights reserved. The source is public for
reference only and grants no license to use, copy, modify, or distribute it. See
[`LICENSE`](LICENSE).
