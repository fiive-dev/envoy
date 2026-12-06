# PoB fixtures

Made-up builds in Path of Building's XML format, each with a `.code` beside it: the same XML as a PoB code, compressed by Python's zlib at level 9 like PoB's own export (`python3 make-codes.py`), so tests read codes that envoy's own encoder didn't write.

- `poe1-three-loadouts`: PoE1, three trees with official links, item sets paired by `{n}` tags, one skill set for all.
- `poe1-untrusted-links`: PoE1 trees whose `<URL>` is not a real official tree link, and one that is.
- `poe2-two-loadouts`: PoE2, from `research/example-poe2.xml`, plus an official-looking `<URL>` on the first tree (PoE2 has no official links, so envoy must ignore it).
