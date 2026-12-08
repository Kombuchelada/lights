#!/usr/bin/env node
// Records the README/site demo: the controller driving the client side by side.
//
// Starts its own local stack (server, controller, client) on free loopback
// ports, drives both apps in one headless Chromium page with Playwright, and
// encodes the capture with ffmpeg into an MP4, a GIF and a poster still.
// Run with --help for the options and the one-time install step.
//
// Safety rules this script keeps (see issue #28):
//   - Never production: every page and request is pinned to 127.0.0.1; the
//     browser aborts anything else.
//   - Never someone else's server: ports are picked free (or refused if the
//     ones you pass are taken), and only the processes started here are stopped.
//   - Photosensitivity: the choreography changes brightness, size, position and
//     a slow sweep. No flicker, no A/B background, nothing flashing > 3x/s.

import { spawn, spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:net';
import { constants, tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const HOST = '127.0.0.1';

const HELP = `Usage: node scripts/demo/record.mjs [options]

Records the controller driving the client side by side and writes
  <out>/demo.mp4, <out>/demo.gif and <out>/demo-poster.png

One-time install (from the repo root):
  npm ci --prefix apps/management
  npm ci --prefix apps/client
  npm ci --prefix scripts/demo
  npx --prefix scripts/demo playwright install chromium-headless-shell
Also needs the .NET 10 SDK (dotnet) and ffmpeg on PATH.

Options:
  --out <dir>              Output directory (default: docs/images)
  --server-port <n>        Port for the API server (default: a free port)
  --controller-port <n>    Port for the controller dev server (default: a free port)
  --client-port <n>        Port for the client dev server (default: a free port)
  --width <n>              Capture width in CSS px (default: 1280)
  --height <n>             Capture height in CSS px (default: 720)
  --pace <x>               Stretch (>1) or shorten (<1) every pause and slider move (default: 1)
  --sweep-hz <x>           Sweep rate in Hz, at most 1 (default: 0.4)
  --sweep-seconds <x>      How long the sweep runs before it stops (default: 6)
  --gif-width <n>          GIF width in px (default: 960)
  --gif-fps <n>            GIF frame rate (default: 12)
  --gif-max-mb <x>         Fail if the GIF is larger than this (default: 5)
  --mp4-crf <n>            H.264 quality, lower is better (default: 26)
  --poster-at <s>          Time in the MP4 to take the poster still from (default: 2/3 in)
  --keep-raw               Keep the raw capture and logs in a temp dir and print its path
  -h, --help               Show this help
`;

// ---------------------------------------------------------------- options

const { values: opt } = parseArgs({
  options: {
    out: { type: 'string', default: 'docs/images' },
    'server-port': { type: 'string' },
    'controller-port': { type: 'string' },
    'client-port': { type: 'string' },
    width: { type: 'string', default: '1280' },
    height: { type: 'string', default: '720' },
    pace: { type: 'string', default: '1' },
    'sweep-hz': { type: 'string', default: '0.4' },
    'sweep-seconds': { type: 'string', default: '6' },
    'gif-width': { type: 'string', default: '960' },
    'gif-fps': { type: 'string', default: '12' },
    'gif-max-mb': { type: 'string', default: '5' },
    'mp4-crf': { type: 'string', default: '26' },
    'poster-at': { type: 'string' },
    'keep-raw': { type: 'boolean', default: false },
    help: { type: 'boolean', short: 'h', default: false },
  },
});

if (opt.help) {
  process.stdout.write(HELP);
  process.exit(0);
}

const num = (name, { min = -Infinity, max = Infinity, int = false } = {}) => {
  const raw = opt[name];
  if (raw === undefined) return undefined;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < min || n > max || (int && !Number.isInteger(n))) {
    fail(`--${name} must be a ${int ? 'whole ' : ''}number in [${min}, ${max}] (got "${raw}")`);
  }
  return n;
};

function fail(message) {
  console.error(`record: ${message}`);
  process.exit(2);
}

const cfg = {
  out: resolve(REPO, opt.out),
  ports: {
    server: num('server-port', { min: 1024, max: 65535, int: true }),
    controller: num('controller-port', { min: 1024, max: 65535, int: true }),
    client: num('client-port', { min: 1024, max: 65535, int: true }),
  },
  width: num('width', { min: 640, max: 3840, int: true }),
  height: num('height', { min: 360, max: 2160, int: true }),
  pace: num('pace', { min: 0.25, max: 4 }),
  // WCAG 2.3.1 is about flashes; a moving dot is not one, but keep it slow anyway.
  sweepHz: num('sweep-hz', { min: 0.1, max: 1 }),
  sweepSeconds: num('sweep-seconds', { min: 1, max: 60 }),
  gifWidth: num('gif-width', { min: 320, max: 1920, int: true }),
  gifFps: num('gif-fps', { min: 5, max: 30, int: true }),
  gifMaxMb: num('gif-max-mb', { min: 0.5, max: 100 }),
  mp4Crf: num('mp4-crf', { min: 0, max: 51, int: true }),
  posterAt: num('poster-at', { min: 0 }),
  keepRaw: opt['keep-raw'],
};

// ---------------------------------------------------------------- preflight

const need = (cmd, args, hint) => {
  const r = spawnSync(cmd, args, { stdio: 'ignore' });
  if (r.error || r.status !== 0) fail(`${cmd} is not available. ${hint}`);
};
need('ffmpeg', ['-version'], 'Install ffmpeg (e.g. sudo apt install ffmpeg).');
need('dotnet', ['--version'], 'Install the .NET 10 SDK (see CLAUDE.md).');
for (const dir of ['apps/management', 'apps/client', 'scripts/demo']) {
  if (!existsSync(join(REPO, dir, 'node_modules'))) {
    fail(`${dir}/node_modules is missing. Run: npm ci --prefix ${dir}`);
  }
}
const { chromium } = await import('playwright');

// ---------------------------------------------------------------- processes

/** Everything this run started, so cleanup stops exactly these and nothing else. */
const started = [];
let tmp;

function start(name, cmd, args, { cwd, env } = {}) {
  const log = join(tmp, `${name}.log`);
  writeFileSync(log, '');
  // Own process group, so stopping it also stops whatever it spawned
  // (`dotnet run` and `ng serve` both fork workers).
  const child = spawn(cmd, args, {
    cwd,
    env: { ...process.env, ...env },
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const tail = [];
  const keep = (chunk) => {
    const text = chunk.toString();
    tail.push(text);
    if (tail.length > 200) tail.shift();
    writeFileSync(log, text, { flag: 'a' });
  };
  child.stdout.on('data', keep);
  child.stderr.on('data', keep);
  const proc = { name, child, tail, log, exited: false };
  child.on('exit', () => (proc.exited = true));
  started.push(proc);
  return proc;
}

async function stopAll() {
  for (const proc of started.reverse()) {
    if (proc.exited) continue;
    try {
      process.kill(-proc.child.pid, 'SIGTERM');
    } catch {
      /* already gone */
    }
  }
  const deadline = Date.now() + 8000;
  while (started.some((p) => !p.exited) && Date.now() < deadline) await sleep(100);
  for (const proc of started) {
    if (proc.exited) continue;
    try {
      process.kill(-proc.child.pid, 'SIGKILL');
    } catch {
      /* already gone */
    }
  }
  // A group can outlive its leader (a worker that ignored SIGTERM): sweep each group once more.
  for (const proc of started) {
    try {
      process.kill(-proc.child.pid, 'SIGKILL');
    } catch {
      /* group is empty: good */
    }
  }
}

let cleaning;
function cleanup() {
  cleaning ??= (async () => {
    await browser?.close().catch(() => {});
    await stopAll();
    if (tmp && !cfg.keepRaw) rmSync(tmp, { recursive: true, force: true });
  })();
  return cleaning;
}
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(sig, () => {
    console.error(`\nrecord: ${sig}, stopping what this run started…`);
    // The shell's convention for death by signal: 128 + its number (130, 143, 129).
    cleanup().finally(() => process.exit(128 + constants.signals[sig]));
  });
}

// ---------------------------------------------------------------- helpers

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pause = (ms) => sleep(ms * cfg.pace);

/** Resolves with a free loopback port (the OS picks it). */
const freePort = () =>
  new Promise((ok, bad) => {
    const srv = createServer();
    srv.unref();
    srv.on('error', bad);
    srv.listen(0, HOST, () => {
      const { port } = srv.address();
      srv.close(() => ok(port));
    });
  });

/** True when nothing is listening on the port (on any interface). */
const portIsFree = (port) =>
  new Promise((ok) => {
    const srv = createServer();
    srv.unref();
    srv.on('error', () => ok(false));
    srv.listen(port, () => srv.close(() => ok(true)));
  });

async function pickPorts() {
  const taken = new Set();
  const ports = {};
  for (const role of ['server', 'controller', 'client']) {
    let port = cfg.ports[role];
    if (port !== undefined) {
      if (!(await portIsFree(port)))
        fail(`--${role}-port ${port} is in use; this script never reuses a running server.`);
    } else {
      do port = await freePort();
      while (taken.has(port));
    }
    taken.add(port);
    ports[role] = port;
  }
  return ports;
}

async function waitForHttp(proc, url, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (proc.exited) break;
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(2000) });
      if (res.status < 500) return;
    } catch {
      /* not up yet */
    }
    await sleep(300);
  }
  const why = proc.exited ? 'exited early' : `not ready after ${timeoutMs / 1000}s`;
  throw new Error(`${proc.name} ${why} (${url}). Last output:\n${proc.tail.join('').slice(-3000)}`);
}

