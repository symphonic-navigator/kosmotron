// SPDX-License-Identifier: MPL-2.0
// Orb Run: collect the orbs, avoid the spikes. A complete small game on Kosmotron.
import * as THREE from 'three';
import { T, arcadeSfx, build, createGame, glowMaterial, part } from 'kosmotron';

const HALF = { x: 15, z: 8 };
const $ = (id) => document.getElementById(id);

// ---------------------------------------------------------------- scene
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x05020f);
const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 200);
scene.add(new THREE.HemisphereLight(0x8a9cff, 0x301040, 2.2));
const sun = new THREE.DirectionalLight(0xffd8a0, 2); sun.position.set(-6, 12, 4); scene.add(sun);
const grid = new THREE.GridHelper(60, 30, 0x5a1a7a, 0x2a1560); grid.position.y = -0.8; scene.add(grid);

const material = glowMaterial();
const model = (parts) => { const m = new THREE.Mesh(build(parts), material); scene.add(m); return m; };
const ship = model([
  part(new THREE.ConeGeometry(0.7, 2, 4), 0x2ee6ff, 0.1, T(0, 0, 0, -Math.PI / 2)),
  part(new THREE.BoxGeometry(0.5, 0.2, 0.3), 0xff9a2e, 1, T(0, 0, 1.05)),
]);
const orb = model([part(new THREE.IcosahedronGeometry(0.6), 0xffd36e, 0.8)]);
const newSpike = () => model([part(new THREE.OctahedronGeometry(0.75), 0xff1a6e, 0.7)]);
const spikes = [];

// ---------------------------------------------------------------- rules
let score = 0, dash = 0, cooldown = 0;
const random = (half) => (Math.random() * 2 - 1) * half;
const near = (a, b, d) => Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z) < d;

function placeOrb() { do orb.position.set(random(HALF.x - 1), 0, random(HALF.z - 1)); while (near(orb, ship, 5)); }
function addSpike() {
  const mesh = newSpike(), a = Math.random() * Math.PI * 2;
  do mesh.position.set(random(HALF.x), 0, random(HALF.z)); while (near(mesh, ship, 6));
  spikes.push({ mesh, vx: Math.cos(a) * 5, vz: Math.sin(a) * 5 });
}
function reset() {
  score = 0; dash = 0; cooldown = 0;
  ship.position.set(0, 0, 0);
  for (const s of spikes.splice(0)) { scene.remove(s.mesh); s.mesh.geometry.dispose(); }
  addSpike(); placeOrb();
}

function update(h, input) {
  cooldown -= h; dash -= h;
  if (input.pressed.dash && cooldown <= 0) { dash = 0.18; cooldown = 0.8; game.audio.sfx('shield'); }
  const speed = dash > 0 ? 40 : 12;
  ship.position.x = THREE.MathUtils.clamp(ship.position.x + input.x * speed * h, -HALF.x, HALF.x);
  ship.position.z = THREE.MathUtils.clamp(ship.position.z - input.y * speed * h, -HALF.z, HALF.z);
  if (input.x || input.y) ship.rotation.y = Math.atan2(-input.x, input.y);
  for (const s of spikes) {
    const p = s.mesh.position;
    p.x += s.vx * h; p.z += s.vz * h;
    if (Math.abs(p.x) > HALF.x) { p.x = Math.sign(p.x) * HALF.x; s.vx = -s.vx; }
    if (Math.abs(p.z) > HALF.z) { p.z = Math.sign(p.z) * HALF.z; s.vz = -s.vz; }
  }
  if (near(ship, orb, 1.4)) { score += 10; game.audio.sfx('pickup'); placeOrb(); if (score % 30 === 0) addSpike(); }
  if (dash <= 0 && spikes.some((s) => near(ship, s.mesh, 1.2))) {   // a dash passes through
    game.audio.sfx('bigExplosion');
    const best = game.highScore.submit(score);
    game.toMenu();
    $('message').textContent = `${best ? 'NEW HIGH SCORE' : 'GAME OVER'}: ${score}`;
  }
}

function render(dt, input) {
  orb.rotation.y += dt * 2;
  for (const s of spikes) s.mesh.rotation.x += dt * 3;
  $('hud').textContent = `SCORE ${score}  BEST ${Math.max(score, game.highScore.best)}`;
  if (game.state === 'menu' && input.pressed.dash) play();
}

// ---------------------------------------------------------------- the machine
const am = { root: 33, chord: [57, 60, 64, 69] }, f = { root: 29, chord: [53, 57, 60, 65] };
const game = createGame({
  name: 'orb-run', canvas: $('game'), scene, camera, update, render,
  actions: {
    dash: { keys: ['Space'], pad: ['A', 'RT'] },
    pause: { keys: ['Escape', 'KeyP'], pad: ['START'] },
  },
  touchButtons: { dash: 'DASH' },
  audio: {
    sfx: arcadeSfx,
    songs: { main: { bars: [am, am, f, f], bass: [0, -1, 12, 0, -1, 0, 12, -1, 0, -1, 12, 0, 7, -1, 12, 7], arp: [0, 1, 2, 3, 2, 1, 2, 3, 0, 1, 2, 3, 3, 2, 1, 2], arpUp: 12, kick: [0, 4, 8, 12], snare: [4, 12] } },
  },
  onState(state, before) {
    if (state === 'play' && before === 'menu') reset();
    if (state === 'pause') $('message').textContent = 'PAUSED';
  },
  onResize(w, h) {   // the whole field stays in view on every screen
    const fit = Math.max(1, (HALF.x / HALF.z) * 1.15 / (w / h));
    camera.position.set(0, 19 * fit, 13 * fit); camera.lookAt(0, 0, 0);
  },
});

function play() { game.play(); }
const labels = () => { for (const o of ['graphics', 'fps']) document.querySelector(`[data-ui=${o}]`).textContent = `${o.toUpperCase()}: ${String(game.options[o]).toUpperCase()}`; };
document.addEventListener('click', (e) => {
  const action = e.target.closest('[data-ui]')?.dataset.ui;
  if (!action) return;
  document.activeElement.blur();   // a focused button would react to the space bar
  if (action === 'play') play(); else { game.cycleOption(action); labels(); }
});
labels(); reset();
window.__game = Object.assign(game, { ship, orb, spikes, score: () => score });   // handle for the tests
game.start();
