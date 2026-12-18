// Times a cold index, the main reads and the saved index over a synthetic network on the fake transport.
//   node --experimental-transform-types --expose-gc scripts/bench.mjs [members...]
// Writes bench-out/bench-<members>.json and a Markdown table (to $GITHUB_STEP_SUMMARY when set).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import inspector from 'node:inspector';
import path from 'node:path';
import v8 from 'node:v8';
import { buildFollow, buildPost, buildTag, buildUri, buildUser, createMediaHasher } from 'pubky-social-specs';
import { FakeNetwork } from '../src/fakeNetwork.ts';
import { INDEX_FILE_VERSION } from '../src/indexFile.ts';
import { createIndexSealer } from '../src/indexSealer.ts';
import { createMemoryStore } from '../src/memoryStore.ts';
import { createSocialDomain } from '../src/social/social.domain.ts';
import { createSocialIndexer } from '../src/social/socialIndexer.ts';

const SIZES = process.argv.slice(2).map(Number).filter((n) => n > 0);
const CALLS = Number(process.env.BENCH_CALLS ?? 200);
const OUT = path.resolve(process.env.BENCH_OUT ?? 'bench-out');
const HOMESERVERS = 5;
const DAY_MS = 24 * 60 * 60 * 1000;
const LABELS = Array.from({ length: 60 }, (_, i) => `tag${i}`);
// `live`: a forced GC every 500 ms gives the live heap over time, with a sampling heap profile at its highest and at the
// end. `alloc`: one sampling profile of everything allocated, collected or not. Both slow the run; times are not
// comparable with a run without.
const HEAP = process.env.BENCH_HEAP ?? '';
const session = HEAP ? new inspector.Session() : null;
session?.connect();
const inspect = (method, params = {}) =>
  new Promise((resolve, reject) => session.post(method, params, (error, result) => (error ? reject(error) : resolve(result))));

if (typeof globalThis.gc !== 'function') throw new Error('run with --expose-gc');
if (SIZES.length === 0) SIZES.push(200, 2000);

function prng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const Z32 = 'ybndrfg8ejkmcpqxot1uwisza345h769';
/** A valid public key spelling: 32 bytes in z-base-32. */
function keyOf(rand) {
  let out = '';
  let held = 0;
  let bits = 0;
  for (let i = 0; i < 32; i++) {
    held = (held << 8) | Math.floor(rand() * 256);
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += Z32[(held >> bits) & 31];
    }
    held &= (1 << bits) - 1;
  }
  return out + Z32[(held << (5 - bits)) & 31];
}

// A homeserver's event hash, as the social domain checks it.
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
function blake3Hash(bytes) {
  const hasher = createMediaHasher();
  hasher.update(bytes);
  let out = '';
  let held = 0;
  let bits = 0;
  for (const char of hasher.id()) {
    held = (held << 5) | CROCKFORD.indexOf(char);
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      out += String.fromCharCode((held >> bits) & 255);
      held &= (1 << bits) - 1;
    }
  }
  return btoa(out);
}

/** Builders read the clock for ids, so each record is built at its own time. */
const realNow = Date.now;
function at(ms, build) {
  Date.now = () => ms;
  try {
    return build();
  } finally {
    Date.now = realNow;
  }
}

/**
 * Members 0..n-1, member 0 the seed. Follows and authors are picked by a Zipf-like popularity, so a few people get
 * most follows and replies, as on a real network. Everything lands in the last 28 days, inside the crawl window, up to
 * a minute ago, so the "today" rankings have something to rank.
 */
