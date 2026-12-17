// The library's entry point: what an app holds to run an index of any domain, and what a runner needs beside it. It
// imports no dependency. The IndexedDB store, on Dexie, is `./idb`; the social domain `./social`, and the older social
// tree `./social/legacy`.

export { type Activity, ACTIVITY_SECONDS, type ActivityCounts, type ActivitySample } from './activity.ts';
export { browserApis, type BrowserCoordination, createBrowserCoordination } from './browserCoordination.ts';
export type { Priority } from './concurrency.ts';
export type { HomeserverFacts, MissingReason, MissingUser } from './crawler.facts.ts';
export type { Count, Crawler, CrawlerOptions, StepCount, StorageUse, StoreChange } from './crawler.types.ts';
export type { Domain } from './domain.types.ts';
export { createIndexerRuntime } from './indexer.ts';
export {
  HomeserverUnreachableError,
  IndexerAbortedError,
  IndexerError,
  IndexerNotStartedError,
  IndexFileLockedError,
  IndexFileLockLostError,
  InvalidIndexInputError,
  RateLimitedError,
  StorageFullError,
  StorageRefusedError,
} from './indexer.errors.ts';
export type { Cursor } from './indexer.types.ts';
export { INDEX_FILE_VERSION } from './indexFile.ts';
export { createIndexSealer } from './indexSealer.ts';
export {
  type IndexState,
  indexState,
  type IndexStateInput,
  isFirstOnDevice,
  isFirstRead,
  isReading,
  tagsArriving,
  tagsMayGrow,
  type ViewedStatus,
} from './indexState.ts';
export type { MainThread } from './mainThread.ts';
export { createMemoryStore } from './memoryStore.ts';
export type { FileRule, PathClass, PathPart, PathPattern } from './pathPattern.ts';
export { type IndexEvent, type IndexEventKind, LOG_CAPACITY, type LogEntry, type LogEntryOf } from './runtime.log.ts';
export type {
  BackfillOptions,
  Coordination,
  CoordinationMessage,
  IndexerRuntime,
  IndexSealer,
  Progress,
  Reader,
  RuntimeDiagnostics,
  RuntimeOptions,
  RuntimeState,
  RuntimeStatus,
  RuntimeStatusJson,
  SavedIndexStatus,
} from './runtime.types.ts';
export { SYNC_INTERVAL_MS, TAB_PROTOCOL } from './runtime.types.ts';
export { deleteSavedIndex } from './savedIndex.layout.ts';
export { STORE_GENERATION, storeName, storeNames } from './store.helpers.ts';
export type { IndexStore, MarkVerdict, StoreOptions, Visit } from './store.types.ts';
export type { IndexerTransport, IndexFileLock, IndexFiles, ResolvedHomeserver } from './transport.types.ts';
