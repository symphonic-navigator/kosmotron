// SPDX-License-Identifier: MPL-2.0
// Pure: where the touch controls sit, and what a thumb on them means. All lengths are CSS pixels.

export const TOUCH_TUNING = Object.freeze({
  radius: 0.115,             // button radius as a share of the shorter screen side ...
  minRadius: 36, maxRadius: 62,   // ... within these limits (CSS pixels)
  margin: 16,                // distance from the screen edge or the notch
  deadZone: 0.1,
  slop: 1.5,                 // a button still reacts this far out, in button radii
  sizes: Object.freeze({ S: 0.85, M: 1, L: 1.2 }),
  travel: Object.freeze({ LOW: 1.3, MEDIUM: 1, HIGH: 0.72 }),   // thumb travel to full deflection, by sensitivity
});
const T = TOUCH_TUNING;
/** So many buttons fit under one thumb. */
export const MAX_TOUCH_BUTTONS = 4;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/**
 * The stick rests in one lower corner, the buttons sit under the other thumb, the first one in the best place.
 * @param {number} w @param {number} h window size
 * @param {{buttons?: string[], size?: 'S'|'M'|'L', swap?: boolean, insets?: {left:number,right:number,bottom:number}}} options
 * @returns {{stick: {x,y,r}, buttons: Record<string, {x,y,r}>, stickLeft: boolean}}
 */
export function touchLayout(w, h, { buttons: names = [], size = 'M', swap = false, insets = {} } = {}) {
  if (names.length > MAX_TOUCH_BUTTONS) throw new Error(`No thumb reaches more than ${MAX_TOUCH_BUTTONS} buttons`);
  const { left = 0, right = 0, bottom = 0 } = insets;
  const r = clamp(Math.min(w, h) * T.radius, T.minRadius, T.maxRadius) * (T.sizes[size] ?? 1);
  // distances from the thumb's own corner; the best place is the corner, then beside it, above it, and across
  const near = T.margin + r * 1.15, floor = h - bottom - T.margin;
  const places = [
    { d: near, y: floor - r * 1.15, r: r * 1.15 },
    { d: near + r * 2.4, y: floor - r, r },
    { d: near, y: floor - r * 3.6, r },
    { d: near + r * 2.4, y: floor - r * 3.3, r },
  ];
  const stickLeft = !swap;
  const buttonX = (d) => (stickLeft ? w - right - d : left + d);
  const buttons = {};
  names.forEach((name, i) => {
    buttons[name] = { x: buttonX(places[i].d), y: places[i].y, r: places[i].r };
  });
  const R = r * 1.45, d = T.margin + R;
  return { stick: { x: stickLeft ? left + d : w - right - d, y: floor - R, r: R }, buttons, stickLeft };
}

/** Which button a finger is on: the closest one within reach, or null. */
export function buttonAt(layout, x, y) {
  let best = null, bestD = T.slop;
  for (const [name, b] of Object.entries(layout.buttons)) {
    const d = Math.hypot(x - b.x, y - b.y) / b.r;
    if (d <= bestD) { best = name; bestD = d; }
  }
  return best;
}

/** Is this the stick thumb's half of the screen? */
export const onStickSide = (layout, w, x) => (x < w / 2) === layout.stickLeft;

/**
 * A thumb at (x, y) on a stick whose base is at `base`. Past the rim the base follows, so turning round works at once.
 * @returns {{x:number, y:number, base:{x:number,y:number}}} x, y in -1..1 with y positive up, and the new base
 */
export function stickVector(base, x, y, travel) {
  let dx = x - base.x, dy = y - base.y;
  const len = Math.hypot(dx, dy);
  let moved = base;
  if (len > travel) {
    const k = travel / len;
    dx *= k; dy *= k;
    moved = { x: x - dx, y: y - dy };
  }
  const n = Math.min(1, len / travel), dead = T.deadZone;
  if (n <= dead) return { x: 0, y: 0, base: moved };
  const out = (n - dead) / (1 - dead) / (n * travel);
  return { x: dx * out, y: dy === 0 ? 0 : -dy * out, base: moved };
}