function generate(n, seed = 1) {
  const rand = prng(seed + n);
  const users = Array.from({ length: n }, () => keyOf(rand));
  const weights = users.map((_, i) => 1 / Math.pow(i + 1, 0.8));
  const total = weights.reduce((a, b) => a + b, 0);
  const cumulative = [];
  weights.reduce((acc, w, i) => (cumulative[i] = acc + w / total), 0);
  const popular = () => {
    const x = rand();
    let lo = 0;
    let hi = n - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cumulative[mid] < x) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  const now = realNow();
  const start = now - 28 * DAY_MS;
  const writes = [];
  const counts = { profiles: 0, follows: 0, roots: 0, replies: 0, reposts: 0, quotes: 0, articles: 0, tags: 0 };
  for (let i = 0; i < n; i++) {
    const t = start + Math.floor(rand() * DAY_MS);
    writes.push({ t, author: users[i], built: at(t, () => buildUser(users[i], { name: `member ${i}`, bio: 'bench' })) });
    counts.profiles++;
    const want = i === 0 ? Math.min(150, Math.max(10, Math.round(n * 0.075))) : 5 + Math.floor(Math.pow(rand(), 2) * 55);
    const picked = new Set();
    for (let k = 0; k < want * 4 && picked.size < want; k++) {
      const j = popular();
      if (j !== i) picked.add(j);
    }
    for (const j of picked) {
      const ft = t + Math.floor(rand() * DAY_MS);
      writes.push({ t: ft, author: users[i], built: at(ft, () => buildFollow(users[i], users[j])) });
      counts.follows++;
    }
  }
  // Post slots in time order: a reply or a tag only points at what exists before it.
  const slots = [];
  for (let i = 0; i < n; i++) {
    const posts = i === 0 ? 30 : Math.min(200, Math.floor(-Math.log(1 - rand()) * 15));
    for (let k = 0; k < posts; k++) slots.push({ i, t: start + DAY_MS + Math.floor(rand() * 27 * DAY_MS - 60_000), kind: 'post' });
    const tags = Math.floor(posts * 0.5);
    for (let k = 0; k < tags; k++) slots.push({ i, t: start + DAY_MS + Math.floor(rand() * 27 * DAY_MS - 60_000), kind: 'tag' });
  }
  slots.sort((a, b) => a.t - b.t);
  const posted = [];
  const byAuthor = new Map();
  const pickPost = () => {
    // Recent posts and popular authors draw most answers.
    if (rand() < 0.5) {
      const list = byAuthor.get(popular());
      if (list && list.length > 0) return list[Math.floor(Math.pow(rand(), 0.5) * list.length)];
    }
    return posted[posted.length - 1 - Math.floor(Math.pow(rand(), 3) * posted.length)];
  };
  for (const { i, t, kind } of slots) {
    const author = users[i];
    if (kind === 'tag') {
      const label = LABELS[Math.floor(Math.pow(rand(), 2) * LABELS.length)];
      const target = rand() < 0.05 || posted.length === 0 ? buildUri(users[popular()], 'user') : pickPost().uri;
      writes.push({ t, author, built: at(t, () => buildTag(author, target, label)) });
      counts.tags++;
      continue;
    }
    const r = rand();
    let fields;
    if (posted.length === 0 || r < 0.6) {
      fields = { content: `post ${posted.length} by ${i}` };
      counts.roots++;
    } else if (r < 0.85) {
      fields = { content: `reply ${posted.length}`, parent: pickPost().uri };
      counts.replies++;
    } else if (r < 0.92) {
      fields = { content: '', embed: pickPost().uri };
      counts.reposts++;
    } else if (r < 0.97) {
      fields = { content: `quote ${posted.length}`, embed: pickPost().uri };
      counts.quotes++;
    } else {
      fields = { kind: 'article', title: `article ${posted.length}`, body: 'long form '.repeat(40) };
      counts.articles++;
    }
    const built = at(t, () => buildPost(author, fields));
    const ref = { author, id: built.id, uri: buildUri(author, 'post', built.id), parent: fields.parent ?? null };
    posted.push(ref);
    if (!byAuthor.has(i)) byAuthor.set(i, []);
    byAuthor.get(i).push(ref);
    writes.push({ t, author, built });
  }
  writes.sort((a, b) => a.t - b.t);
  return { users, writes, posted, counts };
}

