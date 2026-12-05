# Target viewers for PoE passive and atlas trees

Research for a browser extension that opens Path of Exile trees found on guide pages in the user's preferred viewer. Gathered 2026-12-05. Nothing was uploaded, no paste was created, and no site was logged into.

How the sources were read: the open-source code of pobb.in (`Dav1dde/pasteofexile`), Path of Building Community (PoE1 and PoE2) and a PoB fork with an atlas planner, all fetched from `raw.githubusercontent.com`; the sites' own pages via a fetch tool. The sandbox could not reach pathofexile.com, poeplanner.com, poe.ninja or pobb.in directly with curl, and maxroll.gg refused automated fetches (robots), so several site behaviours below are marked **unverified**.

## Summary

| Viewer | Games | Tree kinds | Input it can take | Several trees in one link? | Needs upload or account to open? |
|---|---|---|---|---|---|
| **pobb.in** | PoE1, PoE2 | Passive only (in a PoB build) | PoB code (base64url zlib XML), POSTed to create a paste; view at `pobb.in/<id>` | Yes: every `<Spec>` in the PoB XML, picked from a "Select tree" dropdown | Upload (anonymous POST, no account). CORS only for `pob.cool`, so it must be sent from the extension's background, not a page |
| **Official pathofexile.com** | PoE1 only (no PoE2 web tree found) | Passive; atlas (atlas share format unverified) | URL with the tree code in the path: `/passive-skill-tree/<version>/<code>`, `/fullscreen-passive-skill-tree/...`, `/ruthless/`, `/alternate/` | No, one tree per URL | No, the code is in the URL |
| **poeplanner.com** | PoE1, PoE2 | Passive, atlas | Its own base64url code in the URL (little-endian, not GGG's format); `poeplanner.com/atlas-tree/<code>` for atlas. Import of official URL / PoB code: unverified | Unverified | No for opening a code; making a code needs poeplanner's own encoder |
| **poe.ninja** | PoE1, PoE2 | Passive (in PoB pastes); atlas trees on its own pages | PoB code, POSTed as `code=` to an upload endpoint; view `poe.ninja/poe1/pob/<id>`, `/poe2/pob/<id>` | Same as PoB (several specs) — viewer UI unverified | Upload (no account mentioned); atlas pages are its own data, no import found |
| **pob.codes** | PoE1 (PoE2 not mentioned) | Passive (in a PoB build), loadouts | PoB code, POSTed to `api.pob.codes/pob/plain`; view `pob.codes/b/<id>` | Yes, loadouts switch tree | Upload; rate limited by IP hash |
| **Maxroll** | PoE1, PoE2 | PoB pages: passive. Planner: passive and atlas, with variants | PoB code, POSTed as `pobCode=` to `maxroll.gg/poe/api/pob` (`/poe2/` for PoE2); view `maxroll.gg/poe/pob/<id>` | PoB page: as PoB. Planner: variants | Upload for PoB pages; planner opening from a URL code: not found |
| **Mobalytics** | PoE1, PoE2 | Planner: passive with variants; atlas trees on profiles | Planner says "Import your build with a Path of Building Code" (in its editor) | Variants | Editor, desktop only; no URL-based import found |

Bottom line for the extension: only the **official site** and **poeplanner** open a tree straight from a URL with no server call. **pobb.in, poe.ninja, pob.codes and Maxroll** all take a PoB code, which the extension would have to build (minimal PoB XML, zlib, base64url) and upload first. Only pobb.in has documented, readable source for that path. **PoE2 trees and atlas trees** have no viewer that opens them from a URL that I could verify, except poeplanner (unverified format details).

## pobb.in

Source: <https://github.com/Dav1dde/pasteofexile> (AGPL, linked from <https://pobb.in/>). The pobb.in home page says it's "a website to share your Path of Building builds online"; it has a Create form and an Import-from-pastebin form (<https://pobb.in/>).

**Creating a paste programmatically.** Two POST routes exist ([worker/src/route.rs](https://raw.githubusercontent.com/Dav1dde/pasteofexile/master/worker/src/route.rs)):

- `POST https://pobb.in/pob/` — the Path of Building endpoint. Body: the raw PoB code (plain bytes, no field name). Response: the new paste id as text. This is what PoB itself uses: `postUrl = "https://pobb.in/pob/", postFields = ""`, `codeOut = "https://pobb.in/"` in both [PoB1 BuildSiteTools.lua](https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding/dev/src/Modules/BuildSiteTools.lua) and [PoB2 BuildSiteTools.lua](https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/dev/src/Modules/BuildSiteTools.lua). So the link is `https://pobb.in/<id>`.
- `POST https://pobb.in/api/internal/paste/` — the website's own JSON endpoint (`{ content, as_user, title, custom_id, pinned, private, id }`). Marked internal; titles, custom ids and `private` only apply to logged-in user pastes ([worker/src/api.rs](https://raw.githubusercontent.com/Dav1dde/pasteofexile/master/worker/src/api.rs), `UploadRequest`/`handle_upload`).

**Documented public API** is read-only: `/:id/raw` and `/u/:username/:id/raw`, with a request to send a `User-Agent` that names the app and gives contact info ([README](https://raw.githubusercontent.com/Dav1dde/pasteofexile/master/README.md), "Public API"). Creating pastes from third-party code isn't documented as a public API; it is the PoB endpoint. Worth asking the maintainer before shipping (the README points to `#tooldev-general` on the official Discord).

**Size limit.** 75 KB anonymous, 150 KB logged in (`MAX_UPLOAD_SIZE`, [worker/src/consts.rs](https://raw.githubusercontent.com/Dav1dde/pasteofexile/master/worker/src/consts.rs)); over that: "Paste too large, please login and use the website" ([api.rs](https://raw.githubusercontent.com/Dav1dde/pasteofexile/master/worker/src/api.rs) `validate_pob`).

**CORS.** `Access-Control-Allow-Origin` is only sent for `/pob/` (GET and POST) when the Origin is `https://pob.cool`, and for `/:id/raw` when it is `https://pobarchives.com` (`CORS_POB_API`, `CORS_READ_API` in [consts.rs](https://raw.githubusercontent.com/Dav1dde/pasteofexile/master/worker/src/consts.rs); `cors()` in [worker/src/lib.rs](https://raw.githubusercontent.com/Dav1dde/pasteofexile/master/worker/src/lib.rs)). A content script on a guide page can't POST there. An extension background script / service worker with `host_permissions` for `https://pobb.in/*` can, since extension origins with host permission are not bound by CORS (browser behaviour, not checked against pobb.in). No OPTIONS preflight handler was seen in the routes, so keep the request "simple" (`text/plain` body).

**Rate limits.** No rate limiting found in the worker code read (`api.rs`, `lib.rs`, `consts.rs`, `request_context.rs`, `utils.rs`). Cloudflare-level limits may exist: **unverified**.

**Public or not.** Anonymous pastes get an id derived from the content: the first 9 bytes of the SHA-1 of the uploaded code, base64 (`hash_to_short_id` in [worker/src/utils.rs](https://raw.githubusercontent.com/Dav1dde/pasteofexile/master/worker/src/utils.rs); `PasteId::Paste(utils::hash_to_short_id(&sha1))` in `handle_pob_upload`). So the same code always gives the same link (re-uploading is idempotent), and the paste is unlisted but readable by anyone with the id. Anonymous pastes are never `private` (`to_metadata` sets `private: false`). No delete for anonymous pastes: delete needs a session matching the paste's user (`handle_delete_paste`).

**What it accepts (a "tree-only" build).** The code is URL-safe base64 of zlib-compressed XML ([pob/src/utils.rs](https://raw.githubusercontent.com/Dav1dde/pasteofexile/master/pob/src/utils.rs) `decompress`). The XML root is `<PathOfBuilding>` (PoE1) or `<PathOfBuilding2>` (PoE2) ([pob/src/serde/model.rs](https://raw.githubusercontent.com/Dav1dde/pasteofexile/master/pob/src/serde/model.rs)). Required: `<Build level className mainSocketGroup>` (ascendClassName, bandit, pantheons optional), `<Skills>`, and `<Tree activeSpec>` with `<Spec>` children. `<Items>`, `<Notes>`, `<Config>` default when missing. Each `<Spec>` takes `title`, `classId`, `ascendClassId`, `secondaryAscendClassId`, `nodes` (comma-separated ids), `masteryEffects`, `treeVersion`, and an optional `<URL>`. So a tree-only build is a minimal `Build` + empty `Skills` + one `Spec` per tree. Whether pobb.in renders such a build without errors elsewhere in the page (e.g. no stats): **untested** (no paste was created).

**Several trees.** The paste page has a "Select tree" dropdown over all specs (`render_select`, `build.pob().tree_specs()` in [app/src/components/pob_tree_preview.rs](https://raw.githubusercontent.com/Dav1dde/pasteofexile/master/app/src/components/pob_tree_preview.rs)), so leveling stages fit in one link as specs with titles. It also links "Level N (M passives)" to the spec's `<URL>` but only when that URL starts with `https://(www.)pathofexile.com`, and not for PoE2 (`get_tree_url`, `gv.is_poe2()` in the same file).

**Games.** PoE1 and PoE2 (both XML roots; `GameVersion` in [shared/src/model.rs](https://raw.githubusercontent.com/Dav1dde/pasteofexile/master/shared/src/model.rs)). **Atlas trees:** not supported; the word "atlas" doesn't appear in any of the files read, and PoB builds don't hold atlas trees.

Prior art: the PathToPobb.in extension scrapes PoB codes from Maxroll and Mobalytics pages and fills the pobb.in Create form in a tab, rather than calling the API ([README](https://raw.githubusercontent.com/wounded-deer-meliorne/PathToPobb.in/main/README.md)).

## Official pathofexile.com passive tree and atlas tree

**Passive tree URL formats (PoE1)**, from PoB's tree-link importer comments ([PoB1 TreeTab.lua](https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding/dev/src/Classes/TreeTab.lua), ~line 817):

- `https://www.pathofexile.com/passive-skill-tree/3.15.0/AAAABgMADI6-HwKSwQQHLJwtH9-wTLNfKoP3ES3r5AAA`
- `https://www.pathofexile.com/fullscreen-passive-skill-tree/3.15.0/...`
- `https://www.pathofexile.com/passive-skill-tree/ruthless/...` (no version), `/ruthless-alternate/...`, `/alternate/...`

The tree page has Normal/Ruthless and Alternate Ascendancy toggles and says players share "the link that is generated below" (<https://www.pathofexile.com/passive-skill-tree>).

**Code format** (base64url, big-endian): 4-byte version (PoB writes 6), class id, ascendancy byte (low 2 bits ascendancy, next 2 bits secondary/bloodline), node count, 2-byte node ids, then cluster-node count + ids, then mastery count + (effect, node) pairs. `EncodeURL`/`DecodeURL` in [PoB1 PassiveSpec.lua](https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding/dev/src/Classes/PassiveSpec.lua) (~lines 498–593); same layout described at <https://poedb.tw/kr/API%3APassive_Skill_Tree>. Node ids come from GGG's data export, <https://github.com/grindinggear/skilltree-export>. Max 255 nodes per URL (`nodeCount < 255`).

**Several trees:** one tree per URL.

**Atlas tree:** page at <https://www.pathofexile.com/atlas-skill-tree> and <https://www.pathofexile.com/fullscreen-atlas-skill-tree>, with game-type selector (league, Ruthless, Standard). No share link was visible in the fetched page text (<https://www.pathofexile.com/atlas-skill-tree>). A PoB fork with an atlas planner writes `https://www.pathofexile.com/fullscreen-atlas-skill-tree/<code>` with the same header layout (version 6, class and ascendancy 0, node count, node ids, then two empty sections) ([pob-atlas AtlasSpec.lua](https://raw.githubusercontent.com/redbeat1984/pob-atlas/master/src/Classes/AtlasSpec.lua), `EncodeURL`, `treeCode`). That's a third-party reading, so **unverified against GGG**. Atlas data: <https://github.com/grindinggear/atlastree-export>. PoE1 players can have three atlas trees (<https://www.pathofexile.com/forum/view-thread/3497762>, quoting the wiki), but each URL holds one.

**PoE2:** no official web passive or atlas tree viewer found. `https://www.pathofexile2.com/passive-skill-tree` returned only a JS-required shell, not confirmable either way. Supporting evidence that none exists: pobb.in hides the official-tree link for PoE2 builds ([pob_tree_preview.rs](https://raw.githubusercontent.com/Dav1dde/pasteofexile/master/app/src/components/pob_tree_preview.rs)). PoB2 still writes a "Legacy format" `https://www.pathofexile.com/passive-skill-tree/<code>` URL into each spec ([PoB2 PassiveSpec.lua](https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/dev/src/Classes/PassiveSpec.lua), ~line 304), which would open the PoE1 tree, so don't use it as a PoE2 link. GGG publishes PoE2 tree data at <https://github.com/grindinggear/poe2-skilltree-export>. PoE2's own sharing format is the in-game Build Planner `.build` file (JSON), which poe.ninja, Maxroll and Mobalytics export (<https://poe.ninja/posts/poe2-build-planner-prototype>, <https://mobalytics.gg/poe-2/guides/build-files>); it's a file in `Documents/My Games/Path of Exile 2/BuildPlanner`, not a URL.

## poeplanner.com

The site is a JavaScript app; fetches returned only its shell. Its description: "a tool to plan & share your Path of Exile & Path of Exile 2 builds", covering passive tree, atlas tree, equipment and skills (<https://poeplanner.com/>, <https://poeplanner.com/atlas-tree>). A PoE2 atlas page exists at <https://w.poeplanner.com/atlas-tree2> (seen in search results; content not readable).

**Passive URL format:** the build code is the last path segment, or after `#` in older `poeplanner.com/?v=...#<code>` links; PoB strips `/?v=...#` and decodes the rest ([PoB1 TreeTab.lua](https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding/dev/src/Classes/TreeTab.lua) ~line 810). The code is base64url, **little-endian**, a whole build, not just the tree: `serializationVersion u16, buildType u8, isPoE2 u8`, then TreeBuild (`treeSerializationVersion u16, treeVersion u16, character u8, ascendancy u8, bandit u8`, node, cluster-node, ascendancy-node, mastery and attribute-choice lists), then equipment, skills, config and gzip notes (`DecodePoePlannerURL` comment in [PoB1 PassiveSpec.lua](https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding/dev/src/Classes/PassiveSpec.lua) ~line 394; PoB2 has a PoE2 variant with its own tree-version table in [PoB2 PassiveSpec.lua](https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/dev/src/Classes/PassiveSpec.lua) ~line 504). Building such a code from an official URL means writing the encoder and keeping poeplanner's internal tree-version ids up to date. PoB only reads it.

**Atlas URL format:** `poeplanner.com/atlas-tree/<code>`, little-endian (5-byte header, u16 node count, u16 node ids), per the third-party [pob-atlas AtlasSpec.lua](https://raw.githubusercontent.com/redbeat1984/pob-atlas/master/src/Classes/AtlasSpec.lua). **Unverified**.

**Import from official URL or PoB code, loadouts:** **unverified** (no readable page or source).

**Upload/account:** a URL code needs no upload. Account needs: unverified.

## poe.ninja

PoB lists poe.ninja as an import/export site ([PoB1](https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding/dev/src/Modules/BuildSiteTools.lua), [PoB2](https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/dev/src/Modules/BuildSiteTools.lua)):

- PoE1: upload `POST https://poe.ninja/poe1/pob/api/upload` with form body `code=<PoB code>`; view `poe.ninja/poe1/pob/<id>`; raw `poe.ninja/poe1/pob/raw/<id>`.
- PoE2: upload `POST https://poe.ninja/poe2/pob/api/upload`, `code=`; view `poe.ninja/poe2/pob/<id>`; raw `poe.ninja/poe2/pob/raw/<id>`.
- PoB sets `codeOut = ""`, meaning the response is used as the link as-is (presumably the full URL; **unverified**).

The PoE2 builds launch post says a PoB link "can be either viewed as a web page ... or imported directly in Path of Building", and codes can also be pasted on an upload page (<https://poe.ninja/posts/launching-builds>). The PoE2 nav has "Share PoB Code" and "Passive Skill Tree" (<https://poe.ninja/poe2>).

**Atlas trees:** poe.ninja shows atlas trees of ladder characters at `.../atlas-trees/<league>/tree/<code>[/full]`, per the third-party [pob-atlas AtlasSpec.lua](https://raw.githubusercontent.com/redbeat1984/pob-atlas/master/src/Classes/AtlasSpec.lua) comment. **Unverified**, and no way to open a user-supplied atlas tree was found.

**CORS, rate limits, retention, public/private:** **unverified**; <https://poe.ninja/docs> could not be fetched.

## pob.codes

"Provides a detailed view of Path of Exile builds, exported from Path of Building" (<https://pob.codes/>). PoB lists it for PoE1 only (absent from PoB2's list): upload `POST https://api.pob.codes/pob/plain` with the raw code as body; view `https://pob.codes/b/<id>`; raw `api.pob.codes/<id>/raw` ([PoB1 BuildSiteTools.lua](https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding/dev/src/Modules/BuildSiteTools.lua)). Its changelog mentions "a Path of Building-compatible upload endpoint" (May 2026), an interactive passive tree, a tree comparison overlay, and loadout switching (<https://pob.codes/content>). It also has a browser PoB at <https://pob.codes/browserpob/>; whether that takes a code in the URL is unverified. Its terms say it keeps IP-address hashes "solely for rate limiting and abuse prevention" (<https://pob.codes/content/terms>); numbers not given. PoE2 and atlas: not mentioned. Public/private: not stated. CORS: unverified.

## Maxroll planner

**PoB pages:** upload `POST https://maxroll.gg/poe/api/pob` with form body `pobCode=<code>`; link `https://maxroll.gg/poe/pob/<id>`; raw `maxroll.gg/poe/api/pob/<id>`. PoE2: the same under `/poe2/` ([PoB1](https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding/dev/src/Modules/BuildSiteTools.lua), [PoB2](https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/dev/src/Modules/BuildSiteTools.lua) BuildSiteTools.lua).

**Planner:** the PoE1 planner has "PoB import / export support", passive tree variants, an Atlas Passive Tree that "supports multiple variants", and character import after linking a PoE account (<https://maxroll.gg/poe/news/new-poeplanner-tool>). Whether the planner opens a tree from a URL or code without an account, and the planner URL format: **unverified**. maxroll.gg refused the automated fetch of <https://maxroll.gg/poe2/news/poe2planner-build-file-import-added-passive-tree-export-improved>. A third-party converter reads Maxroll PoE2 guides from the page's embedded `window.__remixContext` ([guide2pob README](https://raw.githubusercontent.com/maxrenke/guide2pob/main/README.md)), which suggests guide data is readable from the page for a content script.

## Mobalytics planner

The PoE1 build planner offers "Import your build with a Path of Building Code" and "Build Variants", and editing is "available on desktop devices" (<https://mobalytics.gg/poe/planner/builds>). No URL format that opens a tree or code was found, so it looks like an in-editor paste only. Account needs: not stated. PoE2 guides offer in-game `.build` files, sometimes several per guide for progression steps (<https://mobalytics.gg/poe-2/guides/build-files>). Atlas trees appear on profile pages such as `mobalytics.gg/poe-2/profile/<user>/atlas-trees/<slug>` (search result, page could not be fetched). Mobalytics guide pages embed the full build in `window.__PRELOADED_STATE__` ([guide2pob README](https://raw.githubusercontent.com/maxrenke/guide2pob/main/README.md)), and build pages carry a pobb.in link ([PathToPobb.in README](https://raw.githubusercontent.com/wounded-deer-meliorne/PathToPobb.in/main/README.md)). Both useful as **sources** of trees, not targets.

## Not verified / open questions

- The official atlas tree share URL format, and whether any PoE2 official web tree exists.
- poeplanner: whether it imports official URLs or PoB codes, loadouts, and its PoE2 passive URL path.
- poe.ninja: upload response format, CORS, rate limits, atlas tree URL format.
- Maxroll and Mobalytics planners: whether either opens a tree from a URL.
- pobb.in: Cloudflare-level rate limits; whether a minimal tree-only build renders cleanly; maintainer's view on third-party uploads to `/pob/`.
