import test from 'node:test';
import assert from 'node:assert/strict';
import { createInput } from '../src/input/input.js';

const make = (target) => createInput({ target, actions: { fire: { keys: ['Space'] }, mute: { keys: ['KeyM'] } }, utility: ['KeyM', 'KeyC', '+', '-'] });
const press = (target, type, props) => target.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), props));

test('utility keys do not count as "any key", but do count as a gesture', () => {
  const t = new EventTarget(); const input = make(t);
  for (const [code, key] of [['KeyM', 'm'], ['KeyC', 'c'], ['F11', 'F11'], ['Minus', '-'], ['BracketRight', '+']]) press(t, 'keydown', { code, key });
  assert.equal(input.anyCount(), 0);
  assert.equal(input.gestureCount(), 5);
});
test('an ordinary key counts as "any key"', () => {
  const t = new EventTarget(); const input = make(t);
  press(t, 'keydown', { code: 'KeyX', key: 'x' });
  assert.equal(input.anyCount(), 1);
});
test('only a mouse click counts as a click: touch cannot steer the ship', () => {
  const t = new EventTarget(); const input = make(t);
  press(t, 'pointerdown', { pointerType: 'touch' });
  assert.equal(input.clickCount(), 0);
  press(t, 'pointerdown', { pointerType: 'mouse' });
  assert.equal(input.clickCount(), 1);
});
test('a tap shorter than a frame still counts, and "pressed" lasts one poll', () => {
  const t = new EventTarget(); const input = make(t);
  press(t, 'keydown', { code: 'Space', key: ' ' }); press(t, 'keyup', { code: 'Space', key: ' ' });
  let s = input.poll(); assert.equal(s.fire, true); assert.equal(s.pressed.fire, true);
  s = input.poll(); assert.equal(s.fire, false); assert.equal(s.pressed.fire, false);
  press(t, 'keydown', { code: 'Space', key: ' ' });
  assert.equal(input.poll().pressed.fire, true);
  s = input.poll(); assert.equal(s.fire, true); assert.equal(s.pressed.fire, false);
});
test('two quick taps are two presses, even when each falls into a frame of its own', () => {
  const t = new EventTarget(); const input = make(t);
  const tap = () => { press(t, 'keydown', { code: 'Space', key: ' ' }); press(t, 'keyup', { code: 'Space', key: ' ' }); };
  tap(); assert.equal(input.poll().pressed.fire, true);
  tap(); assert.equal(input.poll().pressed.fire, true);
  assert.equal(input.poll().pressed.fire, false);
});
test('losing the focus lets go of every key', () => {
  const t = new EventTarget(); const input = make(t);
  press(t, 'keydown', { code: 'Space', key: ' ' }); t.dispatchEvent(new Event('blur'));
  assert.equal(input.poll().fire, false);
});
test('the browser does not act on keys of the game, but keeps its shortcuts', () => {
  const t = new EventTarget(); make(t);
  const sent = (props) => { const e = Object.assign(new Event('keydown', { cancelable: true }), props); t.dispatchEvent(e); return e.defaultPrevented; };
  assert.equal(sent({ code: 'ArrowUp', key: 'ArrowUp' }), true);
  assert.equal(sent({ code: 'KeyW', key: 'w', ctrlKey: true }), false);
  assert.equal(sent({ code: 'KeyZ', key: 'z' }), false);
});
