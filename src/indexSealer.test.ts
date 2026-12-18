import { describe, expect, it } from 'vitest';
import { createIndexSealer } from './indexSealer.ts';
import { pathKeys } from './runtime.fixtures.ts';

const BYTES = new TextEncoder().encode('gzip bytes of an index file');
const HOT = '8/gbb13a/hot';

/** One key for every path, so only the additional data tells two paths apart. */
async function oneKey(): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', new Uint8Array(32).fill(3), 'AES-GCM', false, ['encrypt', 'decrypt']);
}

describe('createIndexSealer', () => {
  it('writes a 12-byte nonce, then AES-256-GCM of the bytes under the key of the path with the path as additional data', async () => {
    const keyOf = pathKeys(5);
    const sealed = await createIndexSealer(keyOf).seal(BYTES, HOT);

    expect(sealed.length).toBe(12 + BYTES.length + 16);
    const opened = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: sealed.slice(0, 12), additionalData: new TextEncoder().encode(HOT) },
      await keyOf(HOT),
      sealed.slice(12),
    );
    expect(new Uint8Array(opened)).toEqual(BYTES);
  });

  it('opens a file on another device that derives the same keys, under a new nonce each time', async () => {
    const one = await createIndexSealer(pathKeys(5)).seal(BYTES, HOT);
    const two = await createIndexSealer(pathKeys(5)).seal(BYTES, HOT);

    expect(one.slice(0, 12)).not.toEqual(two.slice(0, 12));
    expect(await createIndexSealer(pathKeys(5)).open(one, HOT)).toEqual(BYTES);
  });

  it('refuses a file under another key, at another path, cut short or changed', async () => {
    const sealed = await createIndexSealer(pathKeys(5)).seal(BYTES, HOT);
    const opener = createIndexSealer(pathKeys(5));

    await expect(createIndexSealer(pathKeys(6)).open(sealed, HOT)).rejects.toThrow('does not open under this key');
    await expect(opener.open(sealed, '8/gbb13a/d/moved')).rejects.toThrow('does not open under this key');
    await expect(opener.open(sealed.slice(0, 8), HOT)).rejects.toThrow('is truncated');
    const changed = sealed.slice();
    changed[changed.length - 1] ^= 1;
    await expect(opener.open(changed, HOT)).rejects.toThrow('does not open under this key');
  });

  it('binds the path even when one key seals every path', async () => {
    const sealer = createIndexSealer(oneKey);
    const sealed = await sealer.seal(BYTES, HOT);

    expect(await sealer.open(sealed, HOT)).toEqual(BYTES);
    await expect(sealer.open(sealed, '8/gbb13a/p/4/0')).rejects.toThrow('does not open under this key');
  });

  it('asks for the key of a path once, and again after the ask failed', async () => {
    const asked: string[] = [];
    let fail = true;
    const keys = pathKeys(5);
    const sealer = createIndexSealer(async (path) => {
      asked.push(path);
      if (fail) throw new Error('no session yet');
      return keys(path);
    });

    await expect(sealer.seal(BYTES, HOT)).rejects.toThrow('no session yet');
    fail = false;
    const sealed = await sealer.seal(BYTES, HOT);
    expect(await sealer.open(sealed, HOT)).toEqual(BYTES);
    expect(asked).toEqual([HOT, HOT]);
  });
});