function networkOf({ users, writes }) {
  const network = new FakeNetwork(blake3Hash);
  for (let h = 0; h < HOMESERVERS; h++) network.addHomeserver(`hs${h}`);
  users.forEach((user, i) => network.addUser(user, `hs${i % HOMESERVERS}`));
  for (const { author, built } of writes) network.put(author, built.path, built.body);
  return network;
}

/** The fake keeps a log of every read; dropping it keeps the heap numbers about the indexer. */
function transportOf(network) {
  return {
    resolveHomeserver: (user) => network.resolveHomeserver(user),
    readEvents: async (request) => {
      const events = await network.readEvents(request);
      network.reads.length = 0;
      return events;
    },
    getPublic: (request) => network.getPublic(request),
    indexFiles: network.indexFiles,
  };
}

function heapWatch(label) {
  let peak = 0;
  const tick = () => (peak = Math.max(peak, process.memoryUsage().heapUsed));
  const timer = setInterval(tick, 20);
  const live = HEAP ? liveWatch(label) : null;
  return {
    stop: async () => {
      clearInterval(timer);
      tick();
      if (live) await live.stop();
      return peak;
    },
  };
}

/** Bytes allocated while it runs: the heap's growth between collections, from the heap before and after each. */
function allocWatch() {
  const used = () => v8.getHeapStatistics().used_heap_size;
  const profiler = new v8.GCProfiler();
  const start = used();
  profiler.start();
  return {
    stop() {
      const end = used();
      let last = start;
      let total = 0;
      for (const { beforeGC, afterGC } of profiler.stop().statistics) {
        total += beforeGC.heapStatistics.usedHeapSize - last;
        last = afterGC.heapStatistics.usedHeapSize;
      }
      return total + end - last;
    },
  };
}

/** The store, counting the calls that read records still to fetch and the records they hand out. */
function countingUnfilled(store, counts) {
  return new Proxy(store, {
    get(target, key) {
      const value = target[key];
      if (typeof key !== 'string' || !key.startsWith('readUnfilled') || typeof value !== 'function') return value;
      return async (...args) => {
        const out = await value.apply(target, args);
        counts.calls += 1;
        counts.records += Array.isArray(out) ? out.length : out.items.length;
        return out;
      };
    },
  });
}

function liveWatch(label) {
  const t0 = performance.now();
  const series = [];
  let best = 0;
  let highest = 0;
  let peakAtMs = null;
  let pending = Promise.resolve();
  const name = () => `heap-${currentSize}-${label}`;
  const started = inspect('HeapProfiler.startSampling', {
    samplingInterval: 32768,
    includeObjectsCollectedByMajorGC: HEAP === 'alloc',
    includeObjectsCollectedByMinorGC: HEAP === 'alloc',
  });
  const sample = async () => {
    globalThis.gc();
    const live = process.memoryUsage().heapUsed;
    series.push([Math.round(performance.now() - t0), mb(live)]);
    highest = Math.max(highest, live);
    // Written at once: a profile kept in memory would count in the next reading.
    if (HEAP === 'live' && live > best + 16 * 1048576) {
      best = live;
      peakAtMs = Math.round(performance.now() - t0);
      const { profile } = await inspect('HeapProfiler.getSamplingProfile');
      fs.writeFileSync(path.join(OUT, `${name()}-peak.heapprofile`), JSON.stringify(profile));
    }
  };
  const timer = setInterval(() => {
    pending = pending.then(sample);
  }, 500);
  return {
    stop: async () => {
      clearInterval(timer);
      await started;
      await pending;
      await sample();
      const end = (await inspect('HeapProfiler.stopSampling')).profile;
      fs.writeFileSync(path.join(OUT, `${name()}-end.heapprofile`), JSON.stringify(end));
      fs.writeFileSync(path.join(OUT, `${name()}.json`), JSON.stringify({ mode: HEAP, liveMbPeak: mb(highest), peakAtMs, series }));
    },
  };
}
let currentSize = 0;

