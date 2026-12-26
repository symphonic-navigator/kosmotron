// SPDX-License-Identifier: MPL-2.0
// Everything wired together, so that a new game starts with a picture, input on every device, sound, saved options and
// a pause that comes by itself. A game that needs more control uses the parts directly.
import * as THREE from 'three';
import { createLoop } from './core/loop.js';
import { COMMON_OPTIONS, createHighScore, createOptions, createStore, createVolume } from './core/store.js';
import { createInput } from './input/input.js';
import { createTouch } from './input/touch.js';
import { createPipeline } from './graphics/pipeline.js';
import { HANDHELD_QUALITY, QUALITY_TIERS, createQuality } from './graphics/quality.js';
import { createAudio } from './audio/synth.js';
import { createFpsMeter } from './ui/fps.js';
import { goFullscreen, isHandheld } from './ui/device.js';

/**
 * @param {object} config
 * @param {string} config.name prefix for everything stored, unique per game: 'orb-run'
 * @param {HTMLCanvasElement} config.canvas
 * @param {THREE.Scene} config.scene @param {THREE.PerspectiveCamera} config.camera its aspect follows the window
 * @param {Parameters<typeof createInput>[0]['actions']} config.actions a `pause` action is handled here
 * @param {Parameters<typeof createInput>[0]['move']} [config.move]
 * @param {Record<string, string>} [config.touchButtons] action -> label of the on-screen buttons
 * @param {(h: number, input: Record<string, any>) => void} config.update one simulation step, only while playing;
 *   `input.pressed` holds the actions that have just begun, for exactly one step
 * @param {(dt: number, input: Record<string, any>) => void} [config.render] before every picture, in every state
 * @param {(state: 'menu' | 'play' | 'pause', before: string) => void} [config.onState]
 * @param {(width: number, height: number) => void} [config.onResize] CSS pixels
 * @param {Record<string, any[]>} [config.options] more options for the menu, or other values for the common ones
 * @param {Parameters<typeof createAudio>[0]} [config.audio] sound effects and songs
 * @param {Parameters<typeof createPipeline>[3]} [config.graphics]
 * @param {'landscape' | 'portrait' | null} [config.orientation] how a phone is held; the other way round pauses
 */
export function createGame({
  name, canvas, scene, camera, actions, move, touchButtons = {}, update, render = () => {}, onState = () => {}, onResize = () => {},
  options: moreOptions = {}, audio: sounds = {}, graphics = {}, orientation = 'landscape',
}) {
  const handheld = isHandheld();
  const store = createStore(name);
  const options = createOptions(store, { ...COMMON_OPTIONS, ...moreOptions });
  const highScore = createHighScore(store);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  const tiers = graphics.tiers ?? QUALITY_TIERS;
  const pipeline = createPipeline(renderer, scene, camera, { handheld, ...graphics });
  pipeline.setUpscaler(new URLSearchParams(location.search).get('up'));   // ?up=smooth: without FSR, to compare
  const governor = createQuality({ tiers: tiers.length, ...(handheld ? HANDHELD_QUALITY : {}) });
  const FIXED_TIER = { HIGH: 0, MEDIUM: Math.floor((tiers.length - 1) / 2), LOW: tiers.length - 1 };
  const applyGraphics = () => pipeline.setTier(FIXED_TIER[options.values.graphics] ?? governor.level);
  const fps = createFpsMeter(pipeline.info);

  const audio = createAudio(sounds);
  const volume = createVolume(store, (v) => { audio.setMasterVolume(v.volume); audio.setMuted(v.muted); });

  const input = createInput({ actions, move, utility: ['KeyM', '+', '=', '-'] });
  const layer = document.createElement('div');
  canvas.after(layer);
  const pauseButton = document.createElement('button');   // a phone has no Escape key
  pauseButton.className = 'touch-pause'; pauseButton.type = 'button';
  pauseButton.setAttribute('aria-label', 'Pause'); pauseButton.setAttribute('data-ui', 'pause');
  layer.append(pauseButton);
  const touch = createTouch(layer, { buttons: touchButtons, options: () => options.values });

  let state = 'menu', touching = false, held = input.poll();
  function setState(next) {
    if (next === state) return;
    const before = state;
    state = next;
    document.body.classList.toggle('playing', state === 'play');
    touch.clear();
    if (state === 'play') audio.music.resume(); else if (state === 'pause') audio.music.stop();
    onState(state, before);
  }
  const pause = () => { if (state === 'play') setState('pause'); };
  function setTouching(on) {
    touching = on;
    document.body.classList.toggle('touch', on);
  }
  const heldWrong = () => touching && orientation !== null && (innerHeight > innerWidth) === (orientation === 'landscape');

  function resize() {
    const w = Math.max(1, innerWidth), h = Math.max(1, innerHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    pipeline.resize(w, h);
    touch.relayout();
    onResize(w, h);
    if (heldWrong()) pause();
  }

  pauseButton.addEventListener('click', (e) => {
    e.stopPropagation();   // a page that starts the game on any click must not start it again
    pauseButton.blur(); pause();
  });
  input.onGesture(() => { audio.unlock(); });
  input.onDevice((device) => { if (touching !== (device === 'touch')) setTouching(device === 'touch'); });
  input.setTouch(() => (touching && state === 'play' ? touch.state() : null));
  input.onPadLost(pause);        // never keep its last stick or trigger
  addEventListener('resize', resize);
  addEventListener('orientationchange', () => setTimeout(resize, 300));   // iOS reports the new size late
  addEventListener('blur', pause);   // a click beside an embedded game: nobody is steering any more
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause();
    if (handheld) audio.sleep(document.hidden);   // no music out of a pocket
  });
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && touching) pause(); });
  document.addEventListener('contextmenu', (e) => { if (touching) e.preventDefault(); });   // a long press is not a right click
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    if (e.code === 'KeyM') volume.toggleMute();
    else if (e.key === '+' || e.key === '=') volume.step(1);
    else if (e.key === '-') volume.step(-1);
  });

  const loop = createLoop({
    begin() {
      held = input.poll();
      if (held.pressed.pause) { if (state === 'play') setState('pause'); else if (state === 'pause') setState('play'); }
    },
    update(h) { update(h, held); held.pressed = {}; },   // a press belongs to one step, however many a frame has
    render(dt) { render(dt, held); pipeline.render(); },
    end(ms) {
      if (state === 'play' && options.values.graphics === 'AUTO') { governor.sample(ms); applyGraphics(); }
      fps.frame(ms);
    },
    running: () => state === 'play',
  });

  function applyOptions() { applyGraphics(); fps.show(options.values.fps); touch.relayout(); }

  const game = {
    get state() { return state; },
    get touching() { return touching; },
    handheld, renderer, pipeline, audio, volume, input, touch, highScore, loop, store,
    /** The options' current values. */
    get options() { return options.values; },
    /** Switch an option to its next value and use it at once; returns the value. */
    cycleOption(option) { const v = options.cycle(option); applyOptions(); return v; },
    /** Start or resume. Inside a tap this also goes fullscreen, if the player wants that. */
    play() {
      if (heldWrong()) return;
      if (touching && options.values.fullscreen) goFullscreen({ orientation });
      setState('play');
    },
    pause,
    /** The run is over, or was given up. */
    toMenu() { setState('menu'); },
    /** Draw the first frame and go on from there. */
    start() { loop.start(); return game; },
  };
  setTouching(handheld);
  resize();
  applyOptions();
  return game;
}
