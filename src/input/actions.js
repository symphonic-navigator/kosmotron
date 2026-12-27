// SPDX-License-Identifier: MPL-2.0
// Pure: a game names its actions once; this turns keyboard, gamepad and touch controls into one input state.

const DEAD = 0.18;
const TRIGGER = 0.3;

/** Gamepad buttons of the standard mapping, by Xbox name. */
export const PAD = Object.freeze({
  A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, BACK: 8, START: 9, LS: 10, RS: 11, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15,
});

export const DEFAULT_MOVE = Object.freeze({
  up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
});

const RESERVED = new Set(['x', 'y', 'pressed']);

function axis(v) {
  if (!Number.isFinite(v)) return 0;
  const a = Math.abs(v);
  if (a < DEAD) return 0;
  return Math.sign(v) * Math.min(1, (a - DEAD) / (1 - DEAD));
}
const clamp1 = (v) => Math.max(-1, Math.min(1, v));

/** Triggers count from 30 % on, so that a resting finger does nothing. */
function padHeld(buttons, i) {
  const b = buttons[i];
  if (!b) return false;
  return i === PAD.LT || i === PAD.RT ? Number.isFinite(b.value) && b.value > TRIGGER : !!b.pressed;
}

/**
 * @param {Record<string, {keys?: string[], pad?: (keyof typeof PAD)[]}>} actions
 *   for example `{ fire: { keys: ['Space'], pad: ['A', 'RT'] } }`; keys are KeyboardEvent.code values
 * @param {typeof DEFAULT_MOVE} move keys for the direction; the left stick and the d-pad always steer too
 */
export function createActionMap(actions, move = DEFAULT_MOVE) {
  const list = Object.entries(actions).map(([name, { keys = [], pad = [] }]) => {
    if (RESERVED.has(name)) throw new Error(`"${name}" cannot be the name of an action`);
    const buttons = pad.map((b) => {
      if (!(b in PAD)) throw new Error(`Action "${name}": there is no gamepad button "${b}"`);
      return PAD[b];
    });
    return { name, keys, buttons };
  });
  const directions = { ...DEFAULT_MOVE, ...move };
  const names = list.map((a) => a.name);

  return {
    names,
    /** The keys of each action. */
    keysOf: Object.fromEntries(list.map((a) => [a.name, a.keys])),
    /** Every key with a job in the game. */
    keys: new Set([...Object.values(directions).flat(), ...list.flatMap((a) => a.keys)]),
    /**
     * @param {Set<string>} keys KeyboardEvent.code values currently held
     * @param {{axes: number[], buttons: {pressed: boolean, value: number}[]} | null} pad standard-mapping gamepad
     * @param {Record<string, any> | null} touch what the on-screen controls hold: x, y and the actions by name
     * @returns {Record<string, any>} `x` and `y` in -1..1, never longer than 1 together, y positive is up; plus one
     *   boolean per action
     */
    merge(keys, pad = null, touch = null) {
      const any = (codes) => codes.some((c) => keys.has(c));
      let x = (any(directions.right) ? 1 : 0) - (any(directions.left) ? 1 : 0);
      let y = (any(directions.up) ? 1 : 0) - (any(directions.down) ? 1 : 0);
      const buttons = pad && pad.buttons && typeof pad.buttons.length === 'number' ? pad.buttons : [];
      if (pad) {
        const axes = Array.isArray(pad.axes) || ArrayBuffer.isView(pad.axes) ? pad.axes : [];
        x += axis(axes[0]) + (padHeld(buttons, PAD.RIGHT) ? 1 : 0) - (padHeld(buttons, PAD.LEFT) ? 1 : 0);
        y += -axis(axes[1]) + (padHeld(buttons, PAD.UP) ? 1 : 0) - (padHeld(buttons, PAD.DOWN) ? 1 : 0);
      }
      if (touch) { x += touch.x || 0; y += touch.y || 0; }
      x = clamp1(x); y = clamp1(y);
      const len = Math.hypot(x, y);
      if (len > 1) { x /= len; y /= len; }
      const state = { x, y };
      for (const a of list) state[a.name] = any(a.keys) || a.buttons.some((i) => padHeld(buttons, i)) || !!(touch && touch[a.name]);
      return state;
    },
  };
}
