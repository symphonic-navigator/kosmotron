// SPDX-License-Identifier: MPL-2.0
// Pure: frame-time governor. Tier 0 is full quality, tier 4 the cheapest.

// Below renderScale 1 the picture is brought back to full resolution by FSR (fsr.js). The scales are FSR 1's own steps:
// ultra quality, quality, balanced, performance. Bloom is part of the look, so it is the last thing to go.
/** The default tiers. A game may add fields of its own (`particles` is one: the pipeline does not read it). */
export const QUALITY_TIERS = [
  { renderScale: 1.0, bloom: true, bloomScale: 1.0, particles: 1.0 },
  { renderScale: 0.77, bloom: true, bloomScale: 1.0, particles: 1.0 },
  { renderScale: 0.67, bloom: true, bloomScale: 0.5, particles: 1.0 },
  { renderScale: 0.59, bloom: true, bloomScale: 0.5, particles: 0.5 },
  { renderScale: 0.5, bloom: false, bloomScale: 0.5, particles: 0.5 },
];

/**
 * Factors for the five blur levels of three.js's UnrealBloomPass, so that the glow is as wide on the screen as at full
 * resolution. Its blurs have a fixed width in pixels: with half the pixels they would reach twice as far and wash out
 * the whole picture. Every level counts as the level of the same width at full resolution; the ones wider than the
 * widest original fade out, and the narrowest takes over half of what the missing narrow ones contributed (all of it looks too fat).
 * @param {number} scale size of the bloom picture relative to the full one, 0..1
 * @param {number} radius the pass's radius (not 0.5), which mixes each factor f with 1.2 - f
 */
export function bloomFactors(scale, radius) {
  const LEVELS = 5, shift = Math.log2(1 / scale);
  const weight = (level) => { const f = 1 - 0.2 * level; return f * (1 - radius) + (1.2 - f) * radius; };
  return Array.from({ length: LEVELS }, (_, i) => {
    const level = i + shift, share = Math.max(0, Math.min(1, LEVELS - level)) + (i === 0 ? shift / 2 : 0);
    return (weight(Math.min(level, LEVELS - 1)) * share - 1.2 * radius) / (1 - 2 * radius);
  });
}


/** Tiers for a phone or tablet: start in the middle, and never climb to full resolution, which only costs battery and heat. */
export const HANDHELD_QUALITY = Object.freeze({ start: 2, best: 1 });

export const QUALITY_TUNING = Object.freeze({
  slowFrameMs: 20,
  fastFrameMs: 18,             // just above a 60 Hz frame: vsync hides any headroom, so on-time counts as good
  slowFramesToStepDown: 90,
  cappedFrameShare: 0.9,       // if the cheapest tier still takes this share of the frame time, the picture is not the limit
  fastFramesToStepUp: 600,
  fastFramesToStepUpMax: 9600, // the wait doubles each time a better tier proves too heavy
});

/**
 * @param {{start?: number, best?: number, tiers?: number, tuning?: Partial<typeof QUALITY_TUNING>}} options
 *   tier to begin with, the best tier the governor may choose, and how many tiers there are
 */
export function createQuality({ start = 0, best = 0, tiers = QUALITY_TIERS.length, tuning = {} } = {}) {
  const LAST = tiers - 1, T = { ...QUALITY_TUNING, ...tuning };
  let slow = 0, fast = 0, slowMs = 0;
  let wait = T.fastFramesToStepUp;   // good frames needed before trying a better tier
  let retried = false;                    // the current tier was reached by stepping up
  let descent = null;                     // {level, ms} where the current way down began
  let capped = false;                     // the frame rate is limited by something else than the picture
  const q = {
    level: Math.max(best, start),
    sample(frameMs) {
      if (frameMs > T.slowFrameMs) { slow++; slowMs += frameMs; } else { slow = 0; slowMs = 0; }
      if (frameMs < T.fastFrameMs) fast++; else fast = 0;
      if (fast >= T.slowFramesToStepDown) { descent = null; capped = false; }
      if (slow >= T.slowFramesToStepDown) {
        const ms = slowMs / slow;
        slow = 0; slowMs = 0; fast = 0;
        if (capped) return q.level;
        if (retried) { wait = Math.min(wait * 2, T.fastFramesToStepUpMax); retried = false; }   // too heavy after all: be more patient next time
        descent ??= { level: q.level, ms };
        if (q.level < LAST) q.level++;
        else if (descent.level < LAST && ms > descent.ms * T.cappedFrameShare) {
          // The cheapest picture is no faster than the one we started from: a battery saver holds the display at 30 Hz,
          // or the script is the limit. Then the player may as well have the good picture.
          q.level = descent.level; capped = true;
        }
      }
      else if (fast >= wait) { slow = 0; fast = 0; if (q.level > best) { q.level--; retried = true; } }
      return q.level;
    },
  };
  return q;
}
