@AGENTS.md

# CLAUDE.md — Claude Code specifics

`AGENTS.md` (imported above) is the canonical guide. This file holds only what
is specific to Claude Code.

## SessionStart hook

`.claude/hooks/session-start.sh` (registered in `.claude/settings.json`) runs at
the start of every session:

- **Everywhere:** sets `core.hooksPath` to `.githooks`, which enables the
  pre-commit hook (Prettier on staged files, then the `lint:css` guard).
- **Claude Code on the web only** (`CLAUDE_CODE_REMOTE=true`):
  - **Branch sync** (`sync_branch_with_main`): work on the per-session `claude/*`
    branch; the hook fast-forwards it to `origin/main` so sessions never start on
    stale code. It skips a dirty tree and warns, without merging, on a branch
    that has diverged.
  - Installs the .NET SDK 10 from `packages.microsoft.com` (`dot.net`/`aka.ms`
    are network-blocked in that container; NuGet is reachable), runs
    `npm install` at the repo root (Prettier) and for `packages/protocol`, `apps/client` and `apps/management`,
    and warms `dotnet restore`.

## Commits

- Commit footer: the session URL line.

## Railway MCP

Wired via `.mcp.json` (`https://mcp.railway.com`). On a new machine, authenticate
once with `/mcp` → `railway` (OAuth, interactive client only). The project id
is under Deployed in `AGENTS.md`.
