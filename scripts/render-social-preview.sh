#!/usr/bin/env bash
# Render the social preview card (Open Graph / Twitter image) with headless Chromium.
#
#   scripts/render-social-preview.sh [source.html] [out.png]
#
# Defaults: docs/images/social-preview.html -> docs/images/social-preview.png (1280x640).
# Set CHROMIUM to pick the browser binary (default: chromium, then google-chrome).
set -euo pipefail

repo="$(cd "$(dirname "$0")/.." && pwd)"
src="$(realpath "${1:-$repo/docs/images/social-preview.html}")"
out="$(realpath -m "${2:-$repo/docs/images/social-preview.png}")"
width=1280
height=640

browser="${CHROMIUM:-}"
if [[ -z "$browser" ]]; then
  for candidate in chromium chromium-browser google-chrome; do
    if command -v "$candidate" >/dev/null; then browser="$candidate"; break; fi
  done
fi
[[ -n "$browser" ]] || { echo "no Chromium found; set CHROMIUM=/path/to/chrome" >&2; exit 1; }

# Render into a fresh temp dir and move into place only once the check passes, so a
# failed render can neither leave a stale PNG that passes nor clobber the committed one.
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
png="$work/render.png"

# Chromium is chatty on stderr even when it works: keep its log, show it only on failure.
if ! "$browser" --headless --disable-gpu --hide-scrollbars --force-device-scale-factor=1 \
  --window-size="$width,$height" --screenshot="$png" "file://$src" 2>"$work/chromium.log" \
  || [[ ! -s "$png" ]]; then
  echo "Chromium did not render $src:" >&2
  cat "$work/chromium.log" >&2
  exit 1
fi

# Fail if the PNG isn't exactly the size the og:image tags declare.
size="$(python3 -c 'import struct,sys; d=open(sys.argv[1],"rb").read(24); print("%dx%d" % struct.unpack(">II", d[16:24]))' "$png")"
[[ "$size" == "${width}x${height}" ]] || { echo "rendered $size, want ${width}x${height}" >&2; exit 1; }
mv "$png" "$out"
echo "wrote $out ($size)"
