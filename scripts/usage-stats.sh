#!/usr/bin/env bash
# Lumessa usage counts from GoatCounter: visitors per page, plus the server's session events.
#
#   scripts/usage-stats.sh [days]        (default 30; days counted back from today, US Eastern)
#
# Needs a GoatCounter API token with "Read statistics". It reads GOATCOUNTER_SITE and
# GOATCOUNTER_READ_TOKEN from the environment, else from $GOATCOUNTER_ENV
# (default ~/.config/lumessa/goatcounter.env). Requires curl and jq.
#
# Events (no leading slash): session-created = sessions started; client-joined = sessions a
# headset client joined. Each counts once per session, so a refresh doesn't inflate it.
set -euo pipefail

days="${1:-30}"
[[ "$days" =~ ^[1-9][0-9]*$ ]] || { echo "usage: $0 [days]" >&2; exit 2; }

if [[ -z "${GOATCOUNTER_READ_TOKEN:-}" ]]; then
  env_file="${GOATCOUNTER_ENV:-$HOME/.config/lumessa/goatcounter.env}"
  [[ -r "$env_file" ]] || { echo "no GOATCOUNTER_READ_TOKEN and no $env_file" >&2; exit 1; }
  # shellcheck source=/dev/null
  . "$env_file"
fi
site="${GOATCOUNTER_SITE:-https://lumessa.goatcounter.com}"

start=$(TZ=America/New_York date -d "$((days - 1)) days ago" +%F)
end=$(TZ=America/New_York date -d tomorrow +%F)

api() { # path [extra query]
  curl -fsS -H "Authorization: Bearer $GOATCOUNTER_READ_TOKEN" "$site/api/v0/$1?start=$start&end=$end$2"
}

echo "Lumessa usage, $start to today (ET), from $site"
api stats/total '' | jq -r '"Visitors: \(.total - .total_events)   Event counts: \(.total_events)"'
echo
api stats/hits '&limit=100' | jq -r '
  (.hits | map(select(.event))) as $events
  | (.hits | map(select(.event | not))) as $pages
  | "Events (once per session):",
    (if ($events | length) == 0 then "  (none)" else ($events[] | "  \(.count)\t\(.path)") end),
    "Pages (unique visitors):",
    (if ($pages | length) == 0 then "  (none)" else ($pages[] | "  \(.count)\t\(.path)") end),
    (if .more then "(more than 100 paths; see the dashboard)" else empty end)'
