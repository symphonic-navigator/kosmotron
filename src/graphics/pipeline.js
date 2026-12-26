// SPDX-License-Identifier: MPL-2.0
// The picture: scene -> bloom -> display encoding -> FSR -> canvas.
// The canvas always keeps its full resolution. A lower quality tier draws only the scene and its bloom smaller, and FSR
// brings the result back up. The HTML on top (HUD, menus) is never scaled.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FsrPass } from './fsr.js';
import { QUALITY_TIERS, bloomFactors } from './quality.js';

/** Antialiasing samples a half-float target can have on this graphics chip, up to the wanted number. */
function sceneSamples(gl, wanted) {
  try {
    const all = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES);
    return Math.max(0, ...Array.from(all ?? []).filter((n) => n <= wanted));
  } catch { return 0; }
}

/**
 * @param {THREE.WebGLRenderer} renderer create it with `antialias: false`, the pipeline does its own
 * @param {object} options
 * @param {typeof QUALITY_TIERS} [options.tiers] what each quality tier draws
 * @param {boolean} [options.handheld] a phone or tablet, whose canvas is kept to `handheldMaxPixels`
 * @param {{strength?: number, radius?: number, threshold?: number} | false} [options.bloom] false: no bloom at any tier
 * @param {{sharp60?: number, sharp85?: number}} [options.fsr] sharpening, see FsrPass
 * @param {number} [options.nativeSamples] antialiasing at full resolution; below it FSR always gets `samples`
 */
export function createPipeline(renderer, scene, camera, {
  tiers = QUALITY_TIERS, handheld = false, bloom: glow = {}, fsr: sharpening = {},
  maxPixelRatio = 2, handheldMaxPixels = 2.5e6, samples = 4, nativeSamples = 0,
} = {}) {
  const composer = new EffectComposer(renderer);
  const sceneTarget = composer.renderTarget2, outTarget = composer.renderTarget1;
  composer.setPixelRatio(1);   // sizes are given in whole pixels: FSR addresses them one by one
  sceneTarget.resolveDepthBuffer = false;
  outTarget.texture.type = THREE.UnsignedByteType; outTarget.depthBuffer = false;

  const scenePass = new RenderPass(scene, camera);
  composer.addPass(scenePass);
  const { strength = 0.6, radius = 0.45, threshold = 0.88 } = glow || {};
  const bloom = glow === false ? null : new UnrealBloomPass(new THREE.Vector2(256, 256), strength, radius, threshold);
  if (bloom) composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const fsr = new FsrPass(sharpening);
  composer.addPass(fsr);

  const gl = renderer.getContext();
  const upscaleSamples = sceneSamples(gl, samples), fullSamples = nativeSamples ? sceneSamples(gl, nativeSamples) : 0;
  let tier = 0, width = 1, height = 1;

  /** Pixels of the canvas per CSS pixel. */
  function canvasRatio(w, h) {
    const ratio = Math.min(globalThis.devicePixelRatio || 1, maxPixelRatio);
    return handheld ? Math.min(ratio, Math.max(1, Math.sqrt(handheldMaxPixels / (w * h)))) : ratio;
  }

  /** @param {number} w @param {number} h size of the canvas in CSS pixels */
  function resize(w, h) {
    width = Math.max(1, w); height = Math.max(1, h);
    const t = tiers[tier];
    const full = canvasRatio(width, height), ratio = full * t.renderScale;
    renderer.setPixelRatio(full);
    renderer.setSize(width, height, false);
    fsr.enabled = t.renderScale < 1;
    if (fsr.enabled) fsr.setOutput(renderer.domElement.width, renderer.domElement.height); else fsr.release();
    // FSR 1 sharpens the edges it finds, so its source has to be antialiased
    const wanted = fsr.enabled ? upscaleSamples : fullSamples;
    if (sceneTarget.samples !== wanted) { sceneTarget.samples = wanted; sceneTarget.dispose(); }
    composer.setSize(Math.max(1, Math.round(width * ratio)), Math.max(1, Math.round(height * ratio)));
    if (bloom) {
      const scale = t.bloomScale ?? 1;
      bloom.enabled = t.bloom !== false;
      bloom.compositeMaterial.uniforms.bloomFactors.value = bloomFactors(t.renderScale * scale, bloom.radius);
      bloom.resolution.set(width * ratio * scale, height * ratio * scale);
      bloom.setSize(width * ratio * scale, height * ratio * scale);
    }
  }

  return {
    resize,
    render() {
      composer.readBuffer = sceneTarget; composer.writeBuffer = outTarget;   // the passes swap them; every frame starts the same
      composer.render();
    },
    /** Switch the quality tier; returns the settings of the one now in use. */
    setTier(level) {
      const next = Math.max(0, Math.min(tiers.length - 1, level));
      if (next !== tier) { tier = next; resize(width, height); }
      return tiers[tier];
    },
    get tier() { return tier; },
    get settings() { return tiers[tier]; },
    /** Height of the picture the scene is drawn into, in pixels: what a point sprite's size depends on. */
    get sceneHeight() { return sceneTarget.height; },
    /** Draw another scene or camera from now on. */
    setView(newScene, newCamera) { scenePass.scene = newScene; scenePass.camera = newCamera; },
    /** 'fsr' or 'smooth' (plain bilinear, to compare). */
    setUpscaler(kind) { fsr.kind = kind === 'smooth' ? 'smooth' : 'fsr'; },
    bloomEnabled: () => !!bloom && bloom.enabled,
    /** Sizes in pixels and how the picture gets onto the canvas, for a frame-rate display and for tests. */
    info: () => ({
      scene: [sceneTarget.width, sceneTarget.height], canvas: [renderer.domElement.width, renderer.domElement.height],
      upscaler: fsr.enabled ? fsr.kind : 'native', samples: sceneTarget.samples, tier,
    }),
    dispose() { for (const p of composer.passes) p.dispose?.(); composer.dispose(); },
  };
}
