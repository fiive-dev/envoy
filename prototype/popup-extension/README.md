# PROTOTYPE: toolbar button and popup

Throwaway code for the map ticket "Prototype the toolbar button and popup" (fiive-dev/envoy#9). No build step, no tests.

**Question it answers:** does "find a PoB code on the page, list its stages, open them in another viewer" work end to end? fiive picked layout B (pick a viewer and a stage, one big button) on 2026-12-05; the other two layouts are in the git history.

Open **State** at the bottom of the popup to see what it found.

## What it does

- Runs on pobb.in, pob.codes, poe.ninja, maxroll, mobalytics, poe-vault, poedb (and localhost for testing).
- Finds PoB codes in fields and inline page data, and links to pobb.in, pob.codes, maxroll PoB pages and poe.ninja PoB pages; fetches the code behind each link. The badge shows how many it found.
- **One stage, from a link (PoE1):** official tree (the link stored in each PoB tree spec), poeplanner (`poeplanner.com/<code>`) and poedb (`poedb.tw/us/passive-skill-tree/<code>`).
- **Whole build, by upload:** pobb.in, pob.codes (PoE1), poe.ninja, maxroll and poedb's build page (PoE1). Each **uploads only on your click**, the way Path of Building's own exporter does (`src/Modules/BuildSiteTools.lua`), and reuses the site's link when the code came from that site. Uploaded pages are public to anyone with the link. Only pobb.in's upload has been tried live; the others were tested against stubbed replies.
- The viewer you pick is remembered for next time.

## maxroll guides without a PoB code (trees only)

Guide embeds (`data-poe2-profile`, `data-poe-profile`) and planner pages point at a maxroll planner build, read from `planners.maxroll.gg/profiles/load/<game>/<id>`. `maxroll.js` replays each passive variant's history into one PoB tree set titled "Profile · Variant {n}", with PoE2 attribute choices and weapon-set nodes, and the guide's active profile opening first. Gear and skills aren't translated yet. PoE1 masteries are left out (maxroll stores an index that needs tree data). Not yet confirmed to load in Path of Building.

## Load it

**Firefox:** `about:debugging#/runtime/this-firefox` → Load Temporary Add-on… → pick `manifest.json`. It stays until Firefox restarts. If the badge never appears, open `about:addons` → the extension → Permissions and turn on site access (Firefox asks for host permissions separately in Manifest V3).

**Chrome / Edge:** `chrome://extensions` → Developer mode → Load unpacked → pick this folder.

## Known gaps

- PoE2 builds offer only pobb.in (no official PoE2 tree link; poeplanner's PoE2 format not built).
- Pages that carry only node lists (maxroll planner embeds, mobalytics variants without a PoB code) show nothing.
- Atlas trees aren't detected.
