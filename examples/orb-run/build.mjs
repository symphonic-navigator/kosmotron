// SPDX-License-Identifier: MPL-2.0
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildRelease } from 'kosmotron/build';

const root = path.dirname(fileURLToPath(import.meta.url));
await buildRelease({ root, modules: path.resolve(root, '../..'), name: 'orb-run', version: '0.1.0', entry: 'main.js', licence: '../../LICENSE' });
