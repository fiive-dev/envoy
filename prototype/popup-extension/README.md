# PROTOTYPE: toolbar button and popup

Throwaway code for the map ticket "Prototype the toolbar button and popup" (fiive-dev/envoy#9). No build step, no tests.

**Question it answers:** does "find a PoB code on the page, list its stages, open them in another viewer" work end to end, and which popup layout feels right? Three layouts, switchable with the white bar at the bottom of the popup (or ← → keys):

- **A, List of stages:** every stage with small poeplanner / Official tree buttons, plus one pobb.in button per build.
- **B, One default viewer:** pick a viewer and a stage, one big button.
- **C, Stage timeline:** stage chips; the picked stage shows every viewer.

Open **State** at the bottom of the popup to see what it found.

## What it does

- Runs on pobb.in, pob.codes, poe.ninja, maxroll, mobalytics, poe-vault, poedb (and localhost for testing).
- Finds PoB codes in fields and inline page data, and links to pobb.in, pob.codes, maxroll PoB pages and poe.ninja PoB pages; fetches the code behind each link. The badge shows how many it found.
- **Official tree:** the link stored in each PoB tree spec (PoE1 only).
- **poeplanner:** `https://poeplanner.com/<official tree code>`, which poeplanner opens directly (checked 2026-12-06, PoE1 only).
- **pobb.in:** reuses a pobb.in link when the code came from one; otherwise **uploads the code to pobb.in on your click** (`POST https://pobb.in/pob/`) and opens the result. Anonymous pastes are public to anyone with the link and can't be deleted.

## Load it

**Firefox:** `about:debugging#/runtime/this-firefox` → Load Temporary Add-on… → pick `manifest.json`. It stays until Firefox restarts. If the badge never appears, open `about:addons` → the extension → Permissions and turn on site access (Firefox asks for host permissions separately in Manifest V3).

**Chrome / Edge:** `chrome://extensions` → Developer mode → Load unpacked → pick this folder.

## Known gaps

- PoE2 builds offer only pobb.in (no official PoE2 tree link; poeplanner's PoE2 format not built).
- Pages that carry only node lists (maxroll planner embeds, mobalytics variants without a PoB code) show nothing.
- Atlas trees aren't detected.