const mb = (bytes) => Math.round((bytes / 1048576) * 10) / 10;

function heapNow() {
  globalThis.gc();
  return process.memoryUsage().heapUsed;
}

function percentiles(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  const q = (p) => sorted[Math.min(sorted.length - 1, Math.floor(p * (sorted.length - 1)))];
  const round = (v) => Math.round(v * 100) / 100;
  return { calls: sorted.length, p50: round(q(0.5)), p95: round(q(0.95)), max: round(sorted[sorted.length - 1]) };
}

/** Items in an answer, so a fast query is known to have answered something. */
function sizeOf(answer) {
  const json = answer?.json;
  if (Array.isArray(json)) return json.length;
  if (Array.isArray(json?.post_keys)) return json.post_keys.length;
  if (Array.isArray(json?.users)) return json.users.length;
  return json && typeof json === 'object' ? 1 : 0;
}

async function timeCalls(make) {
  const samples = [];
  let items = null;
  for (let i = 0; i < CALLS; i++) {
    const call = make(i);
    const t0 = performance.now();
    const answer = await call();
    samples.push(performance.now() - t0);
    if (i === 0) items = sizeOf(answer);
  }
  return { ...percentiles(samples), items };
}

function waitForLog(indexer, test, ms) {
  return new Promise((resolve) => {
    const found = indexer.log().find(test);
    if (found) return resolve(found);
    const timer = setTimeout(() => {
      stop();
      resolve(null);
    }, ms);
    const stop = indexer.onLog((entry) => {
      if (!test(entry)) return;
      clearTimeout(timer);
      stop();
      resolve(entry);
    });
  });
}

/** A key per path, as the Pubky SDK derives the user's: HKDF-SHA-256 of one secret over the path. */
const benchSecret = crypto.subtle.importKey('raw', new Uint8Array(32).fill(1), 'HKDF', false, ['deriveKey']);
const benchKeyOf = async (path) =>
  crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: new TextEncoder().encode(path) },
    await benchSecret,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );

