# Deployment — Lumessa on Railway

Phase-1 hosting runbook. The _why_ is in [`adr/0001-hosting-on-railway.md`](adr/0001-hosting-on-railway.md).

## Topology

One Railway **project**, three **services**, all built from this repo (build
context = repo root; each service sets `RAILWAY_DOCKERFILE_PATH`):

| Service             | Dockerfile                   | Public? | URL                                                      |
| ------------------- | ---------------------------- | ------- | -------------------------------------------------------- |
| `lights-server`     | `server/Dockerfile`          | private | `lights-server.railway.internal:8080` (no public domain) |
| `lights-management` | `apps/management/Dockerfile` | public  | `app.lumessa.xyz`                                        |
| `lights-client`     | `apps/client/Dockerfile`     | public  | `join.lumessa.xyz`                                       |

The two front-ends run **Caddy**, which serves the static bundle and
reverse-proxies `/api` + `/hubs` to the server over Railway's private network.
The browser only ever talks to its own origin, so there is no CORS and the
SignalR WebSocket upgrades cleanly. The server has **no public custom domain** —
it's reached privately at `lights-server.railway.internal:8080`.

## Service configuration (variables)

**`lights-server`**

- `ASPNETCORE_URLS=http://[::]:8080` — bind IPv6 so both the public edge and the
  private network reach it; fixed port keeps the private origin stable.
- `Client__BaseUrl=https://join.lumessa.xyz` — used to build the QR/join URL
  (`Program.cs` reads `Client:BaseUrl`; `__` is the env form of `:`). Before the
  custom domain was live this pointed at the client's `*.up.railway.app` URL.
- `GoatCounter__Url=https://lumessa.goatcounter.com` and `GoatCounter__Token` (a
  GoatCounter API token with only **Record pageviews**) — anonymous usage events
  (`session-created`, `client-joined`, keyed by session id) via
  `server/Lumessa.Api/UsageEvents.cs`. Unset (dev, tests), nothing is sent.
  `scripts/usage-stats.sh` reads the counts back.
- `RAILWAY_DOCKERFILE_PATH=server/Dockerfile`
- Networking: target port **8080**; healthcheck path `/healthz`.

**`lights-management`** and **`lights-client`**

- `SERVER_ORIGIN=http://lights-server.railway.internal:8080` — Caddy's proxy target.
- `RAILWAY_DOCKERFILE_PATH=apps/management/Dockerfile` / `apps/client/Dockerfile`
- `$PORT` is injected by Railway; Caddy listens on it (see each `Caddyfile`).

> Enable **Private Networking** on the project so `*.railway.internal` resolves.

## CI/CD

**Deployment is Railway-native:** connect the repo to each service and Railway
rebuilds from that service's Dockerfile on every push to `main` — no GitHub
Actions deploy step, no `RAILWAY_TOKEN` needed.

`.github/workflows/ci.yml` is the **quality gate** (it does not deploy). On push
to `main` and on every PR it builds and tests the server, controller, and client
and runs the lint/format checks; the job list is in the workflow itself.

### Deploys wait for green CI

> **Status: on** for all three services since 2026-12-07
> (`source.checkSuites: true`). It's a per-service dashboard toggle; the steps
> below turn it on, verify it, or turn it off.

With Railway's **Wait for CI** on for a service (steps below), a push to `main`
creates its deployment in a **WAITING** state until every GitHub Actions
workflow run on that commit has finished:

- all runs succeed → Railway builds and deploys;
- any run fails or is cancelled → that commit is **not** deployed (the previous
  deployment keeps serving; fix forward with a new commit);
- runs still unfinished after **2 hours** → the deployment is skipped.

Railway reads each workflow run's conclusion, not individual jobs, and ignores
checks from other GitHub apps. Only workflows that run on the pushed commit
count. `release.yml` runs only when a `v*` tag is pushed, and its run counts
against the tagged commit, so tag a commit after it has deployed
([releasing.md](releasing.md)) and the release never holds up a deploy. A newer
push to `main` cancels the older commit's CI run (`concurrency` in `ci.yml`), so
the older commit is skipped and the newer one deploys once its CI is green.

