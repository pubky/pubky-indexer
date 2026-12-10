# Changelog

## 0.1.0

First release, lifted out of its first host with its history. The API can change in minor versions until 1.0.

- Runtime (`.`): the crawl, the merge, the memory store, the saved index, tab coordination, `IndexerTransport`.
- `./idb`: the IndexedDB store on Dexie.
- `./worker`: a store served from a worker.
- `./social`: the social domain on `pubky-social-specs` 1.0.0, with the nexus-shaped `request`, kept for compatibility.
- `./social/legacy`: the tree written before social v1.
- `./testing`: `describeIndexStoreContract`, the suite a new `IndexStore` registers to prove itself.
