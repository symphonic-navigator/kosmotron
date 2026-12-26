// SPDX-License-Identifier: MPL-2.0
// Release build for a game: bundles three.js, the game and its fonts into dist/web, and packs that as a ZIP for itch.io.
// The ZIP makes no request to other servers and contains every licence.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { zipSync } from 'fflate';
import { checkTag, releasePage } from './page.mjs';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * @param {object} options
 * @param {string} options.root the game's folder, with index.html
 * @param {string} options.name file name of the ZIP: `<name>-<version>.zip`
 * @param {string} options.version
 * @param {string} [options.entry]
 * @param {string} [options.pageUrl] address of the game's page, for `<meta name="game-page" content="">`
 * @param {string} [options.modules] folder that holds node_modules
 * @param {{family: string, package: string, weight: number}[]} [options.fonts] from @fontsource, latin only
 * @param {string[]} [options.assets] files and folders to copy as they are
 * @param {string} [options.licence] the game's own licence file
 * @param {{name: string, file: string}[]} [options.licences] of other people's work in the game, besides three.js, the fonts and Kosmotron
 * @param {string} [options.tag] refuse to build if this git tag does not match the version
 */
export async function buildRelease({
  root, name, version, entry = 'src/main.js', pageUrl = '', modules = root, fonts = [], assets = [], licence = 'LICENSE', licences = [], tag,
}) {
  if (tag) checkTag(tag, version);
  const dist = path.join(root, 'dist'), web = path.join(dist, 'web');
  const inModules = (...p) => path.join(modules, 'node_modules', ...p);
  const read = (file) => fs.readFileSync(file, 'utf8');

  fs.rmSync(dist, { recursive: true, force: true });
  fs.mkdirSync(web, { recursive: true });
  await build({
    entryPoints: [path.resolve(root, entry)], outfile: path.join(web, 'game.js'),
    bundle: true, minify: true, format: 'esm', target: 'es2022', legalComments: 'eof',
    plugins: [{   // a linked Kosmotron may have a three.js of its own; two copies in one page do not work together
      name: 'one-three',
      setup(b) {
        b.onResolve({ filter: /^three($|\/)/ }, (a) => (a.pluginData === 'ours' ? null : b.resolve(a.path, { kind: a.kind, resolveDir: modules, pluginData: 'ours' })));
      },
    }],
  });

  let css = `${read(path.join(HERE, 'src/kosmotron.css'))}\n`;
  if (fonts.length) fs.mkdirSync(path.join(web, 'fonts'));
  for (const f of fonts) {
    const file = `${f.package}-latin-${f.weight}-normal.woff2`;
    fs.copyFileSync(inModules('@fontsource', f.package, 'files', file), path.join(web, 'fonts', file));
    css += `@font-face { font-family: "${f.family}"; font-weight: ${f.weight}; font-display: swap; src: url("fonts/${file}") format("woff2"); }\n`;
  }
  fs.writeFileSync(path.join(web, 'game.css'), css);
  fs.writeFileSync(path.join(web, 'index.html'), releasePage(read(path.join(root, 'index.html')), { version, entry, pageUrl }));
  for (const a of assets) fs.cpSync(path.join(root, a), path.join(web, a), { recursive: true });

  fs.copyFileSync(path.resolve(root, licence), path.join(web, 'LICENSE.txt'));
  const fontFamilies = [...new Map(fonts.map((f) => [f.package, f.family]))];
  fs.writeFileSync(path.join(web, 'THIRD-PARTY-LICENSES.txt'), [
    { name: 'Kosmotron (source code: https://github.com/symphonic-navigator/kosmotron)', file: path.join(HERE, 'LICENSE') },
    { name: 'three.js', file: inModules('three/LICENSE') },
    { name: 'AMD FidelityFX Super Resolution 1.0 (part of Kosmotron)', file: path.join(HERE, 'licenses/FSR1-LICENSE.txt') },
    ...fontFamilies.map(([pkg, family]) => ({ name: `${family} (font)`, file: inModules('@fontsource', pkg, 'LICENSE') })),
    ...licences,
  ].map((l) => `${l.name}\n${'='.repeat(l.name.length)}\n\n${read(path.resolve(root, l.file)).trim()}\n`).join('\n\n'));

  const files = {};
  for (const e of fs.readdirSync(web, { recursive: true, withFileTypes: true }).filter((x) => x.isFile())) {
    const full = path.join(e.parentPath, e.name);
    files[path.relative(web, full).split(path.sep).join('/')] = fs.readFileSync(full);
  }
  const sorted = Object.fromEntries(Object.entries(files).sort(([a], [b]) => (a < b ? -1 : 1)));
  const zip = path.join(dist, `${name}-${version}.zip`);
  fs.writeFileSync(zip, zipSync(sorted, { level: 9, mtime: new Date(Date.UTC(1986, 0, 2)) }));   // fixed time: same source, same ZIP
  console.log(`${path.relative(process.cwd(), zip)}: ${Object.keys(files).length} files, ${Math.round(fs.statSync(zip).size / 1024)} KB`);
  return { web, zip };
}
