// Guards two promises Wisp makes about loading speed:
//   1. The app shell (the entry script plus everything index.html preloads)
//      stays under a gzipped size budget.
//   2. The big, rarely used playback engines (dash.js, mpegts.js) are lazy
//      chunks that the service worker does NOT precache, so nobody downloads
//      them until a link needs them.
// Run after `npm run build`: node scripts/check-size.mjs [distDir]

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const dist = process.argv[2] || 'dist';
const budgetKb = Number(process.env.SHELL_BUDGET_KB || 40);
const LAZY_ENGINES = /\/(dash|mpegts)[^/]*\.js$/;

const problems = [];

// 1. Shell size.
const html = readFileSync(join(dist, 'index.html'), 'utf8');
const scripts = [...new Set([...html.matchAll(/(?:src|href)="(\/assets\/[^"]+\.js)"/g)].map((m) => m[1]))];
let shellBytes = 0;
for (const script of scripts) shellBytes += gzipSync(readFileSync(join(dist, script))).length;
const shellKb = shellBytes / 1024;
console.log(`App shell: ${shellKb.toFixed(1)} kB gzipped across ${scripts.length} scripts (budget ${budgetKb} kB)`);
if (shellKb > budgetKb) problems.push(`The app shell is ${shellKb.toFixed(1)} kB gzipped, over the ${budgetKb} kB budget.`);

// 2. Lazy engines must not be precached.
const sw = readFileSync(join(dist, 'sw.js'), 'utf8');
const precached = [...sw.matchAll(/url:"([^"]+)"/g)].map((m) => `/${m[1]}`);
const leaked = precached.filter((url) => LAZY_ENGINES.test(url));
console.log(`Precache: ${precached.length} files; ${leaked.length ? `lazy engines found: ${leaked.join(', ')}` : 'no lazy engines in it'}`);
if (leaked.length) problems.push(`These engine chunks are precached, so every visitor would download them: ${leaked.join(', ')}`);

if (problems.length) {
  console.error(`\n${problems.join('\n')}`);
  process.exit(1);
}
