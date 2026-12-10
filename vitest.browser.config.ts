import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

// The suites that touch IndexedDB and workers, in a real browser: no fake-indexeddb setup, so Dexie opens the browser's
// own database.
export default defineConfig({
  test: {
    include: ['src/idbStore.test.ts', 'src/storeWorker.test.ts'],
    testTimeout: 30_000,
    browser: {
      enabled: true,
      provider: playwright(),
      headless: true,
      instances: [{ browser: 'chromium' }],
    },
  },
});
