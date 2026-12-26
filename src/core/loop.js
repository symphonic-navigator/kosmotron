// SPDX-License-Identifier: MPL-2.0
// The frame loop: a simulation in small even steps, one picture per display frame.
import { splitFrame } from './timestep.js';

/**
 * @param {object} callbacks
 * @param {(dt: number) => void} [callbacks.begin] once per frame, before the simulation: poll the input here
 * @param {(h: number) => void} callbacks.update one simulation step of `h` seconds
 * @param {(dt: number) => void} callbacks.render draw; `dt` is the frame's duration in seconds
 * @param {(ms: number) => void} [callbacks.end] after the frame, with its real duration
 * @param {() => boolean} [callbacks.running] false: the picture is drawn, but the simulation stands still
 * @param {{maxStep?: number, maxFrame?: number}} [timing] longest step and longest frame in seconds; after a longer
 *   pause the game goes on from where it was instead of jumping ahead
 */
export function createLoop({ begin, update, render, end, running = () => true }, { maxStep = 1 / 120, maxFrame = 0.1 } = {}) {
  let id = 0, last = 0;
  function frame(ms) {
    const dt = Math.min(maxFrame, Math.max(0, ms / 1000));
    begin?.(dt);
    const { n, h } = splitFrame(dt, maxStep);
    for (let i = 0; i < n && running(); i++) update(h);
    render(dt);
    end?.(ms);
  }
  function tick(now) {
    id = requestAnimationFrame(tick);
    const ms = last ? now - last : 16;
    last = now;
    frame(ms);
  }
  return {
    start() { if (!id) { last = 0; id = requestAnimationFrame(tick); } },
    stop() { cancelAnimationFrame(id); id = 0; },
    /** Run one frame of `ms` milliseconds by hand (tests). */
    frame,
  };
}
