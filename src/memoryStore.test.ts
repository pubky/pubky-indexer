// @vitest-environment node
import { createMemoryStore } from './memoryStore.ts';
import { describeIndexStoreContract, type Payload } from './store.contract.ts';

describeIndexStoreContract('memory', (options) => createMemoryStore<Payload>(options));
