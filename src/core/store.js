// SPDX-License-Identifier: MPL-2.0
// Pure: guarded storage. Nothing here ever throws: a frame without storage, or garbage in it, gives the defaults.

/** localStorage, or null where the browser blocks it. */
export const browserStorage = () => { try { return globalThis.localStorage ?? null; } catch { return null; } };

/**
 * @param {string} game prefix of every key, for example 'future-defender'. Portals such as itch.io serve many games from
 *   one origin, so it has to be unique.
 * @param {Pick<Storage, 'getItem' | 'setItem'> | null} storage
 */
export function createStore(game, storage = browserStorage()) {
  const key = (name) => `${game}.${name}`;
  return {
    /** The stored value, or null. */
    load(name) { try { return JSON.parse(storage.getItem(key(name))); } catch { return null; } },
    /** False if it could not be stored. */
    save(name, value) { try { storage.setItem(key(name), JSON.stringify(value)); return true; } catch { return false; } },
  };
}
/** @typedef {ReturnType<typeof createStore>} Store */

/** A high score: a whole number from 0 up. */
export function createHighScore(store, name = 'highscore') {
  const n = store.load(name);
  let best = Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  return {
    get best() { return best; },
    /** Returns true if this is a new high score. */
    submit(score) {
      if (!(score > best)) return false;
      best = Math.floor(score);
      store.save(name, best);
      return true;
    },
  };
}

/** Options every game with touch controls and quality tiers needs. The first value is the default. */
export const COMMON_OPTIONS = Object.freeze({
  size: ['M', 'L', 'S'],
  sensitivity: ['MEDIUM', 'HIGH', 'LOW'],
  swap: [false, true],                         // stick on the right, buttons on the left
  graphics: ['AUTO', 'HIGH', 'MEDIUM', 'LOW'],
  fullscreen: [true, false],                   // go fullscreen when a run is started by touch
  fps: [false, true],
});

/**
 * An options menu's data.
 * @param {Record<string, any[]>} schema every option with its values in the order the menu cycles through them
 */
export function createOptions(store, schema = COMMON_OPTIONS, name = 'options') {
  const stored = store.load(name);
  const values = {};
  for (const [option, all] of Object.entries(schema)) values[option] = all.includes(stored?.[option]) ? stored[option] : all[0];
  return {
    /** The current values. */
    values,
    set(option, value) {
      if (!schema[option]?.includes(value)) return false;
      values[option] = value;
      store.save(name, values);
      return true;
    },
    /** Switch to the next value, wrapping round, and return it. */
    cycle(option) {
      const all = schema[option];
      this.set(option, all[(all.indexOf(values[option]) + 1) % all.length]);
      return values[option];
    },
  };
}

export const MAX_VOLUME = 10;
/** Volume and mute, remembered. `apply` runs at once and after every change. */
export function createVolume(store, apply, name = 'audio') {
  const s = store.load(name);
  const ok = Number.isInteger(s?.volume) && s.volume >= 0 && s.volume <= MAX_VOLUME;
  const state = { volume: ok ? s.volume : MAX_VOLUME, muted: ok && s.muted === true };
  const change = (next) => { Object.assign(state, next); store.save(name, state); apply(state); };
  apply(state);
  return {
    get volume() { return state.volume; },
    get muted() { return state.muted; },
    /** Louder or quieter; also ends a mute. */
    step(by) { change({ volume: Math.max(0, Math.min(MAX_VOLUME, state.volume + by)), muted: false }); },
    toggleMute() { change({ muted: !state.muted }); },
  };
}
