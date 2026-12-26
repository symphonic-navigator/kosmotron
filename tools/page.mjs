// SPDX-License-Identifier: MPL-2.0
// Pure: turns a game's development page into its release page, and checks version tags.

const attr = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/**
 * @param {string} html the development index.html
 * @param {{version: string, entry: string, pageUrl?: string}} options entry as the page writes it, e.g. 'src/main.js'
 */
export function releasePage(html, { version, entry, pageUrl = '' }) {
  const swap = (pattern, text, required = true) => {
    if (!pattern.test(html)) {
      if (required) throw new Error(`index.html has changed, the release build cannot find ${pattern}`);
      return;
    }
    html = html.replace(pattern, (...m) => (typeof text === 'function' ? text(...m) : text));
  };
  const path = entry.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  swap(/<html\b/, '<html data-release');
  swap(/<!-- build:dev[\s\S]*?\/build:dev -->/, '<link href="game.css" rel="stylesheet">');
  swap(new RegExp(`<script type="module" src="(?:\\./)?${path}"></script>`), '<script type="module" src="game.js"></script>');
  swap(/(<(\w+)[^>]*\bdata-version\b[^>]*>)[^<]*(?=<\/\2>)/, (_, open) => `${open}V${attr(version)}`, false);
  swap(/<meta name="game-page" content="">/, `<meta name="game-page" content="${attr(pageUrl)}">`, false);
  return html;
}

export function checkTag(tag, version) {
  if (tag !== `v${version}`) throw new Error(`Tag ${tag} does not match version ${version} in package.json. Create both at once with "pnpm version ${tag.replace(/^v/, '')}".`);
}
