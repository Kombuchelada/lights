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

"$browser" --headless --disable-gpu --hide-scrollbars --force-device-scale-factor=1 \
  --window-size="$width,$height" --screenshot="$out" "file://$src" 2>/dev/null

# Fail if the PNG isn't exactly the size the og:image tags declare.
size="$(python3 -c 'import struct,sys; d=open(sys.argv[1],"rb").read(24); print("%dx%d" % struct.unpack(">II", d[16:24]))' "$out")"
[[ "$size" == "${width}x${height}" ]] || { echo "rendered $size, want ${width}x${height}" >&2; exit 1; }
echo "wrote $out ($size)"
