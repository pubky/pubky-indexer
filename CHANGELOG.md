# Changelog

## Unreleased

Synced with the app at `56b3dfca6` (`origin/feat/indexer`).

- `GetPublicRequest`, and the other transport read requests, carry a `priority`. A transport may send an `idle` read behind the host's other requests, as a browser's `fetch` priority `low` does, or ignore it. `Priority` is exported.
- `backfill` takes `{ force?, priority? }` as its options (`BackfillOptions`, exported). A step nobody waits for yet queues behind those someone does.
- Stream page hints look one page ahead, so a reader can load that history while the page is read.
- The fill starts its files and commits them in idle periods of the host, so the page's own work goes first. Idle work waits for an idle period at most `IDLE_WAIT_MAX_MS`.
- Breaking: the store option `needsFile` (a function) is now `filePaths?: readonly PathPattern[]`, plain data any store applies, in any language. The social domain exposes it as `filePaths`. `createWorkerStore(port, name, options?)` sends the options to the worker, and `serveStore`'s `open` receives them, so the worker no longer imports domain code. README "Store options" defines the pattern language.
- Fix: a post loaded on demand (`ensurePost`) stays served when the seed's window later holds the same write without its file, as happens for old posts copied to a new tree. The view picks between the two copies by the merge's rule: the later event wins, and for the same event the copy with the file.
- Fix: `postKnownAbsent` no longer calls a post absent while the view holds it, or while its author's records list it waiting for its file. Such a post now gets a `post` hint, so a read loads it on demand instead of waiting for the fill. `SocialView` gains `postAwaitingFile`.

## 0.1.0

First release, lifted out of its first host with its history. The API can change in minor versions until 1.0.

- Runtime (`.`): the crawl, the merge, the memory store, the saved index, tab coordination, `IndexerTransport`.
- `./idb`: the IndexedDB store on Dexie.
- `./worker`: a store served from a worker.
- `./social`: the social domain on `pubky-social-specs` 1.0.0, with the nexus-shaped `request`, kept for compatibility.
- `./social/legacy`: the tree written before social v1.
- `./testing`: `describeIndexStoreContract`, the suite a new `IndexStore` registers to prove itself.