function ffmpeg(args) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], {
    stdio: 'inherit',
  });
  if (r.status !== 0) throw new Error(`ffmpeg failed: ffmpeg ${args.join(' ')}`);
}

const probeSeconds = (file) => {
  const r = spawnSync('ffprobe', [
    '-v',
    'error',
    '-show_entries',
    'format=duration',
    '-of',
    'csv=p=0',
    file,
  ]);
  return Number(r.stdout?.toString().trim());
};

// ---------------------------------------------------------------- stack

async function startStack(ports) {
  const url = (port) => `http://${HOST}:${port}`;

  const server = start(
    'server',
    'dotnet',
    ['run', '--project', 'Lumessa.Api', '--no-launch-profile'],
    {
      cwd: join(REPO, 'server'),
      env: {
        ASPNETCORE_URLS: url(ports.server),
        ASPNETCORE_ENVIRONMENT: 'Development',
        // The join URL/QR the controller shows points at this run's client.
        Client__BaseUrl: url(ports.client),
        Cors__AllowedOrigins: `${url(ports.controller)} ${url(ports.client)}`,
      },
    },
  );

  // The apps' dev proxies target :5000; point this run's copies at our server instead.
  const proxy = {
    '/api': { target: url(ports.server), secure: false, changeOrigin: true },
    '/hubs': { target: url(ports.server), secure: false, changeOrigin: true, ws: true },
  };
  const proxyFile = join(tmp, 'controller-proxy.json');
  writeFileSync(proxyFile, JSON.stringify(proxy, null, 2));
  const controller = start(
    'controller',
    process.execPath,
    [
      join(REPO, 'apps/management/node_modules/@angular/cli/bin/ng.js'),
      'serve',
      '--host',
      HOST,
      '--port',
      String(ports.controller),
      '--proxy-config',
      proxyFile,
      '--no-open',
      '--no-hmr',
    ],
    { cwd: join(REPO, 'apps/management'), env: { NG_CLI_ANALYTICS: 'false', CI: '1' } },
  );

  // Vite reads the app's own config; the CLI flags override host/port, and a
  // tiny wrapper config overrides only the proxy target.
  const viteConfig = join(tmp, 'client-vite.config.mjs');
  writeFileSync(
    viteConfig,
    [
      `import { mergeConfig } from ${JSON.stringify(join(REPO, 'apps/client/node_modules/vite/dist/node/index.js'))};`,
      `import base from ${JSON.stringify(join(REPO, 'apps/client/vite.config.ts'))};`,
      `export default mergeConfig(base, { server: { proxy: ${JSON.stringify(proxy)} } });`,
    ].join('\n'),
  );
  const client = start(
    'client',
    process.execPath,
    [
      join(REPO, 'apps/client/node_modules/vite/bin/vite.js'),
      '--config',
      viteConfig,
      '--host',
      HOST,
      '--port',
      String(ports.client),
      '--strictPort',
    ],
    { cwd: join(REPO, 'apps/client') },
  );

  await waitForHttp(server, `${url(ports.server)}/healthz`, 120_000);
  await waitForHttp(client, `${url(ports.client)}/`, 60_000);
  await waitForHttp(controller, `${url(ports.controller)}/`, 180_000);
  // Through each front end's proxy, so a wrong proxy fails here, not mid-recording.
  for (const [proc, port] of [
    [controller, ports.controller],
    [client, ports.client],
  ]) {
    const res = await fetch(`${url(port)}/hubs/control/negotiate?negotiateVersion=1`, {
      method: 'POST',
    });
    if (!res.ok) throw new Error(`${proc.name} proxy to the server failed: HTTP ${res.status}`);
  }
  return { controller: url(ports.controller), client: url(ports.client) };
}

