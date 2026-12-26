// SPDX-License-Identifier: MPL-2.0
// Sound effects every arcade game can start with. Add your own next to them:
//   sfx: (synth) => ({ ...arcadeSfx(synth), jump() { synth.tone('square', 200, 600, 0.15, 0.1); } })

/** @param {import('./synth.js').Synth} synth */
export function arcadeSfx({ tone, noise, note, now }) {
  let lastShot = 0;
  return {
    shot() { const t = now(); if (t - lastShot < 0.05) return; lastShot = t; tone('square', 1100, 240, 0.09, 0.09); },
    hit() { noise(0.05, 0.16, 6000, 2500, 0, undefined, 'highpass'); tone('triangle', 1400, 700, 0.05, 0.1); },
    explosion() { noise(0.45, 0.4, 2400, 140); tone('sine', 150, 40, 0.3, 0.4); },
    bigExplosion() { noise(1.1, 0.6, 3200, 80); tone('sine', 110, 26, 0.8, 0.6); tone('sawtooth', 220, 40, 0.5, 0.15); },
    pickup() { [72, 76, 79, 84].forEach((n, i) => tone('square', note(n), note(n), 0.09, 0.12, i * 0.055)); },
    shield() { tone('sawtooth', 180, 1400, 0.3, 0.18); noise(0.3, 0.15, 800, 6000, 0, undefined, 'bandpass'); },
    powerUp() {
      // a rising level-up run with a shimmer on top
      [60, 64, 67, 72, 76, 79, 84].forEach((n, i) => tone('square', note(n), note(n), 0.12, 0.12, i * 0.045));
      [84, 88, 91, 96].forEach((n, i) => tone('triangle', note(n), note(n + 12), 0.35, 0.08, 0.3 + i * 0.06));
      tone('sawtooth', 220, 1760, 0.5, 0.06, 0.05);
      noise(0.6, 0.08, 4000, 12000, 0.25, undefined, 'highpass');
    },
    life() { [72, 76, 79, 76, 79, 84, 88].forEach((n, i) => tone('square', note(n), note(n), 0.11, 0.13, i * 0.08)); },
    beep() { tone('square', 1000, 1000, 0.06, 0.12); },
  };
}
