# Guide pages inspected in a real browser

Inspected 2026-12-06 in a real desktop browser (Claude's built-in browser), by running read-only scripts on each page. Nothing was uploaded, logged into or saved. This fills the gaps in `source-sites.md`, where the cloud fetcher couldn't render these pages.

## Summary: what a content script can reliably find

| Source page | What's there | Translation layer needed | Effort |
|---|---|---|---|
| pobb.in paste (`pobb.in/<id>`) | Full PoB code in `textarea[data-marker-content]` (server HTML) | None | Easy |
| maxroll PoB page (`maxroll.gg/poe/pob/<id>`, `/poe2/pob/<id>`) | Full PoB code in a `textarea` (server HTML); also `GET /poe/api/pob/<id>` returns it as `text/plain` | None | Easy |
| pob.codes (`pob.codes/b/<id>`) | Not in the HTML; `GET https://api.pob.codes/<id>/raw` returns the code (200 from the page) | One fetch | Easy |
| poe.ninja character page | Full PoB code in `input[aria-label="Import code for Path of Building"]`; also a `pob://poeninja/...` link | None (one tree: the character's) | Easy |
| poe-vault guide | Plain `pobb.in/<id>` links | Recognise link, fetch the pobb.in page | Easy |
| Any page linking pobb.in, pob.codes, maxroll PoB or poe.ninja PoB | The link | Recognise link, fetch the code from that site | Easy |
| mobalytics PoE1 guide | `window.__PRELOADED_STATE__.poeState.apollo.graphqlV2.queries[n].state.data[0].game.documents.userGeneratedDocumentBySlug.data.data.pobCode`: a PoB code **or** a pobb.in link. Plus `buildVariants.values[]` with `passiveTree.mainTree.selectedSlugs` (`"node-65875"`, GGG node ids), ascendancy, masteries, jewels; variant titles in `content[].data.childrenVariants[].title` | None when `pobCode` is set; else build a tree from node ids | Easy / Medium |
| mobalytics PoE2 guide | Same path under `poe2State`; `pobCode` was `null`. Six variants titled "lvl 1-14", "lvl 15-27", … each with `mainTree`, `ascendancyTree`, `set1Tree`, `set2Tree` (weapon sets) node slugs | Build a PoE2 PoB code from node ids (needs PoE2 tree data) | Hard |
| maxroll guide with planner embeds | `<div class="poe-embed" data-poe-profile="6o6e0d4i" data-poe-id="9" data-poe-type="passives">`; profile JSON at `GET https://planners.maxroll.gg/profiles/load/poe/<profile>` (no login). `data` is a JSON string: `embeds[]`; a `passives` embed has `charClass`, `variants[]` of `{name, version, history:[{add:[ids], remove:[ids]}], masteries, jewels, tattoos, notes}`; `ascendancy` embeds have `ascendancy`, `version`, `steps:[[ids]…]` | Replay node history into node lists, map class names, then build official links or a PoB code | Medium |
| poeplanner | JS app; tree in its own URL code | Decode its format (unverified) | Medium |

PoB codes are recognisable on their own: base64url of zlib data, so they start `eN` and run to thousands of characters (13,084 and 12,208 here). A regex like `eN[A-Za-z0-9_-]{300,}` found every code on these pages and nothing else.

## Targets

- **Official tree link (PoE1):** free. Every `<Spec>` in a PoB code carries its own `<URL>`.
- **pobb.in:** upload the code (see the upload inventory ticket).
- **poeplanner:** its Import/Export tab imports "From an URL" (official tree link), "From a Minified Code" and "From Path of Building" (a paste URL), and exports a share link and an official tree link. So poeplanner can be reached without writing its format, by handing it an official link or a pobb.in link; whether that can be done from a URL alone (no form) is unverified.
- **Path of Building desktop:** poe.ninja links `pob://poeninja/overview/code?...`, so PoB registers a `pob://` handler. Which site ids it accepts (e.g. pobb.in) is unverified; see `BuildSiteTools.lua`.

## Not checked

- Atlas trees on any source page (poe.ninja has an Atlas Trees section; maxroll's planner has atlas embeds).
- maxroll PoE2 guides and poedb pages.
- poeplanner from a URL alone.
