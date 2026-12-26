# Kosmotron

The shared base of Tidesson Communications' [three.js](https://threejs.org) games. It holds what every game needs and no
player should have to think about: a sharp picture on slow machines, controls on every device, sound, saved options, and
a release that runs in any browser. The game itself, with its rules, world and songs, stays in the game.

It grew out of [Future Defender](https://github.com/symphonic-navigator/future-defender) and
[Seraphfall](https://github.com/symphonic-navigator/seraphfall). The name comes from the fictional home computer their
world runs on, the Kosmotron 16.

| Part | What it does |
|------|--------------|
| `createGame` | everything below wired together: states, pause, options, one call |
| `createPipeline` | scene, bloom and display encoding at a lower resolution, brought to full size by FSR 1 |
| `createQuality` | watches the frame time and picks the quality tier |
| `createInput` | keyboard, gamepad and touch as one state, by the names of your actions |
| `createTouch` | a stick that appears under the thumb, and up to four buttons |
| `createAudio`, `arcadeSfx` | synth sound effects and a 16-step music sequencer, no sound files |
| `createStore`, `createOptions`, `createVolume`, `createHighScore` | saved values that survive blocked or broken storage |
| `createLoop` | small even simulation steps at every refresh rate |
| `part`, `build`, `glowMaterial`, `setInstance` | low-poly models with glowing parts in one draw call |
| `kosmotron/build` | release build: one ZIP for itch.io, with all licences |
| `kosmotron/smoke` | browser tests as a PC, a phone, or embedded the way itch.io does it |

Plain ES modules with JSDoc types and no build step. three.js 0.170 or newer.

## Start a game

```bash
pnpm add three github:symphonic-navigator/kosmotron
pnpm add -D esbuild fflate playwright     # for the release build and the browser tests
pnpm exec kosmotron-serve                 # http://127.0.0.1:8016/   --lan: open it on a phone in the same network
```

`index.html`:

```html
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<!-- build:dev (the release build replaces this block with bundled files) -->
<link rel="stylesheet" href="./node_modules/kosmotron/src/kosmotron.css">
<script type="importmap">
{ "imports": {
  "three": "./node_modules/three/build/three.module.js",
  "three/addons/": "./node_modules/three/examples/jsm/",
  "kosmotron": "./node_modules/kosmotron/src/index.js"
} }
</script>
<!-- /build:dev -->
</head>
<body>
<canvas id="game" class="game"></canvas>
<script type="module" src="src/main.js"></script>
</body>
</html>
```

`src/main.js`:

```js
import * as THREE from 'three';
import { arcadeSfx, createGame } from 'kosmotron';

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 500);
camera.position.z = 10;
const ship = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.5, 4), new THREE.MeshNormalMaterial());
scene.add(ship);

const game = createGame({
  name: 'my-game',                       // prefix of everything stored: unique per game
  canvas: document.getElementById('game'), scene, camera,
  actions: {
    fire: { keys: ['Space'], pad: ['A', 'RT'] },
    pause: { keys: ['Escape'], pad: ['START'] },
  },
  touchButtons: { fire: 'FIRE' },
  audio: { sfx: arcadeSfx },
  update(h, input) {                     // h seconds, at most 1/120
    ship.position.x += input.x * 8 * h;
    ship.position.y += input.y * 8 * h;
    if (input.pressed.fire) game.audio.sfx('shot');
  },
}).start();
document.addEventListener('click', () => { if (game.state !== 'play') game.play(); });
```

[`examples/orb-run`](examples/orb-run) is a complete small game with a menu, music, a high score and an options button.
`pnpm start` in this repository serves it at `/examples/orb-run/`.

## What `createGame` takes care of

- **States** `menu`, `play` and `pause`; `update` only runs while playing. Switch with `game.play()`, `game.pause()` and
  `game.toMenu()`, react in `onState`.
- **Pause by itself** when the page loses the focus or is hidden, a gamepad is unplugged, fullscreen ends on a phone, or
  the phone is turned the wrong way.
- **Prompts**: `body.touch` is set while a finger was used last, `body.playing` during play. Elements with the class
  `keys-only` or `touch-only` show accordingly.
- **Sound** starts with the first key or tap, as browsers demand. M mutes, + and - change the volume.
- **Options** in `game.options`: `size`, `sensitivity`, `swap`, `graphics`, `fullscreen`, `fps`, plus your own.
  `game.cycleOption('graphics')` switches to the next value, saves and applies it. The menu itself is yours.

A game with a state machine of its own, such as Future Defender, uses the parts directly.

## Graphics

The canvas always has the full resolution, up to 2 device pixels per CSS pixel (phones: at most 2.5 million pixels).
Only the scene and its bloom are drawn smaller when frames take too long:

| Tier | Render scale | Bloom | `GRAPHICS` |
|------|--------------|-------|------------|
| 0 | 100 % | full | desktops start here, `HIGH` |
| 1 | 77 % | full | best tier phones climb to |
| 2 | 67 % | half size | phones start here, `MEDIUM` |
| 3 | 59 % | half size | |
| 4 | 50 % | off | `LOW` |

- Other tiers: `graphics: { tiers: [...] }`. A tier may carry fields of your own, readable at `game.pipeline.settings`.
- `graphics: { bloom: false }` or `{ bloom: { strength, radius, threshold } }`.
- At 100 % there is no antialiasing unless you set `graphics: { nativeSamples: 4 }`.
- `?up=smooth` in the address replaces FSR by plain bilinear scaling, to compare.

## Songs

A song is a pattern of 16 steps per bar, written as MIDI notes; see the `Song` type in
[`src/audio/synth.js`](src/audio/synth.js). Songs change on the beat with `game.audio.music.setSong(name)`.

```js
songs: {
  main: {
    bars: [{ root: 33, chord: [57, 60, 64, 69] }, { root: 29, chord: [53, 57, 60, 65] }],
    bass: [0, -1, 12, 0, -1, 0, 12, -1, 0, -1, 12, 0, 7, -1, 12, 7],
    arp: [0, 1, 2, 3, 2, 1, 2, 3, 0, 1, 2, 3, 3, 2, 1, 2], kick: [0, 4, 8, 12], snare: [4, 12],
  },
}
```

## Release for itch.io

```js
// build.mjs
import fs from 'node:fs';
import { buildRelease } from 'kosmotron/build';
const { version, homepage } = JSON.parse(fs.readFileSync('package.json', 'utf8'));
await buildRelease({ root: import.meta.dirname, name: 'my-game', version, pageUrl: homepage });
```

`dist/my-game-<version>.zip` contains three.js, the game, the fonts and all licences, and asks no other server for anything.
The game needs a `LICENSE` file. `fonts`, `assets`, further `licences` and a check of the git `tag` are options.

## Development

```bash
pnpm install
pnpm exec playwright install chromium-headless-shell   # once
pnpm test          # unit tests of the pure modules
pnpm smoke         # the example game in headless Chromium, as a PC, with a gamepad, as a phone, embedded; -- --shots
pnpm smoke:dist    # the same against its release build
```

## Known limits

- iPhones have no fullscreen for web pages, and their mute switch also silences the game. Safari is untested so far.
- Two-stick controls are not covered: the right stick is not read.

## Licence

[Mozilla Public License 2.0](LICENSE). Changes to Kosmotron's own files stay open; a game that uses it may have any
licence. `src/graphics/fsr.js` is ported from AMD FidelityFX Super Resolution 1.0 ([MIT](licenses/FSR1-LICENSE.txt)).
