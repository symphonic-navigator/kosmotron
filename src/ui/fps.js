// SPDX-License-Identifier: MPL-2.0
/**
 * One line at the bottom: frames per second, the slowest frame, and what is being rendered.
 * @param {() => {scene: number[], canvas: number[], upscaler: string, tier: number}} info see createPipeline
 */
export function createFpsMeter(info) {
  const el = document.createElement('div');
  el.className = 'kosmotron-fps';
  let on = false, t = 0, n = 0, worst = 0;
  const restart = () => { t = n = worst = 0; };
  return {
    el,
    show(value) {
      if (on === value) return;
      on = value; restart(); el.textContent = '';
      if (on) document.body.append(el); else el.remove();
    },
    frame(ms) {
      if (!on) return;
      t += ms; n++; worst = Math.max(worst, ms);
      if (t < 500) return;
      const i = info();
      el.textContent = `${Math.round((n * 1000) / t)} FPS · slowest ${Math.round(worst)} ms · ${i.scene.join('x')} > ${i.canvas.join('x')} ${i.upscaler.toUpperCase()} · tier ${i.tier}`;
      restart();
    },
  };
}
