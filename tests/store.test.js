import test from 'node:test';
import assert from 'node:assert/strict';
import { COMMON_OPTIONS, createHighScore, createOptions, createStore, createVolume } from '../src/core/store.js';

const mem = (init = {}) => { const m = { ...init }; return { data: m, getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); } }; };
const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('quota'); } };

test('keys carry the name of the game', () => {
  const s = mem(); createStore('orb-run', s).save('highscore', 5);
  assert.deepEqual(s.data, { 'orb-run.highscore': '5' });
});
test('blocked storage never throws', () => {
  for (const s of [null, undefined, broken]) {
    const store = createStore('g', s ?? null);
    assert.equal(store.load('a'), null); assert.equal(store.save('a', 1), false);
    assert.equal(createHighScore(store).best, 0); assert.equal(createOptions(store).values.size, 'M');
  }
});
test('a high score is kept; garbage counts as none', () => {
  const s = mem(), h = createHighScore(createStore('g', s));
  assert.equal(h.submit(0), false); assert.equal(h.submit(120.7), true); assert.equal(h.submit(90), false);
  assert.equal(createHighScore(createStore('g', s)).best, 120);
  for (const bad of ['abc', '-5', 'NaN', '', '{}', '1e999', 'null']) assert.equal(createHighScore(createStore('g', mem({ 'g.highscore': bad }))).best, 0, bad);
});
test('options survive a reload; unknown values and names fall back or vanish', () => {
  const s = mem(), o = createOptions(createStore('g', s));
  assert.equal(o.cycle('size'), 'L'); assert.equal(o.set('swap', true), true); assert.equal(o.set('swap', 'maybe'), false);
  assert.deepEqual(createOptions(createStore('g', s)).values, { ...o.values, size: 'L', swap: true });
  const odd = createOptions(createStore('g', mem({ 'g.options': '{"size":"XXL","evil":1,"fps":true}' }))).values;
  assert.deepEqual(odd, { ...createOptions(createStore('g', null)).values, fps: true });
});
test('cycling an option passes every value and comes back', () => {
  const o = createOptions(createStore('g', mem()));
  for (const [name, all] of Object.entries(COMMON_OPTIONS)) {
    const seen = new Set(all.map(() => o.cycle(name)));
    assert.equal(seen.size, all.length); assert.equal(o.values[name], all[0]);
  }
});
test('volume moves in steps, stops at both ends, and is remembered', () => {
  const s = mem(), seen = [], v = createVolume(createStore('g', s), (x) => seen.push({ ...x }));
  assert.deepEqual(seen, [{ volume: 10, muted: false }]);
  v.step(1); assert.equal(v.volume, 10); v.step(-3); v.toggleMute();
  const again = createVolume(createStore('g', s), () => {});
  assert.deepEqual([again.volume, again.muted], [7, true]);
  again.step(1); assert.deepEqual([again.volume, again.muted], [8, false]);
  for (const bad of ['{', 'null', '{"volume":"x"}', '{"volume":99}', '{"volume":-1}']) assert.equal(createVolume(createStore('g', mem({ 'g.audio': bad })), () => {}).volume, 10, bad);
});
