#!/usr/bin/env node
// Verify a release tag and print its CHANGELOG section as release notes.
//
//   node scripts/release-notes.mjs [vX.Y.Z | X.Y.Z]
//
// With no argument it checks the version in the root package.json. It exits
// non-zero, with the reason on stderr, unless:
//   - the version is plain SemVer X.Y.Z (an optional leading "v" is dropped),
//   - it equals the root package.json "version", and
//   - CHANGELOG.md has a "## [X.Y.Z] - YYYY-MM-DD" section with a non-empty body.
// On success the section body goes to stdout. The release workflow
// (.github/workflows/release.yml) runs this; see docs/releasing.md.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function fail(message) {
  console.error(`release-notes: ${message}`);
  process.exit(1);
}

function read(file) {
  try {
    return readFileSync(join(root, file), 'utf8');
  } catch (err) {
    fail(`cannot read ${file}: ${err.message}`);
  }
}

const args = process.argv.slice(2);
if (args.length > 1 || args[0] === '-h' || args[0] === '--help') {
  console.error('usage: node scripts/release-notes.mjs [vX.Y.Z | X.Y.Z]');
  process.exit(2);
}

const pkgVersion = JSON.parse(read('package.json')).version;
const input = args[0] || pkgVersion;
const version = input.replace(/^v/, '');

if (!/^\d+\.\d+\.\d+$/.test(version)) {
  fail(`"${input}" is not a release version; expected vX.Y.Z or X.Y.Z`);
}
if (version !== pkgVersion) {
  fail(
    `v${version} does not match package.json version ${pkgVersion}; ` +
      'bump "version" in the root package.json or tag the matching version',
  );
}

const lines = read('CHANGELOG.md').split(/\r?\n/);
const escaped = version.replace(/\./g, '\\.');
const start = lines.findIndex((line) => new RegExp(`^## \\[${escaped}\\]`).test(line));
if (start === -1) {
  fail(`CHANGELOG.md has no "## [${version}] - YYYY-MM-DD" section`);
}
const dated = new RegExp(`^## \\[${escaped}\\] - (\\d{4}-\\d{2}-\\d{2})\\s*$`).exec(lines[start]);
if (!dated) {
  fail(`CHANGELOG.md heading "${lines[start]}" needs a date: "## [${version}] - YYYY-MM-DD"`);
}
// Date.parse rolls an impossible day over (2026-02-31 is March 3), so the date
// must survive a round trip unchanged.
const time = Date.parse(dated[1]);
if (Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== dated[1]) {
  fail(`CHANGELOG.md heading "${lines[start]}" has an impossible date ${dated[1]}`);
}

// The body runs to the next "## " heading. The last section is followed by the
// compare-link definitions ("[x.y.z]: https://..."), which aren't notes.
let end = lines.findIndex((line, i) => i > start && line.startsWith('## '));
if (end === -1) end = lines.length;
const body = lines.slice(start + 1, end).filter((line) => !/^\[[^\]]+\]: \S/.test(line));
const notes = body.join('\n').trim();
if (!notes) {
  fail(`CHANGELOG.md section [${version}] is empty`);
}

process.stdout.write(`${notes}\n`);
