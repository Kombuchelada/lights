#!/usr/bin/env bash
# Build the GitHub Pages site and check it. Exits non-zero on any failure.
#
#   scripts/check-site.sh [outDir]        (default: _site)
#
# 1. node scripts/build-site.mjs           site/ -> outDir
# 2. HTML validation: vnu (the Nu Html Checker) via Docker, image
#    ghcr.io/validator/validator pinned below (override with VNU_IMAGE); falls back to
#    `npx html-validate` when Docker or the image is unavailable. Prints which ran.
# 3. node scripts/check-site.mjs           JSON-LD parses + has the expected @type;
#                                          every internal href/src resolves.
set -euo pipefail

repo="$(cd "$(dirname "$0")/.." && pwd)"
out="$(realpath -m "${1:-$repo/_site}")"
# vnu 26.11.28. Pinned by digest: the image's newest version tag (24.10.17) is two years
# behind :latest. To bump: docker pull ghcr.io/validator/validator:latest, then
# docker image inspect --format '{{index .RepoDigests 0}}' ghcr.io/validator/validator:latest
vnu_image="${VNU_IMAGE:-ghcr.io/validator/validator@sha256:2dd4135ca29ec0ebf40d8cc34041214f43a516396384283ea92c98e67a3cd5e2}"
status=0

node "$repo/scripts/build-site.mjs" "$out"

have_vnu() {
  command -v docker >/dev/null || return 1
  docker image inspect "$vnu_image" >/dev/null 2>&1 || docker pull -q "$vnu_image" >/dev/null 2>&1
}

if have_vnu; then
  echo "HTML validator: vnu ($vnu_image)"
  # --Werror: warnings fail too. pipefail keeps vnu's exit status through the grep.
  if ! docker run --rm -v "$out:/site:ro" "$vnu_image" \
    java -jar /vnu.jar --skip-non-html --Werror /site 2>&1 \
    | { grep -v '^Picked up JAVA_TOOL_OPTIONS' || true; }; then
    status=1
  fi
else
  echo "HTML validator: html-validate (npx fallback; Docker or $vnu_image unavailable)"
  # The standard preset checks HTML conformance, not house style (doctype case etc.).
  npx --yes html-validate@11 --preset standard "$out/**/*.html" || status=1
fi

node "$repo/scripts/check-site.mjs" "$out" || status=1

if [[ $status -eq 0 ]]; then echo "check-site: OK"; else echo "check-site: FAILED" >&2; fi
exit $status
