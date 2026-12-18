// @vitest-environment node
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * The library indexes the 1.x social layout. Only the reader of the older tree may name the 0.x paths, and the one
 * file that answers a frozen Nexus `v0` route names that version. Test files fake both layouts on purpose and are not
 * scanned.
 */

const INDEXER = dirname(fileURLToPath(import.meta.url));
const ROOT = dirname(INDEXER);

const PATTERNS = {
  /** The 0.x public tree as a path or URL fragment. */
  legacyTree: /\/pub\/pubky\.app\b/,
  /** The 0.x namespace as a path fragment (`pubky.app/posts/`), not the web app's domain. */
  legacyNamespace: /(?<![:/\w.-])pubky\.app\//,
  /** A regex spelling of either: `pubky\.app`. */
  legacyRegex: /pubky\\\.app/,
  /** 0.x blob objects, replaced by content-addressed `files/{hash}.{ext}`. */
  blobs: /\bblobs\//,
  /** Any static or dynamic import of the 0.x specs package. */
  specsImport: /(?:from\s+|import\s*\(\s*)['"]pubky-app-specs(?:\/[^'"]*)?['"]/,
  /** The frozen Nexus API version, as a path segment or a version literal. */
  nexusV0: /(?<![\w.])v0(?![\w.])/,
} as const;

type PatternName = keyof typeof PATTERNS;

/** The older tree's reader: optional, the one place that names the 0.x paths. Relative to the source folder. */
const LEGACY_FOLDER = 'social/legacy/';
const LEGACY_PATTERNS: readonly PatternName[] = ['legacyTree', 'blobs', 'nexusV0'];

/** Files outside the legacy folder that keep a 0.x spelling, with the reason. Relative to the source folder. */
const PERMANENT: Record<string, { patterns: readonly PatternName[]; reason: string }> = {
  'social/nexusRouter.ts': {
    patterns: ['nexusV0'],
    reason: 'the central indexer serves `POST files/by_ids` on `v0` alone, so the local index answers it there too',
  },
};

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx|js|mjs|cjs)$/.test(entry) && !/\.test\.\w+$/.test(entry) ? [path] : [];
  });
}

/** Blanks comments, keeping strings, so a spelling mentioned in a comment does not count. */
function withoutComments(source: string): string {
  let out = '';
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];
    if (ch === '/' && (next === '/' || next === '*')) {
      const terminator = next === '/' ? '\n' : '*/';
      const end = source.indexOf(terminator, i + 2);
      const stop = end === -1 ? source.length : next === '/' ? end : end + 2;
      out += source.slice(i, stop).replace(/[^\n]/g, ' ');
      i = stop;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      let j = i + 1;
      while (j < source.length && source[j] !== ch) j += source[j] === '\\' ? 2 : 1;
      out += source.slice(i, j + 1);
      i = j + 1;
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

function matchingPatterns(code: string): PatternName[] {
  return (Object.keys(PATTERNS) as PatternName[]).filter((name) => PATTERNS[name].test(code));
}

/** The spellings `file`, relative to the source folder, may use: its folder's or its own entry's. */
function allowedPatterns(file: string): readonly PatternName[] {
  return [...(file.startsWith(LEGACY_FOLDER) ? LEGACY_PATTERNS : []), ...(PERMANENT[file]?.patterns ?? [])];
}

describe('indexer layout gate', () => {
  const found = new Map(
    sourceFiles(INDEXER).map((path) => [
      relative(INDEXER, path).split(sep).join('/'),
      matchingPatterns(withoutComments(readFileSync(path, 'utf8'))),
    ]),
  );

  it('scans the library, test files aside', () => {
    expect([...found.keys()]).toEqual(expect.arrayContaining(['run.ts', 'social/nexusRouter.ts']));
    expect([...found.keys()].some((file) => file.startsWith(LEGACY_FOLDER))).toBe(true);
    expect([...found.keys()].some((file) => file.endsWith('.test.ts'))).toBe(false);
  });

  it('lets no file outside the allow-lists use a 0.x spelling', () => {
    const offenders = [...found]
      .map(([file, names]) => [file, names.filter((name) => !allowedPatterns(file).includes(name))] as const)
      .filter(([, names]) => names.length > 0)
      .map(([file, names]) => `src/${file}: ${names.join(', ')}`);

    expect(offenders).toEqual([]);
  });

  it('names only files that exist and spellings they still use', () => {
    expect(Object.keys(PERMANENT).filter((file) => !existsSync(join(INDEXER, file)))).toEqual([]);
    const stale = Object.entries(PERMANENT).flatMap(([file, { patterns }]) =>
      patterns.filter((name) => !found.get(file)?.includes(name)).map((name) => `${file}: ${name}`),
    );
    expect(stale).toEqual([]);
    const legacyUses = [...found].filter(([file]) => file.startsWith(LEGACY_FOLDER)).flatMap(([, names]) => names);
    expect(LEGACY_PATTERNS.filter((name) => !legacyUses.includes(name))).toEqual([]);
    expect(Object.keys(PERMANENT).filter((file) => file.startsWith(LEGACY_FOLDER))).toEqual([]);
  });

  it('exempts the legacy folder alone, not a sibling sharing its prefix', () => {
    expect(allowedPatterns(`${LEGACY_FOLDER}legacyMedia.ts`)).toEqual(LEGACY_PATTERNS);
    expect(allowedPatterns(`${LEGACY_FOLDER.slice(0, -1)}.ts`)).toEqual([]);
    expect(allowedPatterns(`${LEGACY_FOLDER.slice(0, -1)}-other/reader.ts`)).toEqual([]);
    expect(allowedPatterns('social/social.domain.ts')).toEqual([]);
  });

  it.each([
    ["const p = '/pub/pubky.app/posts/';", ['legacyTree']],
    ["const p = `pubky.app/posts/${id}`;", ['legacyNamespace']],
    ['const re = /pubky\\.app/;', ['legacyRegex']],
    ["const p = 'blobs/0001';", ['blobs']],
    ["import { PubkyAppPost } from 'pubky-app-specs';", ['specsImport']],
    ["const m = await import('pubky-app-specs/limits.json');", ['specsImport']],
    ["const url = '/v0/stream/posts';", ['nexusV0']],
    ["const epoch = 'v0';", ['nexusV0']],
  ])('flags %j', (code, names) => {
    expect(matchingPatterns(withoutComments(code))).toEqual(names);
  });

  it.each([
    "const url = 'https://pubky.app/post/1';",
    "const p = '/pub/social/v1/posts/';",
    "const url = '/v1/stream/posts';",
    "const version = 'v0.5.0';",
    'const nv0 = 1;',
    '// reads /pub/pubky.app/ and blobs/ on v0',
  ])('ignores %j', (code) => {
    expect(matchingPatterns(withoutComments(code))).toEqual([]);
  });
});
