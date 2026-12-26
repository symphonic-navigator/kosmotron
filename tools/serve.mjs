#!/usr/bin/env node
// SPDX-License-Identifier: MPL-2.0
// Serves the current folder for development:  kosmotron-serve [port] [--lan]
// --lan makes it reachable from a phone in the same network.
import os from 'node:os';
import { serve } from './server.mjs';

const port = Number(process.argv.slice(2).find((a) => /^\d+$/.test(a)) ?? 8016);
const lan = process.argv.includes('--lan');
const { url } = await serve(process.cwd(), { port, host: lan ? '0.0.0.0' : '127.0.0.1' });
if (!lan) console.log(url);
else for (const a of Object.values(os.networkInterfaces()).flat()) if (a.family === 'IPv4') console.log(`http://${a.address}:${port}/`);
