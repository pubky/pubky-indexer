// A before and after of two benches in one job: node scripts/bench-compare.mjs <base ref> <dir with base-N and head-N>
// Each cell is the best of the rounds, which drops most of a runner's noise; times in ms, heaps in MB.
import fs from 'node:fs';
import path from 'node:path';

const [base, dir] = process.argv.slice(2);
const rounds = (side) =>
  fs
    .readdirSync(dir)
    .filter((name) => name.startsWith(`${side}-`))
    .map((name) => path.join(dir, name));
const load = (side) =>
  rounds(side).map((folder) =>
    Object.fromEntries(
      fs
        .readdirSync(folder)
        .filter((name) => /^bench-\d+\.json$/.test(name))
        .map((name) => {
          const result = JSON.parse(fs.readFileSync(path.join(folder, name), 'utf8'));
          return [result.members, result];
        }),
    ),
  );
const before = load('base');
const after = load('head');
const sizes = Object.keys(after[0]).map(Number);

const metrics = [
  ['cold: ready', (r) => r.cold.readyMs],
  ['cold: first sync settled', (r) => r.cold.syncedMs],
  ['cold: MB allocated through the sync', (r) => r.cold.allocatedMb],
  ['cold: records to fetch read', (r) => r.cold.unfilledRecords],
  ['saved: folded save after sync', (r) => r.saved.foldMs],
  ['saved: save after a later sync', (r) => r.saved.laterSaveMs],
  ['saved: decode every file, cold', (r) => r.saved.decode?.coldMs],
  ['saved: decode every file, warm', (r) => r.saved.decode?.warmMs],
  ['new device: ready', (r) => r.newDevice.readyMs],
  ['new device: synced', (r) => r.newDevice.syncedMs],
  ...Object.keys(after[0][sizes[0]].queries).flatMap((q) => [
    [`${q}, p50`, (r) => r.queries[q]?.p50],
    [`${q}, p95`, (r) => r.queries[q]?.p95],
  ]),
  ['heap MB: peak cold', (r) => r.heapMb.peakCold],
  ['heap MB: retained after sync', (r) => r.heapMb.retainedAfterSync],
  ['heap MB: peak reads', (r) => r.heapMb.peakReads],
  ['heap MB: peak new device', (r) => r.heapMb.peakNewDevice],
];
const best = (runs, n, read) => {
  const values = runs.map((run) => read(run[n])).filter((v) => typeof v === 'number');
  return values.length === 0 ? null : Math.min(...values);
};
const cell = (b, a) => {
  if (b === null || a === null) return `${b ?? '-'} / ${a ?? '-'}`;
  const ratio = b === 0 ? '' : ` (${(a / b).toFixed(2)})`;
  return `${b} / ${a}${ratio}`;
};
const lines = [
  `## pubky-indexer bench: ${base.slice(0, 7)} against this commit`,
  '',
  `Best of ${before.length} rounds each, taking turns in one job. Each cell is before / after (after over before).`,
  '',
  `| | ${sizes.map((n) => `${n} members`).join(' | ')} |`,
  `|---|${sizes.map(() => '---:').join('|')}|`,
  ...metrics.map(
    ([name, read]) => `| ${name} | ${sizes.map((n) => cell(best(before, n, read), best(after, n, read))).join(' | ')} |`,
  ),
  '',
];
console.log(lines.join('\n'));
