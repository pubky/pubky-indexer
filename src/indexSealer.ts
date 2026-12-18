import { IndexerError } from './indexer.errors.ts';
import type { IndexSealer } from './runtime.types.ts';

const NONCE_BYTES = 12;

/**
 * Seals each index file with AES-256-GCM under the key `keyOf` gives for its path, the path also bound as additional
 * data, so a file opens only at the path it was written to: a homeserver cannot swap two files. A sealed file is a
 * random 96-bit nonce and the ciphertext with its tag. `keyOf` takes the file's path in the index folder; every
 * device of the user needs the same key for a path, such as the content key the Pubky SDK derives for the file's
 * full path (`EncryptionKeys.deriveCryptoKeyForPath`).
 */
export function createIndexSealer(keyOf: (path: string) => Promise<CryptoKey>): IndexSealer {
  const keys = new Map<string, Promise<CryptoKey>>();
  const keyAt = (path: string) => {
    let key = keys.get(path);
    if (key === undefined) {
      key = keyOf(path);
      keys.set(path, key);
      // A key that failed is asked again next time.
      void key.catch(() => keys.delete(path));
    }
    return key;
  };
  const cipher = (iv: BufferSource, path: string): AesGcmParams => ({
    name: 'AES-GCM',
    iv,
    additionalData: new TextEncoder().encode(path),
  });
  return {
    async seal(bytes, path) {
      const iv = crypto.getRandomValues(new Uint8Array(NONCE_BYTES));
      const sealed = await crypto.subtle.encrypt(cipher(iv, path), await keyAt(path), new Uint8Array(bytes));
      const out = new Uint8Array(NONCE_BYTES + sealed.byteLength);
      out.set(iv);
      out.set(new Uint8Array(sealed), NONCE_BYTES);
      return out;
    },
    async open(bytes, path) {
      if (bytes.length < NONCE_BYTES) throw new IndexerError(`sealed index file ${path} is truncated`);
      const key = await keyAt(path);
      try {
        const iv = bytes.slice(0, NONCE_BYTES);
        const opened = await crypto.subtle.decrypt(cipher(iv, path), key, bytes.slice(NONCE_BYTES));
        return new Uint8Array(opened);
      } catch (error) {
        throw new IndexerError(`index file ${path} does not open under this key`, { cause: error });
      }
    },
  };
}