async function benchSize(n) {
  const g0 = performance.now();
  const world = generate(n);
  const network = networkOf(world);
  const generateMs = Math.round(performance.now() - g0);
  const seed = world.users[0];
  const domain = createSocialDomain();
  // As the app makes it: only the records whose file the domain fetches are listed to fetch.
  const storeOf = () => createMemoryStore({ filePaths: domain.filePaths, groups: domain.groups });
  // Sealed under a key per path, as the app seals it.
  const sealer = createIndexSealer(benchKeyOf);
  const options = { savedIndex: sealer };

  const heapBefore = heapNow();
  const watch = heapWatch('cold');
  const allocated = allocWatch();
  const unfilled = { calls: 0, records: 0 };
  const coldStore = countingUnfilled(storeOf(), unfilled);
  let indexer = createSocialIndexer({ transport: transportOf(network), store: coldStore, now: () => Date.now(), options });
  // When the view changed and how much, to tell a late `ready` from a slow build.
  const changes = [];
  const t0 = performance.now();
  indexer.onChange((c) => changes.push([Math.round(performance.now() - t0), c.authors.length, c.membersChanged ? 1 : 0]));
  const startedAt = Date.now();
  indexer.start(seed);
  await indexer.ready();
  const readyMs = performance.now() - t0;
  await indexer.whenSynced();
  const coldMs = performance.now() - t0;
  const coldAllocated = allocated.stop();
  const coldUnfilled = { ...unfilled };
  const synced = indexer.log().find((e) => e.kind === 'sync.ended');
  const activity = indexer.activity().totals;

  // The first save after the sync may fold; a later one does once enough deltas piled up.
  const s0 = performance.now();
  const written = await waitForLog(indexer, (e) => e.kind === 'saved.written', 180_000);
  const firstSaveMs = written ? performance.now() - s0 : null;
  const folded = await waitForLog(indexer, (e) => e.kind === 'saved.written' && e.folded, 180_000);
  const foldMs = folded ? performance.now() - s0 : null;
  // Through the first save: a new device's first fold copies the index it writes.
  const peakCold = await watch.stop();
  const files = [...network.indexFiles.files].map(([p, bytes]) => ({ path: p, bytes: bytes.length }));
  const savedBytes = files.reduce((sum, f) => sum + f.bytes, 0);
  const largest = files.reduce((a, f) => (f.bytes > (a?.bytes ?? -1) ? f : a), null);
  // What a new device decodes first, in a process of its own.
  const savedDir = path.join(OUT, `saved-${n}`);
  fs.rmSync(savedDir, { recursive: true, force: true });
  for (const [p, bytes] of network.indexFiles.files) {
    const file = path.join(savedDir, p.replace(/^\/+/, ''));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    // The decode is timed alone; a base from before version 8 wrote its files unsealed.
    fs.writeFileSync(file, INDEX_FILE_VERSION >= 8 ? await sealer.open(bytes, p) : bytes);
  }
  const decode = JSON.parse(
    execFileSync(process.execPath, ['--experimental-transform-types', new URL('./bench-decode.mjs', import.meta.url).pathname, savedDir], {
      encoding: 'utf8',
    }),
  );

  // A later sync moves the head of every scope it read; the save after it writes what changed since the files.
  const after = buildPost(seed, { content: 'after the fold' });
  network.put(seed, after.path, after.body);
  const nextSave = new Promise((resolve) => {
    const timer = setTimeout(() => {
      stop();
      resolve(null);
    }, 180_000);
    const stop = indexer.onLog((entry) => {
      if (entry.kind !== 'saved.written') return;
      clearTimeout(timer);
      stop();
      resolve(entry);
    });
  });
  await indexer.refresh();
  const l0 = performance.now();
  // A pause saves at once, past the interval between saves.
  indexer.pause();
  const later = await nextSave;
  const laterSaveMs = later ? performance.now() - l0 : null;
  indexer.resume();

  const heapRetained = heapNow();
  let view = indexer.view();
  const followees = view.following(seed).filter((u) => view.membershipOf(u) === 'member');
  const threads = world.posted.filter((p) => p.parent !== null).map((p) => p.parent);
  const seedPosts = world.posted.filter((p) => p.author === seed);
  const get = (url) => () => indexer.request({ url, method: 'GET' });
  const home = `/v1/stream/posts/keys?source=following&viewer_id=${seed}&sorting=timeline&limit=10&observer_id=${seed}`;
  const homeKeys = (await indexer.request({ url: home, method: 'GET' })).json.post_keys ?? [];
  const watchReads = heapWatch('reads');
  const queries = {
    'home keys': await timeCalls(() => get(home)),
    'home page (keys + posts by ids)': await timeCalls(() => async () => {
      const keys = (await indexer.request({ url: home, method: 'GET' })).json.post_keys;
      return indexer.request({
        url: '/v1/stream/posts/by_ids',
        method: 'POST',
        body: JSON.stringify({ post_ids: keys, viewer_id: seed }),
      });
    }),
    'profile posts': await timeCalls((i) =>
      get(`/v1/stream/posts/keys?source=author&viewer_id=${seed}&sorting=timeline&limit=10&author_id=${followees[i % followees.length]}`),
    ),
    'profile details': await timeCalls((i) => get(`/v1/user/${followees[i % followees.length]}/details`)),
    'thread (post + replies)': await timeCalls((i) => async () => {
      const p = threads[(i * 7919) % threads.length];
      const id = p.slice(p.lastIndexOf('/') + 1);
      const by = p.slice('pubky://'.length, p.indexOf('/', 'pubky://'.length));
      await indexer.request({ url: `/v1/post/${by}/${id}?viewer_id=${seed}`, method: 'GET' });
      return indexer.request({
        url: `/v1/stream/posts/keys?source=post_replies&viewer_id=${seed}&limit=10&author_id=${by}&post_id=${id}`,
        method: 'GET',
      });
    }),
    notifications: await timeCalls(() => get(`/v1/user/${seed}/notifications?skip=0&limit=30`)),
    'hot tags': await timeCalls(() => get('/v1/tags/hot?skip=0&limit=20&taggers_limit=20&timeframe=this_month')),
    'hot tags, following': await timeCalls(() =>
      get(`/v1/tags/hot?skip=0&limit=20&taggers_limit=20&timeframe=this_month&user_id=${seed}&reach=following`),
    ),
    bootstrap: await timeCalls(() => get(`/v1/bootstrap/${seed}`)),
    // The parts of a bootstrap, through their own routes.
    'all posts, newest 20': await timeCalls(() => get(`/v1/stream/posts/keys?source=all&viewer_id=${seed}&sorting=timeline&limit=20`)),
    'influencers today': await timeCalls(() => get(`/v1/stream/users/ids?source=influencers&timeframe=today&preview=true&viewer_id=${seed}`)),
    'recommended users': await timeCalls(() => get(`/v1/stream/users/ids?source=recommended&user_id=${seed}&limit=5&viewer_id=${seed}`)),
    'hot tags today': await timeCalls(() => get('/v1/tags/hot?skip=0&limit=5&taggers_limit=5&timeframe=today')),
  };
  const peakReads = await watchReads.stop();
  indexer.stop();
  const coldLog = indexer.log().slice(0, 40).map(({ kind, at: when, ...rest }) => ({ kind, ms: Math.round(when - startedAt), ...rest }));
  // The first device is let go, so the new device's heap is its own.
  indexer = null;
  view = null;

  // Another device: an empty store that starts from the saved folder.
  const watchWarm = heapWatch('newDevice');
  const device = createSocialIndexer({ transport: transportOf(network), store: storeOf(), now: () => Date.now(), options });
  const w0 = performance.now();
  device.start(seed);
  await device.ready();
  const warmReadyMs = performance.now() - w0;
  await device.whenSynced();
  const warmSyncedMs = performance.now() - w0;
  const loaded = device.log().find((e) => e.kind === 'saved.loaded') ?? null;
  device.stop();
  const peakWarm = await watchWarm.stop();

  const round = (v) => (v === null ? null : Math.round(v));
  return {
    members: n,
    store: 'memory (IndexedDB not measured)',
    transport: 'FakeNetwork, in process, no latency',
    node: process.version,
    generated: { ...world.counts, events: world.writes.length, homeservers: HOMESERVERS, ms: generateMs },
    cold: {
      readyMs: round(readyMs),
      syncedMs: round(coldMs),
      people: synced?.people ?? null,
      requests: activity.requests,
      events: activity.events,
      files: activity.files,
      eventsPerS: Math.round(activity.events / (coldMs / 1000)),
      recordsPerS: Math.round((activity.events + activity.files) / (coldMs / 1000)),
      msPer1000Events: Math.round((coldMs / Math.max(1, activity.events)) * 1000 * 10) / 10,
      allocatedMb: mb(coldAllocated),
      unfilledReads: coldUnfilled.calls,
      unfilledRecords: coldUnfilled.records,
      changes: changes.length,
      firstChanges: changes.slice(0, 12),
      log: coldLog,
    },
    saved: {
      firstSaveMs: round(firstSaveMs),
      folded: folded !== null,
      foldMs: round(foldMs),
      laterSaveMs: round(laterSaveMs),
      laterFolded: later?.folded ?? null,
      files: files.length,
      bytes: savedBytes,
      largest,
      decode,
    },
    newDevice: { readyMs: round(warmReadyMs), syncedMs: round(warmSyncedMs), loaded },
    homePageKeys: homeKeys.length,
    followees: followees.length,
    queries,
    heapMb: {
      before: mb(heapBefore),
      peakCold: mb(peakCold),
      retainedAfterSync: mb(heapRetained),
      peakReads: mb(peakReads),
      peakNewDevice: mb(peakWarm),
    },
  };
}

