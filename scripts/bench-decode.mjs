// Decodes saved index files as a new device does, in a fresh process so no cache of the run that wrote them helps.
//   node --experimental-transform-types scripts/bench-decode.mjs <dir>
// Prints JSON: the first pass over every file (cold) and the best of four more (warm), in ms.
import fs from 'node:fs';
import path from 'node:path';
import { decodeIndexFile } from '../src/indexFile.ts';
import { createSocialDomain } from '../src/social/social.domain.ts';

const dir = process.argv[2];
const files = fs
  .readdirSync(dir, { recursive: true })
  .map((name) => path.join(dir, name))
  .filter((file) => fs.statSync(file).isFile())
  .map((file) => new Uint8Array(fs.readFileSync(file)));
const domain = createSocialDomain();
const revive = domain.reviveData.bind(domain);

async function pass() {
  const t0 = performance.now();
  let entries = 0;
  for (const bytes of files) {
    const model = await decodeIndexFile(bytes, revive);
    for (const run of model.runs) entries += run.entries.length;
  }
  return { ms: performance.now() - t0, entries };
}

const cold = await pass();
let warm = Number.POSITIVE_INFINITY;
for (let i = 0; i < 4; i++) warm = Math.min(warm, (await pass()).ms);
const round = (v) => Math.round(v * 10) / 10;
console.log(
  JSON.stringify({
    files: files.length,
    bytes: files.reduce((sum, b) => sum + b.length, 0),
    entries: cold.entries,
    coldMs: round(cold.ms),
    warmMs: round(warm),
  }),
);
