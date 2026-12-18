# Changelog

## 0.3.0

- A saved file's runs apply without any lookup again, so a new device's first screen from a saved copy needs no network, as in 0.2.0. What keeps a file from steering this device is now where requests go: the fill, a backfill and a mark check send a request for a user only to the homeserver this device's own lookup names (looked up when none is fresh), so a run on another homeserver is shown as written and never fetched from. A mark on a homeserver the device does not resolve its author to is `unanswered`. A user not looked up yet is served from where a saved file put their records, and once this device holds them on their own homeserver those replace the file's, which the next eviction drops. The homeservers a file names for its members are still never taken as this device's lookups.
- Breaking: `Crawler.resolveHomeservers`, added in 0.2.1, is removed; nothing outside the crawler needs it.

## 0.2.1

- A saved file's runs apply only on the homeserver this device resolves for their author, a leaf's too, and a load asks no homeserver that no applied run is on, not even for its mark. Before, a load took the homeservers a file names for its members as lookups of its own, so whoever wrote the file, any holder of the user's key, chose where the fill fetched a pointer's content and which runs the view served. A load now looks up the authors of the runs it applies unless a lookup of its own is fresh, so a new device's first screen waits for the lookups of the authors in `hot`. The format does not change: a writer still records its own lookups, which no reader takes. `Crawler.resolveHomeservers` resolves users as a scope sync does.

## 0.2.0

- Breaking: every saved index file is sealed, and the format moves to version 8 (folder `8/`). The runtime option `savedIndex` takes the sealer, `null` for no saved index, in place of a boolean and the optional `sealer`; `SavedIndexParams.sealer` is required. Before, a host chose whether to seal, and a reader could not tell from the folder what its files were. Version 7 is skipped: unreleased builds used it for plain files.
- Breaking: `createIndexSealer(keyOf)` takes the key of each file's path, `(path) => Promise<CryptoKey>`, such as the Pubky SDK's `deriveCryptoKeyForPath` of the file's full storage path, in place of one secret it split per path with HKDF. The path is also bound as AES-GCM additional data. A second writer needs only the user's grant with `e` on the folder and the file's path to derive the same key, and keys can stay non-extractable.
- Once a save wrote this version's folder, the files of older versions' folders are deleted, and `deleteSavedIndex` deletes them too: no build reads them, they take the user's quota, and they may be unsealed.

## 0.1.1

Synced with the app at `338a760e8` (`origin/feat/indexer`).

- Perf: `influencers` scores from per-view activity times, and builds a member's follow times only when they were active in the timeframe; a post stream sorts only the page asked and the next one; the view makes each author's root posts once; a homeserver's median answer time is taken again only after a new answer; the memory store keeps its records waiting for a file apart from the rest and copies a page of them in slices. Answers are unchanged.
- Perf: reading a saved file yields between entries, as writing one does, so a large `hot` no longer holds a page's thread in one task; a target a saved file names is checked once per read rather than at every tag and reply; a stored path is named by parsing its URI once; a post's URI is spelled once per view.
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
- Fix: a fold deletes the packs outside the layout `hot` names before it writes anything, so packs a reshard cut short by a full storage left behind no longer take the room the next fold needs.
- `indexerLock` (runtime option, off by default): with `savedIndex`, while another writer, such as an always-on indexer the user runs, holds the WebDAV lock on `indexer.lock` in the transport's index root, the run crawls nothing and writes nothing to the folder. It loads the files again every 30 s, takes the members from `hot` and still serves requests, visits and fills; once the lock lapses it syncs at once. The status says `indexedElsewhere`, and the log an `indexer` event at each change. The lock is looked at without taking it, so the holder is never refused.
- Breaking for transports: `IndexFiles.delete` without a lock throws `IndexFileLockedError` while another holder has the path, deleting nothing, as a homeserver answers 423. That is how the indexer lock is looked at: its path holds no file, so the delete otherwise changes nothing.
- A saved file holding runs of groups the domain does not read, another writer's leaves (`post:<id>`, `profile`), applies without them instead of being refused whole, and names them to the host (`onSavedLeaves`). The social indexer visits each leaf it does not hold once. The store never takes such runs in.
- The social view counts a reply, repost or mention aimed at the seed by anyone outside the members when a post of theirs loaded alone holds it (a leaf: `ensurePost`, or one a saved file names), in its edges and so in the seed's notifications; their other edges still count for nobody. Visiting their profile (`ensureUser`) changes no count. `AuthorRecords.leafPosts` names the posts loaded alone, whichever copy of them the view shows.
- A fold carries the leaves it reads, from `hot`, the packs and the deltas it folds, into the file of the leaf author's bucket, so a device that writes while the other writer is away no longer erases what that writer collected. It leaves out only a leaf whose author is a member, or one read from a log it cannot prove live, and names a delta holding leaves folded only once a file it wrote holds them. A trim drops leaf data before any hop's, and leaf history only once every hop's windowed history is gone. This is a writer's duty within format 6, so the folder stays at 6. Builds of the reader from before leaf runs refuse a file that carries them; none of them was released.
- A transport may answer a lookup as `partial` (`ResolvedHomeserver.partial`) when a resolver it asked failed or gave no answer. The crawler uses and keeps it for 10 min instead of 6 h, written with `resolvedAt` moved back, so the user is looked up again soon but not at every sync while a relay stays down. A resolver the transport skips to keep its own pace after a refusal is no failure, or one relay rate limiting would make every answer partial.
- Fix: a fold names folded a delta whose leaf is of someone who is a member of the folding device's scope. It drops such a leaf, as the member's own runs hold what it did, and the delta was never named folded, so its writer kept sending it.
- A load skips `hot` or a delta whose bytes are those it last applied whole, and packs as before by `writtenAt`: a device reading another writer's folder opens nothing at a check of an unchanged folder. The bytes still come through `IndexFiles.read`; a transport that keeps the homeserver's `ETag` saves the download as well, as a browser does for a private file a homeserver from 0.18 on sends with `Cache-Control: private, no-cache`.
- Fix: a fold the storage refuses as full deletes, best effort and under its lock on `hot`, the packs it wrote for a layout `hot` does not name, so they no longer hold the room the user's own writes need until a later fold.

## 0.1.0

First release, lifted out of its first host with its history. The API can change in minor versions until 1.0.

- Runtime (`.`): the crawl, the merge, the memory store, the saved index, tab coordination, `IndexerTransport`.
- `./idb`: the IndexedDB store on Dexie.
- `./worker`: a store served from a worker.
- `./social`: the social domain on `pubky-social-specs` 1.0.0, with the nexus-shaped `request`, kept for compatibility.
- `./social/legacy`: the tree written before social v1.
- `./testing`: `describeIndexStoreContract`, the suite a new `IndexStore` registers to prove itself.
