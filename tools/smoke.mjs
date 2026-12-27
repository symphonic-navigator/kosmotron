// SPDX-License-Identifier: MPL-2.0
// Browser tests of the library, driven through the example game. `--dist` tests the example's release build, `--shots`
// saves screenshots.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSmoke, hand, phone } from './smokekit.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.argv.includes('--dist');
const smoke = await createSmoke({
  root: DIST ? path.join(ROOT, 'examples/orb-run/dist/web') : ROOT, path: DIST ? '' : 'examples/orb-run/',
  shots: process.argv.includes('--shots') ? ROOT : undefined,
});
const { check, open, shot } = smoke;
const ready = () => !!window.__game;
const until = (page, fn, arg) => page.waitForFunction(fn, arg, { timeout: 20000 }).then(() => true, () => false);
/** Distinct colours in a 12x12 sample of the canvas: a black picture has one. */
const colours = (page) => page.evaluate(() => {
  __game.loop.frame(0);
  const gl = __game.renderer.getContext(), px = new Uint8Array(4), seen = new Set();
  for (let i = 1; i <= 12; i++) for (let j = 1; j <= 12; j++) {
    gl.readPixels(Math.floor((gl.drawingBufferWidth * i) / 13), Math.floor((gl.drawingBufferHeight * j) / 13), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    seen.add(px.join());
  }
  return seen.size;
});

// The parts do not depend on each other and run side by side.
// ---------------------------------------------------------------- PC
async function pc() {
  const { page, errors, context } = await open({ ready });
  const g = (fn, arg) => page.evaluate(fn, arg);
  check('starts in the menu, silent', await g(() => __game.state === 'menu' && __game.audio.state() === 'none'));
  check('a PC gets the full picture', await g(() => { const i = __game.pipeline.info(); return i.tier === 0 && i.upscaler === 'native' && i.scene[0] === 1280; }));
  await page.keyboard.press('Space');
  check('a key starts the game and the sound', await until(page, () => __game.state === 'play' && __game.audio.state() === 'running'));
  check('there is a picture', await colours(page) > 5);
  await shot(page, 'pc');
  await g(() => { for (const s of __game.spikes) s.mesh.position.set(99, 0, 99); });
  await g(() => { __game.spikes.length = 0; });
  await page.keyboard.down('KeyD');
  check('a held key steers', await until(page, () => __game.ship.position.x > 1));
  await page.keyboard.up('KeyD');
  await page.keyboard.press('KeyM'); check('M mutes', await g(() => __game.audio.muted));
  await page.keyboard.press('Escape');
  check('Escape pauses', await until(page, () => __game.state === 'pause'));
  await page.keyboard.press('Escape');
  check('and goes on', await until(page, () => __game.state === 'play'));
  await g(() => window.dispatchEvent(new Event('blur')));
  check('losing the focus pauses', await g(() => __game.state === 'pause'));
  const sizes = [];
  for (let i = 0; i < 3; i++) {
    await page.click('[data-ui=graphics]');
    const info = await g(() => __game.pipeline.info()), n = await colours(page);
    sizes.push(info); check(`${await page.textContent('[data-ui=graphics]')} draws a picture`, n > 5, String(n));
  }
  check('low graphics draw half the size, brought to full size by FSR', sizes[2].scene[0] === 640 && sizes[2].canvas[0] === 1280 && sizes[2].upscaler === 'fsr' && sizes[2].samples > 0, JSON.stringify(sizes[2]));
  await page.click('[data-ui=fps]'); await page.click('[data-ui=play]');
  check('the frame-rate line shows what is rendered', await until(page, () => /FPS .*640x360 > 1280x720 FSR/.test(document.querySelector('.kosmotron-fps')?.textContent)));
  await page.reload(); await until(page, ready);
  check('options and mute survive a reload', await g(() => __game.options.graphics === 'LOW' && __game.options.fps && __game.audio.muted && __game.pipeline.tier === 4));
  check('no errors on the PC', errors.length === 0, errors.join(' | '));
  await context.close();
}

// ---------------------------------------------------------------- gamepad
async function gamepad() {
  let page, errors, context;
  const g = (fn, arg) => page.evaluate(fn, arg);
  ({ page, errors, context } = await open({ ready, init: () => {
    window.pad = { index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
    navigator.getGamepads = () => [window.pad];
  } }));
  await g(() => { pad.buttons[0] = { pressed: true, value: 1 }; });
  check('a gamepad button starts the game', await until(page, () => __game.state === 'play'));
  await g(() => { __game.spikes.length = 0; pad.axes[0] = -1; });
  check('the stick steers', await until(page, () => __game.ship.position.x < -1));
  await g(() => window.dispatchEvent(Object.assign(new Event('gamepaddisconnected'), { gamepad: pad })));
  check('a pulled gamepad pauses', await g(() => __game.state === 'pause'));
  await context.close();
}

// ---------------------------------------------------------------- phone
async function phoneHeldSideways() {
  let page, errors, context;
  const g = (fn, arg) => page.evaluate(fn, arg);
  ({ page, errors, context } = await open({ ready, device: phone() }));
  const i = await g(() => __game.pipeline.info());
  check('a phone starts at a lower tier with FSR', i.tier === 2 && i.upscaler === 'fsr' && i.scene[0] < i.canvas[0], JSON.stringify(i));
  check('and gets its own prompts', await page.isVisible('.touch-only') && !await page.isVisible('.keys-only'));
  await page.tap('[data-ui=play]');
  check('a tap starts the game and the sound', await until(page, () => __game.state === 'play' && __game.audio.state() === 'running'));
  await g(() => { __game.spikes.length = 0; });
  const fingers = await hand(page);
  await fingers.down('left', 150, 250); await fingers.move('left', 260, 250);
  check('one thumb steers', await until(page, () => __game.ship.position.x > 1));
  const dash = await g(() => __game.touch.layout().buttons.dash);
  const before = await g(() => __game.ship.position.x);
  await fingers.down('right', dash.x, dash.y);
  check('while the other presses a button', await until(page, () => __game.touch.state().dash && __game.touch.state().x === 1) && await until(page, (x) => __game.ship.position.x > x + 3, before));
  await shot(page, 'phone');
  await fingers.up('right'); await fingers.up('left');
  check('letting go lets go', await g(() => { const s = __game.touch.state(); return s.x === 0 && !s.dash; }));
  // the window can only be turned outside fullscreen, and play() would go back into it
  const full = await g(() => { __game.options.fullscreen = false; return !!document.fullscreenElement; });
  if (full) {
    await g(() => document.exitFullscreen());
    check('leaving fullscreen pauses', await until(page, () => __game.state === 'pause'));
    await g(() => __game.play());
  }
  await page.tap('.touch-pause');
  check('the pause button pauses', await until(page, () => __game.state === 'pause'));
  await g(() => __game.play()); await page.setViewportSize({ width: 390, height: 844 });
  check('turning the phone upright pauses', await until(page, () => __game.state === 'pause'));
  check('no errors on the phone', errors.length === 0, errors.join(' | '));
  await context.close();
}

// ---------------------------------------------------------------- awkward browsers
async function awkward() {
  let page, errors, context;
  ({ page, errors, context } = await open({ ready, init: () => {
    Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } });
    navigator.getGamepads = () => { throw new Error('blocked'); };
  } }));
  await page.keyboard.press('Space');
  check('runs with storage and gamepads blocked', await until(page, () => __game.state === 'play') && errors.length === 0, errors.join(' | '));
  await context.close();
  ({ page, errors, context } = await open({ address: smoke.portal }));
  const frame = page.frames()[1];
  await frame.waitForFunction(ready); await frame.click('[data-ui=play]');
  const started = await frame.waitForFunction(() => __game.state === 'play').then(() => true, () => false);
  await page.click('#outside');
  check('embedded in another origin: plays, and pauses when the focus leaves', started && await frame.waitForFunction(() => __game.state === 'pause', null, { timeout: 5000 }).then(() => true, () => false));
  await context.close();
}

const ends = await Promise.allSettled([pc(), gamepad(), phoneHeldSideways(), awkward()]);
for (const e of ends) if (e.status === 'rejected') check('the test run itself', false, String(e.reason?.stack));
check('loads nothing from other servers', smoke.external.size === 0, [...smoke.external].join(' '));
await smoke.finish();