// ---------------------------------------------------------------- stage

/** The steps the recording walks through, listed beside the client. */
const STEPS = ['Join by code', 'Color', 'Brightness', 'Size', 'Position', 'Sweep'];

/** The page that frames both apps side by side; it is what gets recorded. */
function stageHtml(urls) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Lumessa demo</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  html, body { margin: 0; height: 100%; background: #0e1116; color: #e8eaed;
    font: 15px/1.3 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; overflow: hidden; }
  .stage { display: grid; grid-template-columns: 58fr 42fr; gap: 20px; height: 100%; padding: 16px 20px 0; }
  .col { display: flex; flex-direction: column; min-height: 0; }
  .tag { font-weight: 600; letter-spacing: .02em; margin: 0 0 8px; }
  .tag span { font-weight: 400; color: #9aa0a6; }
  .frame { flex: 1 1 auto; min-height: 0; border: 1px solid #2c323b; border-radius: 10px; overflow: hidden; background: #000; }
  .frame iframe { display: block; width: 100%; height: 100%; border: 0; }
  .phone { aspect-ratio: 2 / 1; width: 100%; border: 10px solid #23272e; border-radius: 26px; overflow: hidden; background: #000; }
  .phone iframe { display: block; width: 100%; height: 100%; border: 0; }
  .caption { margin: 22px 0 0; font-size: 24px; font-weight: 600; min-height: 2.8em; }
  .caption small { display: block; font-size: 16px; font-weight: 400; color: #9aa0a6; margin-top: 6px; }
  /* Progress reads by weight, brightness and a marker, never by hue. */
  .steps { list-style: none; margin: 8px 0 0; padding: 0; display: grid; gap: 6px; font-size: 16px; }
  .steps li { padding: 4px 10px; border-left: 3px solid transparent; color: #6b7280; }
  .steps li.done { color: #9aa0a6; }
  .steps li.done::after { content: " \\2713"; }
  .steps li.now { color: #fff; font-weight: 700; border-left-color: #fff; }
</style></head>
<body><div class="stage">
  <div class="col"><p class="tag">Controller <span>· operator's browser</span></p>
    <div class="frame"><iframe id="controller" title="Controller" src="${urls.controller}/"></iframe></div></div>
  <div class="col"><p class="tag">Client <span>· phone in the headset</span></p>
    <div class="phone"><iframe id="client" title="Client" src="${urls.client}/"></iframe></div>
    <p class="caption" id="caption"></p>
    <ol class="steps" id="steps">${STEPS.map((s) => `<li>${s}</li>`).join('')}</ol></div>
</div></body></html>`;
}

// ---------------------------------------------------------------- recording

let browser;

async function record(urls) {
  const rawDir = join(tmp, 'raw');
  mkdirSync(rawDir);
  browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: cfg.width, height: cfg.height },
    recordVideo: { dir: rawDir, size: { width: cfg.width, height: cfg.height } },
    colorScheme: 'dark',
    reducedMotion: 'no-preference', // the site's own demo video respects it; the client doesn't
  });
  // Pin every request to this run's loopback stack: production is unreachable by construction.
  const allowed = new Set([new URL(urls.controller).host, new URL(urls.client).host]);
  await context.route('**/*', (route) => {
    const u = new URL(route.request().url());
    if (u.protocol === 'data:' || u.protocol === 'blob:' || allowed.has(u.host))
      return route.continue();
    console.warn(`record: blocked off-stack request ${u.href}`);
    return route.abort();
  });

  const page = await context.newPage();
  const videoStart = Date.now();
  await page.setContent(stageHtml(urls), { waitUntil: 'load' });

  const ctl = page.frameLocator('#controller');
  const cli = page.frameLocator('#client');
  await ctl.getByRole('button', { name: 'Start session' }).waitFor();
  await cli.locator('#code').waitFor();

  /** Caption the current step and mark it in the step list (index into STEPS; STEPS.length marks all done). */
  const say = (index, title, sub = '') =>
    page.evaluate(
      ([i, t, s]) => {
        const el = document.getElementById('caption');
        el.textContent = t;
        if (s) el.insertAdjacentHTML('beforeend', `<small>${s}</small>`);
        document.querySelectorAll('#steps li').forEach((li, n) => {
          li.className = n < i ? 'done' : n === i ? 'now' : '';
        });
      },
      [index, title, sub],
    );

  /** Expand one control card (by its exact title) and collapse the one before it. */
  let openCard;
  const card = async (title) => {
    const exactly = (t) => new RegExp(`^\\s*${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
    const toggle = (t) => ctl.locator('.card-toggle').filter({ hasText: exactly(t) });
    if (openCard) await toggle(openCard).click();
    await toggle(title).click();
    openCard = title;
    const section = ctl.locator('section.card').filter({ has: toggle(title) });
    // Scroll as little as shows the whole card, so the live preview above stays in view when it can.
    await section.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const fit = r.bottom + scrollY + 16 - innerHeight;
      scrollTo({ top: Math.max(0, Math.min(fit, r.top + scrollY - 16)), behavior: 'smooth' });
    });
    await pause(800);
  };

  /** Move a range input by keyboard (as a person would), a step at a time. */
  const slide = async (locator, to, msPerStep = 35) => {
    await locator.focus();
    const from = Number(await locator.inputValue());
    const step = Number((await locator.getAttribute('step')) ?? 1) || 1;
    const n = Math.round(Math.abs(to - from) / step);
    const key = to > from ? 'ArrowRight' : 'ArrowLeft';
    for (let i = 0; i < n; i++) {
      await locator.press(key);
      await sleep(msPerStep * cfg.pace);
    }
  };

  // Settle the first paint before the recording's usable part begins.
  await pause(400);
  const t0 = (Date.now() - videoStart) / 1000;

  // 1. Start a session and join it from the client by code.
  await say(0, 'Start a session', 'The controller gets a 6-character code.');
  await pause(1500);
  await ctl.getByLabel('I have read and agree to the terms of use.').check();
  await ctl.getByRole('button', { name: 'Start session' }).click();
  const code = (await ctl.locator('.code-method .code').innerText()).trim();
  await pause(1500);
  await say(0, 'Join by code', 'The client types it in and connects.');
  await cli.locator('#code').pressSequentially(code, { delay: 140 * cfg.pace });
  await pause(400);
  await cli.locator('#join').click();
  await cli.locator('#overlay.hidden').waitFor({ state: 'attached' });
  await ctl.locator('.session-badge.connected').waitFor();
  await pause(1600);
  // One card open at a time keeps the controller's live preview in view.
  await ctl.getByRole('button', { name: 'Collapse all' }).click();
  await pause(500);

  // 2. A brighter color, so the changes after it read clearly.
  await say(1, 'Color', 'Presets, RGB sliders, or a wavelength in nm.');
  await card('Color');
  await ctl.getByRole('button', { name: 'Yellow', exact: true }).click();
  await pause(1400);

  // 3. Brightness: down, then back up.
  await say(2, 'Brightness', 'Dim it down, then back up.');
  await card('Light');
  const brightness = ctl.getByLabel('Brightness percent');
  await slide(brightness, 10);
  await pause(600);
  await slide(brightness, 100);
  await pause(900);

  // 4. Size: shrink, then grow.
  await say(3, 'Size', 'Shrink the light, then grow it.');
  const size = ctl.getByLabel('Light size percent');
  await slide(size, 10);
  await pause(500);
  await slide(size, 25);
  await pause(900);

  // 5. Position: move it left and up, across, then back to center.
  await say(4, 'Position', 'Move it anywhere on the screen.');
  await card('Position');
  const x = ctl.getByRole('slider', { name: /Horizontal position/ });
  const y = ctl.getByRole('slider', { name: /Vertical position/ });
  await slide(x, 20, 30);
  await pause(300);
  await slide(y, 25, 30);
  await pause(700);
  await slide(x, 80, 25);
  await pause(700);
  await ctl.getByRole('button', { name: 'Center' }).click();
  await pause(1200);

  // 6. A slow sweep, then stop.
  await say(5, 'Sweep', `A slow ${cfg.sweepHz} Hz scan, animated on the client.`);
  await card('Sweep (KITT)');
  await slide(ctl.getByLabel('Sweep amplitude percent'), 35, 20);
  // Set the rate in one change and stop with the card's Stop button: the client
  // takes the sweep's phase from its clock, so stepping the rate would make the
  // light jump once per step.
  const rate = ctl.getByLabel('Sweep oscillation rate in hertz');
  await rate.focus();
  await rate.fill(String(cfg.sweepHz));
  await sleep(cfg.sweepSeconds * 1000);
  await ctl.getByRole('button', { name: 'Stop', exact: true }).click();
  await say(
    STEPS.length,
    'Every change, live on the client',
    'Lumessa · realtime light-stimulus control',
  );
  await pause(2500);

  const t1 = (Date.now() - videoStart) / 1000;
  const video = page.video();
  await context.close(); // finalizes the capture
  const raw = await video.path();
  await browser.close();
  browser = undefined;
  return { raw, t0, t1 };
}

// ---------------------------------------------------------------- encode

/**
 * Encodes into the run's temp dir and checks the results there, so a failed run
 * leaves the committed media in <out> untouched.
 */
function encode({ raw, t0, t1 }) {
  const staged = join(tmp, 'encoded');
  mkdirSync(staged);
  const mp4 = join(staged, 'demo.mp4');
  const gif = join(staged, 'demo.gif');
  const poster = join(staged, 'demo-poster.png');
  const trim = ['-ss', t0.toFixed(2), '-to', t1.toFixed(2), '-i', raw];

  ffmpeg([
    ...trim,
    '-an',
    '-c:v',
    'libx264',
    '-preset',
    'slow',
    '-crf',
    String(cfg.mp4Crf),
    '-pix_fmt',
    'yuv420p',
    '-r',
    '25',
    '-movflags',
    '+faststart',
    mp4,
  ]);

  const palette = join(tmp, 'palette.png');
  const scale = `fps=${cfg.gifFps},scale=${cfg.gifWidth}:-1:flags=lanczos`;
  ffmpeg(['-i', mp4, '-vf', `${scale},palettegen=max_colors=128:stats_mode=diff`, palette]);
  ffmpeg([
    '-i',
    mp4,
    '-i',
    palette,
    '-lavfi',
    `${scale}[v];[v][1:v]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle`,
    '-loop',
    '0',
    gif,
  ]);

  const duration = probeSeconds(mp4);
  if (!(duration > 0))
    throw new Error(`ffprobe could not read the encoded MP4's duration (${mp4})`);
  const at = cfg.posterAt ?? duration * (2 / 3);
  ffmpeg(['-ss', at.toFixed(2), '-i', mp4, '-frames:v', '1', poster]);

  const mb = (f) => statSync(f).size / 1024 / 1024;
  if (mb(gif) > cfg.gifMaxMb) {
    throw new Error(
      `demo.gif is ${mb(gif).toFixed(2)} MB (limit ${cfg.gifMaxMb} MB). Try --gif-width, --gif-fps or --sweep-seconds lower.`,
    );
  }
  const sizes = { mp4: mb(mp4), gif: mb(gif), poster: mb(poster) };
  return { files: publish([mp4, gif, poster]), duration, sizes };
}

/** Moves checked files into <out>: each lands whole (copy beside it, then rename) or not at all. */
function publish(files) {
  mkdirSync(cfg.out, { recursive: true });
  return files.map((file) => {
    const dest = join(cfg.out, basename(file));
    const part = `${dest}.part`;
    copyFileSync(file, part);
    renameSync(part, dest);
    return dest;
  });
}

// ---------------------------------------------------------------- main

let exitCode = 0;
try {
  const ports = await pickPorts();
  tmp = mkdtempSync(join(tmpdir(), 'lumessa-demo-'));
  console.log(
    `record: starting the local stack (server :${ports.server}, controller :${ports.controller}, client :${ports.client})…`,
  );
  const urls = await startStack(ports);
  console.log('record: recording…');
  const capture = await record(urls);
  console.log('record: encoding…');
  const out = encode(capture);
  const rel = (f) => f.replace(`${REPO}/`, '');
  console.log(`record: ${out.duration.toFixed(1)} s`);
  const [mp4, gif, poster] = out.files;
  console.log(`  ${rel(mp4)}  ${out.sizes.mp4.toFixed(2)} MB`);
  console.log(`  ${rel(gif)}  ${out.sizes.gif.toFixed(2)} MB`);
  console.log(`  ${rel(poster)}  ${out.sizes.poster.toFixed(2)} MB`);
  if (cfg.keepRaw) console.log(`record: raw capture and logs kept in ${tmp}`);
} catch (err) {
  console.error(`record: ${err?.stack ?? err}`);
  if (tmp) {
    cfg.keepRaw = true; // keep the logs for whoever debugs this
    console.error(`record: logs kept in ${tmp}`);
  }
  exitCode = 1;
} finally {
  await cleanup();
}
process.exit(exitCode);
