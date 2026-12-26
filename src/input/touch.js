// SPDX-License-Identifier: MPL-2.0
// On-screen controls: a stick that appears under one thumb, buttons under the other. The geometry is in touchmath.js.
import { TOUCH_TUNING, buttonAt, onStickSide, stickVector, touchLayout } from './touchmath.js';

/** Markup the page may bring along itself, to style or place it; whatever is missing is added. */
function markup(layer, buttons) {
  const need = (selector, className) => {
    const there = layer.querySelector(selector);
    if (there) return there;
    const el = document.createElement('div');
    el.className = className;
    layer.append(el);
    return el;
  };
  layer.classList.add('touch-layer');
  layer.setAttribute('data-controls', '');   // fingers here are no taps, see input.js
  const base = need('.stick', 'stick'), knob = need('.knob', 'knob'), probe = need('.insets', 'insets');
  const els = {};
  for (const [name, label] of Object.entries(buttons)) {
    els[name] = need(`[data-pad="${name}"]`, `pad ${name}`);
    if (!els[name].dataset.pad) { els[name].dataset.pad = name; els[name].textContent = label; }
  }
  return { base, knob, probe, els };
}

/**
 * Needs kosmotron.css. The page shows the layer while the game is being played by touch.
 * @param {HTMLElement} layer covers the screen; may be an empty element
 * @param {object} config
 * @param {Record<string, string>} config.buttons action name -> label
 * @param {() => {size?: 'S'|'M'|'L', swap?: boolean, sensitivity?: 'LOW'|'MEDIUM'|'HIGH', buttons?: string[]}} [config.options]
 *   the player's current choices; `buttons` picks and orders the ones on screen (default: all of them)
 */
export function createTouch(layer, { buttons, options = () => ({}) }) {
  const { base, knob, probe, els } = markup(layer, buttons);
  const names = Object.keys(buttons);

  let layout = null, travel = 1;
  let stick = null;            // {id, base, x, y}: the finger that steers
  const fingers = new Map();   // pointerId -> button name or null, for the other hand

  const put = (el, x, y, r) => { el.style.transform = `translate(${(x - r).toFixed(1)}px, ${(y - r).toFixed(1)}px)`; el.style.width = el.style.height = `${(r * 2).toFixed(1)}px`; };
  function drawStick() {
    const b = stick ? stick.base : layout.stick, r = layout.stick.r;
    put(base, b.x, b.y, r);
    const k = r * 0.45;
    put(knob, b.x + (stick ? stick.x * r * 0.75 : 0), b.y - (stick ? stick.y * r * 0.75 : 0), k);
    layer.classList.toggle('steering', !!stick);
  }
  const held = (name) => { for (const b of fingers.values()) if (b === name) return true; return false; };
  function drawButtons() { for (const [name, el] of Object.entries(els)) el.classList.toggle('on', held(name)); }

  function relayout() {
    const o = options(), pad = getComputedStyle(probe);
    const px = (v) => parseFloat(v) || 0;
    layout = touchLayout(window.innerWidth, window.innerHeight, {
      buttons: o.buttons ?? names, size: o.size, swap: o.swap,
      insets: { left: px(pad.paddingLeft), right: px(pad.paddingRight), bottom: px(pad.paddingBottom) },
    });
    travel = layout.stick.r * (TOUCH_TUNING.travel[o.sensitivity] ?? 1);
    for (const [name, el] of Object.entries(els)) {
      const b = layout.buttons[name];
      el.style.display = b ? '' : 'none';
      if (b) { put(el, b.x, b.y, b.r); el.style.fontSize = `${(b.r * 0.3).toFixed(1)}px`; }
    }
    clear();
  }
  function clear() { stick = null; fingers.clear(); if (layout) { drawStick(); drawButtons(); } }

  function steer(x, y) { const s = stickVector(stick.base, x, y, travel); stick.x = s.x; stick.y = s.y; stick.base = s.base; drawStick(); }
  layer.addEventListener('pointerdown', (e) => {
    if (e.target.closest('[data-ui]')) return;
    e.preventDefault();
    try { layer.setPointerCapture(e.pointerId); } catch { /* the finger is already gone */ }
    if (onStickSide(layout, window.innerWidth, e.clientX)) {
      if (!stick) { stick = { id: e.pointerId, base: { x: e.clientX, y: e.clientY }, x: 0, y: 0 }; drawStick(); }
      return;
    }
    fingers.set(e.pointerId, buttonAt(layout, e.clientX, e.clientY)); drawButtons();
  });
  layer.addEventListener('pointermove', (e) => {
    if (stick && e.pointerId === stick.id) { steer(e.clientX, e.clientY); return; }
    if (!fingers.has(e.pointerId)) return;
    const now = buttonAt(layout, e.clientX, e.clientY);   // a thumb may roll from one button to the other
    if (now !== fingers.get(e.pointerId)) { fingers.set(e.pointerId, now); drawButtons(); }
  });
  const lift = (e) => {
    if (stick && e.pointerId === stick.id) { stick = null; drawStick(); }
    else if (fingers.delete(e.pointerId)) drawButtons();
  };
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) layer.addEventListener(type, lift);
  // keeps iOS from zooming, selecting or swiping back in the middle of a fight
  layer.addEventListener('touchstart', (e) => { if (!e.target.closest('[data-ui]')) e.preventDefault(); }, { passive: false });

  relayout();
  return {
    relayout, clear,
    /** What the thumbs are doing: x, y and one boolean per button. Give it to `input.setTouch`. */
    state() {
      const s = { x: stick ? stick.x : 0, y: stick ? stick.y : 0 };
      for (const name of names) s[name] = held(name);
      return s;
    },
    layout: () => layout,
  };
}
