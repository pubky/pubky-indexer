# Changelog

## Unreleased

Synced with the app at `b802568c5` (`origin/feat/indexer`).

- `GetPublicRequest`, and the other transport read requests, carry a `priority`. A transport may send an `idle` read behind the host's other requests, as a browser's `fetch` priority `low` does, or ignore it. `Priority` is exported.
- `backfill` takes `{ force?, priority? }` as its options (`BackfillOptions`, exported). A step nobody waits for yet queues behind those someone does.
- Stream page hints look one page ahead, so a reader can load that history while the page is read.
- The fill starts its files and commits them in idle periods of the host, so the page's own work goes first. Idle work waits for an idle period at most `IDLE_WAIT_MAX_MS`.
- Breaking: the store option `needsFile` (a function) is now `filePaths?: readonly PathPattern[]`, plain data any store applies, in any language. The social domain exposes it as `filePaths`. `createWorkerStore(port, name, options?)` sends the options to the worker, and `serveStore`'s `open` receives them, so the worker no longer imports domain code. README "Store options" defines the pattern language.
- Fix: a post loaded on demand (`ensurePost`) stays served when the seed's window later holds the same write without its file, as happens for old posts copied to a new tree. The view picks between the two copies by the merge's rule: the later event wins, and for the same event the copy with the file.
- Fix: `postKnownAbsent` no longer calls a post absent while the view holds it, or while its author's records list it waiting for its file. Such a post now gets a `post` hint, so a read loads it on demand instead of waiting for the fill. `SocialView` gains `postAwaitingFile`.
- Breaking for transports: `IndexFiles.lock` throws `IndexFileLockedError` on a storage without locks, as if another holder had the path. A device there writes only its own delta: nothing folds, nothing deletes a shared file, and `deleteSavedIndex` is refused. Before, folds ran unlocked and two of them at once lost work.
- `savedContent` (runtime option, `SavedIndexParams.content`): off, the saved index keeps records the domain renders from, a post's or a profile's file, as pointers and hashes. On by default, since a device starting from pointers fetches each post and profile before its first screen shows them. Devices on either setting share a folder.
- `src/saved-index-format.md` specifies the saved index format, version 6, for other programs that read or write the folder. `indexFile.spec.test.ts` reads its example back byte for byte.
- A capped hop keeps whom more members of the hop before follow, then the lower key, so two writers pick the same members.
- Fix: a fold counts what the budget left out of a pack as shared, so the next save neither sends it again nor folds again. A reader still crawls the ranges the files lack.
- Fix: a saved file that unpacks past `INDEX_FILE_MAX_BYTES` (64 MB, eight times the default budget) is refused, however small it is packed. A writer trims a file that would unpack past it, data first, as it trims one over budget.
- Breaking: one save budget, `savedBudgetBytes` (runtime option, 8 MB by default), replaces the fixed 200 MB with content and 8 MB without. It has to fit the user's storage quota, which the homeserver's operator sets and a scoped session cannot read, so the host passes it. Pointers are kept and data fills what they leave, the nearest hop's and newest first; `savedContent: false` is the same rule with no room for rendered records' data.
- Fix: a delta keeps to its writer's share of the budget (the budget split among the writers the last listing found). On a homeserver without locks nothing folds, so a delta was the writer's whole index, untrimmed.
- `StorageFullError` (exported): a transport throws it when the user's storage refuses a write as over quota (507). The runtime reports it as the saved index's error and saves no more until it starts again; the refused write lands nothing, so the folder stays readable.
- Fix: a fold deletes the packs of any layout `hot` does not name, such as those a fold that lost its lock wrote.

## 0.1.0

First release, lifted out of its first host with its history. The API can change in minor versions until 1.0.

- Runtime (`.`): the crawl, the merge, the memory store, the saved index, tab coordination, `IndexerTransport`.
- `./idb`: the IndexedDB store on Dexie.
- `./worker`: a store served from a worker.
- `./social`: the social domain on `pubky-social-specs` 1.0.0, with the nexus-shaped `request`, kept for compatibility.
- `./social/legacy`: the tree written before social v1.
- `./testing`: `describeIndexStoreContract`, the suite a new `IndexStore` registers to prove itself.
