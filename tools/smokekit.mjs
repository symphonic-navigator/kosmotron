// SPDX-License-Identifier: MPL-2.0
// For a game's browser tests: serves it, opens it in headless Chromium the way a PC, a phone or itch.io would, and
// collects the results.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { serve } from './server.mjs';

const ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=user-gesture-required'];

/** Playwright context options for a phone held sideways. */
export const phone = (width = 844, height = 390, more = {}) => ({ viewport: { width, height }, deviceScaleFactor: 3, hasTouch: true, isMobile: true, ...more });

/** Real touch events, several fingers at once: down/move/up by name. */
export async function hand(page) {
  const cdp = await page.context().newCDPSession(page);
  const down = new Map(), ids = new Map();
  const send = (type, names = [...down.keys()]) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: names.map((n) => ({ ...down.get(n), id: ids.get(n) })) });
  return {
    async down(name, x, y) { if (!ids.has(name)) ids.set(name, ids.size + 1); down.set(name, { x, y }); await send('touchStart'); },
    async move(name, x, y) { down.set(name, { x, y }); await send('touchMove'); },
    async up(name) { await send('touchEnd', [name]); down.delete(name); },   // the points of a touchEnd are the fingers that lift
  };
}

/**
 * @param {object} options
 * @param {string} options.root folder to serve @param {string} [options.path] the game's page in it
 * @param {Record<string, string>} [options.cdn] address prefix -> local folder, for pages that load libraries from a CDN
 * @param {string[]} [options.block] address prefixes that never answer, web fonts for example @param {RegExp} [options.ignore] console errors to expect
 * @param {string} [options.shots] folder for screenshots; without it `shot` does nothing
 */
export async function createSmoke({ root, path: page = '', cdn = {}, block = [], ignore, shots }) {
  let url = '';
  const server = await serve(root, {
    // a page that embeds the game from another origin, the way itch.io does
    extra: (p) => (p === '/portal' ? `<body style="margin:0"><iframe src="${url}" width="960" height="540" style="border:0"></iframe><button id="outside">outside</button></body>` : null),
  });
  url = server.url + page;
  let browser;
  try { browser = await chromium.launch({ args: ARGS }); }
  catch { browser = await chromium.launch({ channel: 'chrome', args: ARGS }); }

  const results = [], external = new Set();
  let failed = 0;
  return {
    url,
    browser,
    /** The game inside another origin. */
    portal: server.url.replace('127.0.0.1', 'localhost') + 'portal',
    /** Requests that left our own server. */
    external,
    check(name, ok, detail = '') {
      results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `  (${detail})`}`);
      if (!ok) failed++;
    },
    /** @param {object} [device] Playwright context options, see `phone` @param {() => boolean} [ready] runs in the page */
    async open({ device = { viewport: { width: 1280, height: 720 } }, init, query = '', address = url, ready } = {}) {
      const context = await browser.newContext(device);
      const p = await context.newPage();
      const errors = [];
      p.on('console', (m) => { if (m.type() === 'error' && !ignore?.test(m.text())) errors.push(m.text()); });
      p.on('pageerror', (e) => errors.push(String(e.stack || e)));
      p.on('request', (r) => { if (/^https?:/.test(r.url()) && !r.url().startsWith(server.url) && !r.url().startsWith(server.url.replace('127.0.0.1', 'localhost'))) external.add(r.url()); });
      for (const [prefix, folder] of Object.entries(cdn)) {
        await p.route(`${prefix}**`, (route) => {
          const file = path.join(folder, route.request().url().slice(prefix.length));
          if (!fs.existsSync(file)) return route.abort();
          return route.fulfill({ status: 200, contentType: file.endsWith('.css') ? 'text/css' : 'text/javascript', body: fs.readFileSync(file) });
        });
      }
      for (const prefix of block) await p.route(`${prefix}**`, (route) => route.abort());
      if (init) await p.addInitScript(init);
      await p.goto(address + query);
      if (ready) await p.waitForFunction(ready, null, { timeout: 15000 });
      return { page: p, context, errors };
    },
    async shot(p, name) { if (shots) await p.screenshot({ path: path.join(shots, `smoke-${name}.png`) }); },
    /** Print the results and leave; the exit code says whether all went well. */
    async finish() {
      console.log(results.join('\n'));
      console.log(`\n${results.length - failed}/${results.length} checks passed`);
      await browser.close();
      server.close();
      process.exit(failed ? 1 : 0);
    },
  };
}
