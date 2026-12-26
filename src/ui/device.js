// SPDX-License-Identifier: MPL-2.0
/** A phone or tablet: a finger is the main pointer. */
export const isHandheld = () => globalThis.matchMedia?.('(pointer: coarse)').matches ?? false;

/** Shown inside another page, the way itch.io does it. */
export const isEmbedded = () => window.top !== window.self;

/** The release build marks the page (tools/build.mjs). */
export const isRelease = () => document.documentElement.hasAttribute('data-release');

/** Fullscreen, and landscape where the browser can lock it. An iPhone does neither; then nothing happens. */
export async function goFullscreen({ orientation = 'landscape' } = {}) {
  const root = document.documentElement;
  if (document.fullscreenElement || !root.requestFullscreen) return;
  try {
    await root.requestFullscreen({ navigationUI: 'hide' });
    if (orientation) await screen.orientation?.lock?.(orientation);
  } catch { /* refused */ }
}