function markdown(results) {
  const cols = results.map((r) => `${r.members} members`);
  const row = (name, f) => `| ${name} | ${results.map(f).join(' | ')} |`;
  const lines = [
    '## pubky-indexer bench',
    '',
    `Memory store, FakeNetwork transport in process with no latency, ${CALLS} calls per query, node ${process.version}. IndexedDB is not measured.`,
    '',
    `| | ${cols.join(' | ')} |`,
    `|---|${cols.map(() => '---:').join('|')}|`,
    row('events in the network', (r) => r.generated.events),
    row('posts (root / reply / repost / quote / article)', (r) => `${r.generated.roots} / ${r.generated.replies} / ${r.generated.reposts} / ${r.generated.quotes} / ${r.generated.articles}`),
    row('follows / tags', (r) => `${r.generated.follows} / ${r.generated.tags}`),
    row('people reached by the sync', (r) => r.cold.people),
    row('cold: ready, ms', (r) => r.cold.readyMs),
    row('cold: first sync settled, ms', (r) => r.cold.syncedMs),
    row('cold: events read / files fetched', (r) => `${r.cold.events} / ${r.cold.files}`),
    row('cold: records per s', (r) => r.cold.recordsPerS),
    row('cold: ms per 1000 events', (r) => r.cold.msPer1000Events),
    row('cold: MB allocated through the sync', (r) => r.cold.allocatedMb),
    row('cold: reads of the records to fetch / records they gave', (r) => `${r.cold.unfilledReads} / ${r.cold.unfilledRecords}`),
    row('saved: first save after sync, ms', (r) => r.saved.firstSaveMs),
    row('saved: folded save after sync, ms', (r) => r.saved.foldMs ?? 'not seen'),
    row('saved: save after a later sync, ms', (r) => (r.saved.laterSaveMs === null ? 'not seen' : `${r.saved.laterSaveMs}${r.saved.laterFolded ? ' (folded)' : ''}`)),
    row('saved: files / total KB / largest KB', (r) => `${r.saved.files} / ${Math.round(r.saved.bytes / 1024)} / ${Math.round((r.saved.largest?.bytes ?? 0) / 1024)}`),
    row('saved: decode every file, cold / warm, ms', (r) => `${r.saved.decode.coldMs} / ${r.saved.decode.warmMs}`),
    row('new device from saved: ready / synced, ms', (r) => `${r.newDevice.readyMs} / ${r.newDevice.syncedMs}`),
    ...Object.keys(results[0].queries).map((q) =>
      row(`${q}, p50 / p95 ms (items)`, (r) => `${r.queries[q].p50} / ${r.queries[q].p95} (${r.queries[q].items})`),
    ),
    row('heap MB: peak cold and first save / retained after sync', (r) => `${r.heapMb.peakCold} / ${r.heapMb.retainedAfterSync}`),
    row('heap MB: peak reads / peak new device', (r) => `${r.heapMb.peakReads} / ${r.heapMb.peakNewDevice}`),
    '',
  ];
  return lines.join('\n');
}

fs.mkdirSync(OUT, { recursive: true });
const results = [];
for (const n of SIZES) {
  currentSize = n;
  const result = await benchSize(n);
  fs.writeFileSync(path.join(OUT, `bench-${n}.json`), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result));
  results.push(result);
}
const md = markdown(results);
fs.writeFileSync(path.join(OUT, 'bench.md'), md);
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
console.log(md);
process.exit(0);