**Turn it on** (once per service; the Railway MCP and CLI don't expose this
setting, so it's a dashboard toggle):

1. Railway → project **lights** → **lights-server** → **Settings** → **Source**
   (the connected repo and its `main` branch trigger).
2. Switch on **Wait for CI**. If it's greyed
   out, Railway's GitHub app is asking for updated permissions: accept them
   (GitHub → Settings → Applications → Railway → review the permission request),
   then reload the page.
3. Repeat for **lights-management** and **lights-client**.
4. Verify: the Railway MCP `get-service-config` (or `describe-service`) shows
   `source.checkSuites: true` for each service. On the next push to `main`, the
   new deployment shows **Waiting for CI** until `ci.yml` goes green.

**Turn it off** by switching the same toggle off; deploys go back to building on
every push regardless of CI.

To deploy from a workflow instead (e.g. to gate on something other than a green
check), turn **off** Railway auto-deploy for each service and add a deploy job:
install the Railway CLI and run `railway up --service <name>` for each service,
with a repo secret `RAILWAY_TOKEN` (a Railway **project token**: Project →
Settings → Tokens).

## Custom domain (Namecheap DNS)

Live domain: **`lumessa.xyz`** (Namecheap BasicDNS — nameservers
`dns1/dns2.registrar-servers.com`). Both public front-ends use **subdomains**
(CNAME); the apex is a third custom domain on **lights-management** (via a
Namecheap **ALIAS** record) whose Caddy 301-redirects it to `app.lumessa.xyz`.

For each public service: Railway → service → Settings → Networking → **Custom
Domain** → enter `app.lumessa.xyz` (resp. `join.lumessa.xyz`). Railway shows a
**CNAME target _and_ a `_railway-verify` TXT record** — add **both** in Namecheap
(Advanced DNS → Host Records; the Host field takes only the left label):

| Host                   | Type  | Value                                                                 | Purpose                       |
| ---------------------- | ----- | --------------------------------------------------------------------- | ----------------------------- |
| `app`                  | CNAME | _(target Railway shows for lights-management)_                        | controller                    |
| `join`                 | CNAME | _(target Railway shows for lights-client)_                            | client PWA                    |
| `_railway-verify.app`  | TXT   | `railway-verify=…` _(Railway shows it)_                               | domain verification           |
| `_railway-verify.join` | TXT   | `railway-verify=…` _(Railway shows it)_                               | domain verification           |
| `@`                    | ALIAS | _(CNAME target Railway shows for `lumessa.xyz` on lights-management)_ | apex → Caddy 301 → controller |
| `_railway-verify`      | TXT   | `railway-verify=…` _(Railway shows it)_                               | apex domain verification      |

**Delete Namecheap's default parking records first** (`www` CNAME →
`parkingpage.namecheap.com` and any apex `A`/URL-redirect record), or they
conflict with the apex ALIAS. Don't use Namecheap's URL-redirect record for the
apex: its redirect server only speaks HTTP, so `https://lumessa.xyz` times out.
The apex redirect lives in `apps/management/Caddyfile` (`@apex` host matcher).
Keep the apex MX/SPF records (Namecheap email forwarding); ALIAS coexists with
them. `www` is unset — Railway's plan caps custom domains at two per service. Railway provisions + auto-renews TLS once DNS resolves.
After `join.lumessa.xyz` is live, set the server's
`Client__BaseUrl=https://join.lumessa.xyz` so QR codes point at the real domain.

> **Adding _and_ removing domains is dashboard-only** — the Railway MCP/agent has
> no tool to manage domains, so it can't mint CNAME targets or delete the default
> `*.up.railway.app` domains. Removing the defaults is safe: the front-ends reach
> the server over private networking and join URLs come from `Client__BaseUrl`.
> (You _can_ verify DNS from a shell — `dig @dns1.registrar-servers.com app.lumessa.xyz`
> hits Namecheap's authoritative NS directly, bypassing propagation.)

## Let an agent drive it (Railway MCP)

This decision was made AI-first. The first-party Railway MCP (it forces a
human-in-the-loop on destructive actions) is wired in via project-scoped
[`.mcp.json`](../.mcp.json) at the repo root:

```json
{ "mcpServers": { "railway": { "type": "http", "url": "https://mcp.railway.com" } } }
```

Because it's committed, every session sees the `railway` server; there are **no
secrets in the file** (OAuth handles auth). One-time steps:

1. **Authenticate** — in an interactive Claude Code session run `/mcp`, pick
   `railway`, and complete the browser OAuth flow. (Claude Code flags the server
   for auth when it first returns 401/403.)
2. The agent can then create the project/services, set the variables above, and
   manage domains on your behalf.

Equivalent CLI setup (instead of editing `.mcp.json` by hand):

- **Remote (recommended):** `claude mcp add railway --transport http https://mcp.railway.com`
- **Local:** `claude mcp add railway-mcp-server -- npx -y @railway/mcp-server`
  (uses your logged-in Railway CLI).

> **Web vs. desktop:** the OAuth `/mcp` flow needs an interactive client (Claude
> Code desktop/CLI). Authenticate there once; this sandboxed web environment
> can't open the browser flow itself. The GitHub Actions gate needs no MCP.

## First-deploy order

1. Create project + the three services from this GitHub repo (set each
   `RAILWAY_DOCKERFILE_PATH`); enable auto-deploy from `main`.
2. Set service variables (above); enable Private Networking.
3. Turn on **Wait for CI** for each service (see [Deploys wait for green
   CI](#deploys-wait-for-green-ci)).
4. Push to `main` → once `ci.yml` is green, Railway builds + deploys each
   service from its Dockerfile.
5. Verify `lights-server` `/healthz`, open `lights-management`, start a session,
   scan the QR into `lights-client`, confirm realtime control.
6. Set `Client__BaseUrl=https://join.lumessa.xyz` so QR codes point at the real
   domain (before the custom domain existed this was the client's
   `*.up.railway.app` URL).

## Rollback

Railway → service → Deployments → **Redeploy** a previous build. Or revert the
commit on `main` and let Railway redeploy it once CI is green.

## Notes / follow-ups

- CORS in `Program.cs` is dev-open. With same-origin Caddy proxying it isn't
  exercised in this topology, but tighten it (env-driven allowlist) before any
  non-prototype use.
- Single instance, in-memory sessions (see `docs/roadmap.md` limitations).
  Multi-instance needs the Azure SignalR / Redis backplane — the ADR's revisit
  trigger.
