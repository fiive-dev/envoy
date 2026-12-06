# PROTOTYPE: toolbar button and popup

Throwaway code for the map ticket "Prototype the toolbar button and popup" (fiive-dev/envoy#9). No build step, no tests.

**Question it answers:** does "find a PoB code on the page, list its loadouts, open them in another viewer" work end to end? fiive picked layout B (pick a viewer and a loadout, one big button) on 2026-12-05; the other two layouts are in the git history.

Open **State** at the bottom of the popup to see what it found.

## What it does

- Runs on pobb.in, pob.codes, poe.ninja, maxroll, mobalytics, poe-vault, poedb (and localhost for testing).
- Finds PoB codes in fields and inline page data, and links to pobb.in, pob.codes, maxroll PoB pages and poe.ninja PoB pages; fetches the code behind each link. The badge shows how many it found.
- **One loadout, from a link (PoE1):** official tree (the link stored in each PoB tree spec), poeplanner (`poeplanner.com/<code>`) and poedb (`poedb.tw/us/passive-skill-tree/<code>`).
- **Whole build, by upload:** pobb.in, pob.codes (PoE1), poe.ninja, maxroll and poedb's build page (PoE1). Each **uploads only on your click**, the way Path of Building's own exporter does (`src/Modules/BuildSiteTools.lua`), and reuses the site's link when the code came from that site. Uploaded pages are public to anyone with the link. Only pobb.in's upload has been tried live; the others were tested against stubbed replies.
- The viewer you pick is remembered for next time.

## maxroll guides without a PoB code

Guide embeds (`data-poe2-profile`, `data-poe-profile`) and planner pages point at a maxroll planner build, read from `planners.maxroll.gg/profiles/load/<game>/<id>`.

- **PoE2: trees, gear and skills** (`toPobBuild`, envoy#18). Each profile's trees, gear sets and skill steps are paired into loadouts (envoy#15): the longest list names them, the others pair by name, shared words, then position, else the active one. Uniques come from PoB's unique data with the guide's rolls and variant; rares and magic items are the base plus every matched mod with the guide's values; runes, soul cores, jewels (socketed in the tree), flasks, charms and anoints are included. Anything not matched still uploads and is listed in the build's Notes and in the popup (envoy#17).
- **PoE1, or if the PoE2 build fails: trees only** (`toPobXml`, envoy#16). Each passive variant becomes one tree set. PoE1 masteries are left out (maxroll stores an index that needs tree data).

Game data is bundled as `data/poe2.json` (1.4 MB), built by `prototype/tools/build-poe2-data.mjs` from a Path of Building PoE2 checkout plus RePoE's PoE2 `base_items.json` and `uniques.json`; rebuild it after each game patch. Item data (c) Grinding Gear Games.

## Load it

**Firefox:** `about:debugging#/runtime/this-firefox` → Load Temporary Add-on… → pick `manifest.json`. It stays until Firefox restarts. If the badge never appears, open `about:addons` → the extension → Permissions and turn on site access (Firefox asks for host permissions separately in Manifest V3).

**Chrome / Edge:** `chrome://extensions` → Developer mode → Load unpacked → pick this folder.

## Known gaps

- PoE2 builds offer only pobb.in (no official PoE2 tree link; poeplanner's PoE2 format not built).
- Pages that carry only node lists (maxroll planner embeds, mobalytics variants without a PoB code) show nothing.
- Atlas trees aren't detected.

## Permissions and data (after the cross-browser review, 0.0.11)

- Permissions: `activeTab` and `storage` only (no `tabs`). Content scripts run only on the listed guide sites, on maxroll's and mobalytics' PoE paths. `localhost` and `127.0.0.1` are there for the test page and must not ship in a release.
- Firefox data declaration: `websiteContent` and `browsingActivity`, because an upload sends the build and (with the credit line on) the guide page's address to the viewer. Uploads happen only on a click.
- The credit line holds only the page's origin and path, never its query string or fragment, and can be switched off in the popup.
- A build code is untrusted: the "Official tree" link opens only https links on pathofexile.com's tree page, and an upload reply that links to another site is refused.
- Settings (viewer, credit) live in `storage.local`.
