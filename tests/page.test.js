import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { checkTag, releasePage } from '../tools/page.mjs';

const source = fs.readFileSync(new URL('../examples/orb-run/index.html', import.meta.url), 'utf8');
const page = releasePage(source, { version: '1.2.3', entry: 'main.js' });

test('the release page only names bundled files', () => {
  assert.doesNotMatch(page, /node_modules|importmap|\.\.\/|https?:/);
  assert.match(page, /src="game\.js"/); assert.match(page, /href="game\.css"/);
});
test('it is marked as a release and shows its version', () => {
  assert.match(page, /<html data-release lang="en">/); assert.match(page, /<small data-version>V1\.2\.3<\/small>/);
});
test('the address of the game page is filled in, escaped', () => {
  const html = source.replace('<title>', '<meta name="game-page" content=""><title>');
  assert.match(releasePage(html, { version: '1.0.0', entry: 'main.js', pageUrl: 'https://x.itch.io/a?b="c' }), /content="https:\/\/x\.itch\.io\/a\?b=&quot;c"/);
});
test('a page the build does not understand is an error, not a broken release', () => {
  assert.throws(() => releasePage('<html></html>', { version: '1.0.0', entry: 'main.js' }), /index\.html/);
  assert.throws(() => releasePage(source, { version: '1.0.0', entry: 'other.js' }), /other/);
});
test('a tag must match the version', () => {
  assert.doesNotThrow(() => checkTag('v1.2.3', '1.2.3')); assert.throws(() => checkTag('v1.2.4', '1.2.3'), /pnpm version/);
});
