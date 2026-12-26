// SPDX-License-Identifier: MPL-2.0
// Everything is synthesised with Web Audio: no sound files, nothing to load. All methods are no-ops until unlock() succeeds.
import { MAX_VOLUME } from '../core/store.js';

/** Frequency of a MIDI note number (69 = A4 = 440 Hz). */
export const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12);

/**
 * A song is a pattern of 16 steps per bar. Lists of numbers are the steps an instrument plays on.
 * @typedef {object} Song
 * @property {{root: number, chord: number[]}[]} bars bass root and chord tones as MIDI notes, one entry per bar
 * @property {number[]} bass 16 semitone offsets from the root, -1 = rest
 * @property {number[] | null} [arp] 16 indices into the chord
 * @property {number} [arpUp] semitones the arpeggio is raised by
 * @property {OscillatorType} [arpWave]
 * @property {number[][]} [lead] per bar 16 MIDI notes, -1 = rest
 * @property {number} [tempo] factor on the music's tempo
 * @property {number[]} [kick] @property {number[]} [snare] @property {number[]} [hats] every other step if missing
 * @property {number[]} [stabs] brass chords @property {number[]} [timpani] @property {number[]} [roll] snare rolls
 * @property {boolean} [crash] on every bar @property {boolean} [drone] a sustained root @property {boolean} [riser]
 * @property {boolean} [soft] a gentler mix
 */

/**
 * @typedef {object} Synth what a sound effect is made of; `when` is seconds from now
 * @property {(type: OscillatorType, from: number, to: number, seconds: number, volume: number, when?: number) => void} tone
 *   a tone gliding between two frequencies
 * @property {(seconds: number, volume: number, from: number, to: number, when?: number, bus?: AudioNode, filter?: BiquadFilterType) => void} noise
 *   filtered noise; the filter glides between two frequencies. `bus` undefined: the effects
 * @property {(midi: number) => number} note @property {() => number} now the audio clock
 */

/**
 * @param {object} options
 * @param {(synth: Synth) => Record<string, () => void>} [options.sfx] the game's sound effects by name
 * @param {Record<string, Song>} [options.songs] the first one plays until setSong is called
 * @param {number} [options.bpm]
 */
