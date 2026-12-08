#!/usr/bin/env node
// Structural checks on the built site (run by scripts/check-site.sh after the build):
//   1. every JSON-LD block parses and has the @type its page expects
//      (index.html -> SoftwareApplication, posts/<slug>/index.html -> BlogPosting);
//   2. every internal href/src/srcset/poster in an HTML page resolves to a file in the site,
//      and so does every absolute URL on the site's own base (canonical, og:image,
//      sitemap <loc>, robots Sitemap:).
//
//   node scripts/check-site.mjs [siteDir]      (default: _site)
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const site = resolve(repo, process.argv[2] ?? '_site');
const BASE_URL = 'https://kombuchelada.github.io/lights/';
const BASE_PATH = new URL(BASE_URL).pathname;

const errors = [];
const fail = (file, msg) => errors.push(`${relative(site, file)}: ${msg}`);

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

/** The @type a page's JSON-LD must include, by path; null = no required block. */
function expectedType(rel) {
  if (rel === 'index.html') return 'SoftwareApplication';
  if (/^posts\/[^/]+\/index\.html$/.test(rel.split(sep).join('/'))) return 'BlogPosting';
  return null;
}

/** Resolve a site path (already stripped of query/fragment) to a file, or null. */
function resolveTarget(abs) {
  if (existsSync(abs) && statSync(abs).isDirectory()) abs = join(abs, 'index.html');
  return existsSync(abs) ? abs : null;
}

/** Check one URL found in `file`. Skips external and non-file URLs. */
function checkUrl(file, url) {
  url = url.trim();
  if (!url || url.startsWith('#') || /^(mailto|tel|data|javascript):/i.test(url)) return;
  let path;
  if (url.startsWith(BASE_URL)) {
    path = join(site, url.slice(BASE_URL.length));
  } else if (/^[a-z][a-z0-9+.-]*:|^\/\//i.test(url)) {
    return; // external
  } else if (url.startsWith(BASE_PATH)) {
    path = join(site, url.slice(BASE_PATH.length));
  } else if (url.startsWith('/')) {
    return fail(file, `root-relative link "${url}" breaks under ${BASE_PATH}; use a relative link`);
  } else {
    path = join(dirname(file), url);
  }
  path = decodeURIComponent(path.replace(/[?#].*$/, ''));
  if (!path.startsWith(site)) return fail(file, `link "${url}" escapes the site`);
  if (!resolveTarget(path)) fail(file, `broken link "${url}"`);
}

const files = walk(site);
const pages = files.filter((f) => f.endsWith('.html'));

for (const file of pages) {
  const rel = relative(site, file);
  const html = readFileSync(file, 'utf8');

  // 1. JSON-LD
  const types = [];
  for (const [, body] of html.matchAll(
    /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
  )) {
    try {
      const data = JSON.parse(body);
      for (const node of [data, ...(data['@graph'] ?? [])]) {
        const t = node['@type'];
        if (t) types.push(...[t].flat());
      }
      if (data['@context'] !== 'https://schema.org')
        fail(file, `JSON-LD @context is ${JSON.stringify(data['@context'])}`);
    } catch (e) {
      fail(file, `JSON-LD does not parse: ${e.message}`);
    }
  }
  const want = expectedType(rel);
  if (want && !types.includes(want))
    fail(file, `missing ${want} JSON-LD (found: ${types.join(', ') || 'none'})`);

  // 2. Links in attributes, ignoring anything inside HTML comments. `content` holds prose
  //    too (description, og:title), so only its base-URL values (og:url, og:image) count.
  const live = html.replace(/<!--[\s\S]*?-->/g, '');
  for (const [, attr, url] of live.matchAll(/\s(href|src|poster|content)=["']([^"']*)["']/gi)) {
    if (attr.toLowerCase() === 'content' && !url.startsWith(BASE_URL)) continue;
    checkUrl(file, url);
  }
  for (const [, set] of live.matchAll(/\ssrcset=["']([^"']*)["']/gi)) {
    for (const candidate of set.split(',')) checkUrl(file, candidate.trim().split(/\s+/)[0]);
  }
}

// Sitemap and robots point at the deployed site.
const sitemap = join(site, 'sitemap.xml');
if (existsSync(sitemap)) {
  for (const [, loc] of readFileSync(sitemap, 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)) {
    if (!loc.startsWith(BASE_URL)) fail(sitemap, `<loc> ${loc} is not on ${BASE_URL}`);
    else checkUrl(sitemap, loc);
  }
} else errors.push('sitemap.xml: missing');
const robots = join(site, 'robots.txt');
if (existsSync(robots)) {
  const m = readFileSync(robots, 'utf8').match(/^Sitemap:\s*(\S+)/im);
  if (m?.[1] !== `${BASE_URL}sitemap.xml`)
    fail(robots, `Sitemap: should be ${BASE_URL}sitemap.xml`);
} else errors.push('robots.txt: missing');

if (errors.length) {
  console.error(errors.map((e) => `  FAIL ${e}`).join('\n'));
  console.error(`check-site: ${errors.length} problem(s) in ${pages.length} page(s)`);
  process.exit(1);
}
console.log(`check-site: JSON-LD and links OK in ${pages.length} page(s)`);
