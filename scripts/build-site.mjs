#!/usr/bin/env node
// Build the GitHub Pages site: site/ -> _site/ (gitignored). Dependency-free.
//
//   node scripts/build-site.mjs [outDir]
//
// - Copies site/ as-is, minus site/_partials/.
// - In every .html page, replaces `<!-- include:header -->` / `<!-- include:footer -->`
//   with site/_partials/header.html / footer.html, then replaces `{{root}}` with the
//   page's relative path back to the site root (`./`, `../../`, ...), so pages at any
//   depth (e.g. posts/<slug>/index.html) reuse the same partials. 404.html is served
//   at arbitrary depths by GitHub Pages, so it gets the absolute base path instead.
// - Copies the shared media from docs/images/ into _site/media/, only the files that
//   exist, so the build works before the demo recording lands.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(repo, 'site');
const out = resolve(repo, process.argv[2] ?? '_site');
const partials = join(src, '_partials');

/** Path the site is served under on GitHub Pages (a project site). */
const BASE_PATH = '/lights/';
const MEDIA = ['social-preview.png', 'demo.gif', 'demo.mp4', 'demo-poster.png'];

const include = Object.fromEntries(
  ['header', 'footer'].map((name) => [name, readFileSync(join(partials, `${name}.html`), 'utf8').trimEnd()]),
);

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

function rootFor(rel) {
  if (rel === '404.html') return BASE_PATH;
  const depth = rel.split(sep).length - 1;
  return depth === 0 ? './' : '../'.repeat(depth);
}

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

let pages = 0;
for (const file of walk(src)) {
  const rel = relative(src, file);
  if (rel === '_partials' || rel.startsWith(`_partials${sep}`)) continue;
  const dest = join(out, rel);
  mkdirSync(dirname(dest), { recursive: true });
  if (!rel.endsWith('.html')) {
    cpSync(file, dest);
    continue;
  }
  const html = readFileSync(file, 'utf8')
    .replace(/<!-- include:(\w+) -->/g, (m, name) => {
      if (!(name in include)) throw new Error(`${rel}: unknown include "${name}"`);
      return include[name];
    })
    .replaceAll('{{root}}', rootFor(rel));
  writeFileSync(dest, html);
  pages++;
}

const media = MEDIA.filter((name) => existsSync(join(repo, 'docs/images', name)));
if (media.length) mkdirSync(join(out, 'media'), { recursive: true });
for (const name of media) cpSync(join(repo, 'docs/images', name), join(out, 'media', name));

console.log(`built ${relative(repo, out) || out}: ${pages} page(s); media: ${media.join(', ') || 'none'}`);