export function createAudio({ sfx = () => ({}), songs = {}, bpm = 112 } = {}) {
  let ctx = null, master = null, sfxBus = null, musicBus = null, noiseBuffer = null;
  let volume = MAX_VOLUME;
  // squared, because loudness is not heard linearly
  const masterGain = () => (muted ? 0 : 0.8 * (volume / MAX_VOLUME) ** 2);
  let muted = false;
  let timer = null, nextStep = 0, step = 0, tempo = bpm, playing = false;
  let song = Object.values(songs)[0] ?? null, wantSong = song;

  function build() {
    master = ctx.createGain(); master.gain.value = masterGain();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 6;
    master.connect(comp); comp.connect(ctx.destination);
    sfxBus = ctx.createGain(); sfxBus.gain.value = 0.9; sfxBus.connect(master);
    musicBus = ctx.createGain(); musicBus.gain.value = 0.42; musicBus.connect(master);
    noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuffer.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const ready = () => !!ctx && ctx.state === 'running';

  function tone(type, f0, f1, dur, vol, when = 0, bus = sfxBus) {
    const t = ctx.currentTime + when;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(Math.max(20, f0), t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(bus);
    o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur, vol, f0, f1, when = 0, bus = sfxBus, type = 'lowpass') {
    const t = ctx.currentTime + when;
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuffer; s.loop = true;
    f.type = type; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(bus);
    s.start(t, Math.random()); s.stop(t + dur + 0.02);
  }

  const synth = { tone, noise, note: NOTE, now: () => ctx.currentTime };
  const SFX = sfx(synth);

  function schedule() {
    if (!ready() || !playing || !song) return;
    if (nextStep < ctx.currentTime) nextStep = ctx.currentTime + 0.05;
    while (nextStep < ctx.currentTime + 0.14) {
      const s = step % 16;
      if (wantSong !== song && s % 4 === 0) song = wantSong;   // songs change on the beat, never mid-note
      const M = song;
      const stepDur = 60 / (tempo * (M.tempo ?? 1)) / 4;
      const when = nextStep - ctx.currentTime;
      const bar = M.bars[Math.floor(step / 16) % M.bars.length];
      const b = M.bass?.[s] ?? -1;
      if (b >= 0) {
        const t = ctx.currentTime + when;
        const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
        o.type = 'sawtooth'; o.frequency.value = NOTE(bar.root + b);
        f.type = 'lowpass'; f.Q.value = M.drone ? 11 : 7; f.frequency.setValueAtTime(M.drone ? 1100 : 1500, t); f.frequency.exponentialRampToValueAtTime(M.drone ? 140 : 180, t + stepDur * 0.95);
        g.gain.setValueAtTime(M.drone ? 0.42 : 0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + stepDur * 0.98);
        o.connect(f); f.connect(g); g.connect(musicBus); o.start(t); o.stop(t + stepDur);
      }
      const barIdx = Math.floor(step / 16) % M.bars.length;
      if (M.arp) {
        const wave = M.arpWave ?? 'square';
        const n = bar.chord[M.arp[s] % bar.chord.length] + (M.arpUp ?? 0);
        tone(wave, NOTE(n), NOTE(n), stepDur * (M.soft ? 1.3 : 0.8), wave === 'square' ? 0.045 : (M.soft ? 0.05 : 0.035), when, musicBus);
      }
      if (M.lead && M.lead[barIdx][s] >= 0) {
        const n = M.lead[barIdx][s];
        tone('square', NOTE(n), NOTE(n), stepDur * 2.6, 0.06, when, musicBus);
        tone('sawtooth', NOTE(n - 12), NOTE(n - 12), stepDur * 2.6, 0.025, when, musicBus);
      }
      if (M.stabs && M.stabs.includes(s)) for (const c of bar.chord) tone('sawtooth', NOTE(c - 12), NOTE(c - 12), stepDur * 1.4, 0.035, when, musicBus);   // brass
      if (M.timpani && M.timpani.includes(s)) tone('sine', NOTE(bar.root + 12) * 1.5, NOTE(bar.root + 12), 0.45, 0.6, when, musicBus);
      if (M.roll && M.roll.includes(s)) for (const k of [0, 0.5]) noise(0.06, 0.16, 6000, 2000, when + k * stepDur, musicBus, 'bandpass');
      if (M.drone && s === 0) {
        // a low sustained root under the whole bar: the floor drops out from under the player
        tone('triangle', NOTE(bar.root + 12), NOTE(bar.root + 12), stepDur * 15.5, M.soft ? 0.09 : 0.11, when, musicBus);
        tone(M.soft ? 'sine' : 'sawtooth', NOTE(bar.chord[1] - 12), NOTE(bar.chord[1] - 12), stepDur * 15.5, M.soft ? 0.06 : 0.03, when, musicBus);
      }
      if (M.kick?.includes(s)) tone('sine', 150, 42, 0.16, 0.7, when, musicBus);                // kick
      if (M.snare?.includes(s)) noise(0.14, M.crash ? 0.34 : 0.28, 5000, 1200, when, musicBus, 'bandpass');  // snare
      if (M.hats ? M.hats.includes(s) : s % 2 === 0) noise(0.03, 0.08, 9000, 7000, when, musicBus, 'highpass');   // hat
      if (M.crash && s === 0) noise(0.9, 0.16, 12000, 4000, when, musicBus, 'highpass');       // crash
      if (M.riser && s === 0) noise(stepDur * 16, 0.07, 400, 9000, when, musicBus, 'bandpass');  // a whoosh that climbs the whole bar
      nextStep += stepDur;
      step++;
    }
  }

  const audio = {
    get muted() { return muted; },
    get volume() { return volume; },
    state: () => (ctx ? ctx.state : 'none'),

    /** Must be called from inside a user gesture. Resolves false if audio is refused; never throws. */
    async unlock() {
      try {
        if (!ctx) {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return false;
          ctx = new AC();
          build();
        }
        if (ctx.state !== 'running') await ctx.resume();
        return ctx.state === 'running';
      } catch {
        return false;
      }
    },
    /** Silence while the page is out of sight; false brings the sound back, at the latest with the next touch. */
    sleep(on) { if (ctx) (on ? ctx.suspend() : ctx.resume()).catch(() => {}); },

    sfx(name) {
      if (!ready() || muted) return;
      const f = SFX[name];
      if (f) { try { f(); } catch { /* a failed sound must never stop the game */ } }
    },

    music: {
      start() { playing = true; step = 0; nextStep = 0; if (!timer) timer = setInterval(schedule, 30); },
      /** Continue (or begin) without restarting the pattern. */
      resume() { if (!playing) { playing = true; nextStep = 0; } if (!timer) timer = setInterval(schedule, 30); },
      stop() { playing = false; },
      /** Beats per minute; every song has its own factor on top. */
      setTempo(value) { tempo = value; },
      /** Switch on the next beat, or at once while no music plays. */
      setSong(name) {
        if (!songs[name]) return;
        wantSong = songs[name];
        if (!playing) song = wantSong;
      },
      get song() { return Object.keys(songs).find((k) => songs[k] === wantSong) ?? null; },
      /** Quieter, e.g. on the title screen. */
      setVolume(v) { if (musicBus) musicBus.gain.value = v; },
    },

    setMuted(on) {
      muted = !!on;
      if (master) master.gain.value = masterGain();
    },
    /** Overall volume, 0 to MAX_VOLUME. */
    setMasterVolume(v) {
      volume = v;
      if (master) master.gain.value = masterGain();
    },
  };
  return audio;
}
