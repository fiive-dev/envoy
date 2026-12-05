# How source sites put PoE trees on their pages (PoE1 + PoE2)

Researched 2026-12-05 for a planned browser extension that spots Path of Exile passive/atlas trees on guide pages.

**Method and limits.** Direct `curl` to every site was refused by this session's egress proxy, so pages were read through a fetch tool that returns rendered text, not raw HTML or network traffic. GitHub source (pobb.in, Path of Building) was read raw. The fetch budget ran out before every check was done. Maxroll guide pages and all poe.ninja app pages could not be fetched (robots block for the fetcher, or a client error). **Anything marked _unverified_ is inference, not observation.** Script tags, JSON blobs and XHR calls were never visible, so all statements about where data lives in the DOM or network come from source code only (pobb.in, PoB), or are marked unverified.

## Summary

| Site | How the tree appears | Stages / labels | Content-script difficulty |
|---|---|---|---|
| pobb.in (PoE1+2) | Server-rendered page that embeds the full PoB code; also `/<id>/raw`, `/json`, `/xml` endpoints | PoB tree sets ("Select tree", by `Spec title`) and loadouts | **Easy**: code is in the DOM; open-source |
| pob.codes (PoE1) | JS app (`/b/<id>`, "Loading build..."); raw code at `api.pob.codes/<id>/raw` | PoB tree sets ("compact set selectors") | Medium: JS-rendered, private source; raw endpoint used by PoB |
| poe.ninja (PoE1+2) | Character pages (JS); PoB uploads at `poe.ninja/poe1|poe2/pob/<id>`, raw at `/pob/raw/<id>`; PoE2 in-game `.build` export | One tree per character snapshot; PoE2 has main + weapon sets | Medium/Hard: pages not fetchable here; raw endpoint is public |
| poedb.tw / poe2db.tw | Own tree viewer at `/passive-skill-tree/<GGG-format base64>` and `/atlas-skill-tree/`; PoB mirror at `/pob/<id>` (+`/raw`) | PoB tree sets (not seen rendered) | Easy for links (URL carries the tree); viewer is JS |
| maxroll.gg (PoE1+2) | Own planner (`/poe/planner/…`, `/poe2/planner/…`) embedded in guides; PoB at `/poe|poe2/pob/<id>`, API `/api/pob/<id>` | Planner "variants" and respec "steps" | Hard: guide pages not fetchable here; embed format unverified |
| mobalytics.gg (PoE1+2) | JS widget per "build variant"; "Path of Building Code" and PoE2 "Build Planner Export" sections | Named variants (e.g. "1-12 \| Cobra Lash"); PoE2 main/set 1/set 2 | Hard: everything JS-rendered; no plain links |
| poe-vault.com (PoE1+2) | PoE1: plain pobb.in links in text; PoE2: also a JS step-by-step tree widget per act | One PoB for all stages (PoE1); per-act widgets (PoE2) | **Easy** for pobb.in links; widget unverified |
| poeplanner.com (PoE1+2, atlas) | JS-only SPA; build is a little-endian base64 blob in the URL | Not verified | Easy to detect link; decoding needs its own format |
| pathofexile.com (PoE1) | Plain link `/passive-skill-tree/<ver>/<base64>` (also `fullscreen-…`, `ruthless`, `alternate`) | One tree per link; guides label by link text | **Easy**: tree fully in URL, documented decoder in PoB |

## Shared formats (read once, used everywhere)

**Path of Building code.** Base64url of zlib-deflated build XML. Export: `common.base64.encode(Deflate(self.build:SaveDB("code"))):gsub("+","-"):gsub("/","_")`. Import reverses it with `Inflate(...)`. Source: [ImportTab.lua L505, L632](https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding/dev/src/Classes/ImportTab.lua).

**Several trees in one build.** The XML holds `<Tree activeSpec="n">` with one `<Spec title="…" treeVersion="…" classId … nodes="…">` per tree set, and optionally a `<URL>` child holding the official tree link. PoB lists sets by title and falls back to `"Default"`. A tree set from an older version gets the prefix `[version]`. Sources: [PassiveSpec.lua L104–L110, L212–L226](https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding/dev/src/Classes/PassiveSpec.lua) and [TreeTab.lua L495–L551](https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding/dev/src/Classes/TreeTab.lua). Guide authors put stage names (e.g. "Level 30", "Act 5") in the `title`. This is how levelling stages travel in a PoB. The labels are free text, not a schema.

**Where each site serves a PoB, according to PoB itself.** `buildSites.websiteList` in [PoE1 BuildSiteTools.lua](https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding/dev/src/Modules/BuildSiteTools.lua) and [PoE2 BuildSiteTools.lua](https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/dev/src/Modules/BuildSiteTools.lua):

| Site | Page URL pattern | Raw-code download |
|---|---|---|
| Maxroll PoE1 | `maxroll.gg/poe/pob/<id>` | `maxroll.gg/poe/api/pob/<id>` |
| Maxroll PoE2 | `maxroll.gg/poe2/pob/<id>` | `maxroll.gg/poe2/api/pob/<id>` |
| pob.codes | `pob.codes/b/<id>` | `api.pob.codes/<id>/raw` |
| pobb.in (both games) | `pobb.in/<id>` | `pobb.in/pob/<id>` |
| poe.ninja PoE1 | `poe.ninja/poe1/pob/<id>` (also `/pob/<id>`) | `poe.ninja/poe1/pob/raw/<id>` |
| poe.ninja PoE2 | `poe.ninja/poe2/pob/<id>` (also `poe2.ninja`) | `poe.ninja/poe2/pob/raw/<id>` |
| poedb.tw | `poedb.tw/pob/<id>` | `poedb.tw/pob/<id>/raw` |
| poe2db.tw | `poe2db.tw/pob/<id>` | `poe2db.tw/pob/<id>/raw` |
| pastebin, rentry | (also listed in the same file) | |

An extension can match these patterns in the page's `<a href>`s and fetch the raw code, which is the same route PoB uses. Mobalytics, poe-vault and poeplanner are **not** in PoB's list.

**Official tree link (PoE1).** `https://www.pathofexile.com/passive-skill-tree/<version>/<base64url>`. Variants are `fullscreen-passive-skill-tree`, `/ruthless/`, `/ruthless-alternate/`, `/alternate/` and the legacy `poeurl.com` short links. The binary layout is big-endian: u32 version (≤6), class, ascendancy byte, node count + u16 nodes, then cluster nodes, then mastery effects. The examples and decoder are in [TreeTab.lua L779–L821](https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding/dev/src/Classes/TreeTab.lua) and [PassiveSpec.lua `DecodeURL` L498–L541](https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding/dev/src/Classes/PassiveSpec.lua). PoB also reads `poeskilltree.com/?v=…#<b64>`.

**PoE2 has no official web tree link in PoB.** PoB-PoE2's `treeVersions` entries have no `url` field ([GameVersions.lua](https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/dev/src/GameVersions.lua)). PoE2 instead has an **in-game Build Planner `.build` JSON file** read from `Documents/My Games/Path of Exile 2/BuildPlanner`. poe.ninja exports it, with toggles for "main passives and each weapon set" ([poe.ninja post](https://poe.ninja/posts/poe2-build-planner-prototype)), and mobalytics has a "Build Planner Export" section (see below). _The `.build` schema is unverified._

**Atlas trees.** PoB does not import atlas trees, so there is no shared atlas format in its code. Atlas trees appear as poeplanner's atlas page ([poeplanner.com/atlas-tree](https://poeplanner.com/atlas-tree), seen in search results only), poedb's `/us/atlas-skill-tree/` ([poedb.tw/us/](https://poedb.tw/us/) nav), maxroll's planner ("Atlas Passive Tree" supports variants, [maxroll announcement](https://maxroll.gg/poe/news/new-poeplanner-tool)), and images in maxroll articles ([atlas-passive-tree guide](https://maxroll.gg/poe/getting-started/atlas-passive-tree) shows two `assets.maxroll.gg` images and prose). _The official pathofexile.com atlas-tree URL format was not verified._

---

## pobb.in

- **Format.** An SSR'd Rust/Sycamore page (source: [Dav1dde/pasteofexile](https://github.com/Dav1dde/pasteofexile)). The page element carries the raw PoB code in an element marked `data-marker-content` and parsed build data base64-JSON in `data-data`. Hydration reads them back with `find_text(&element, "[data-marker-content]")` and `deserialize_attribute(&element, "data-data")` ([app/src/pages/paste.rs L40–L45, L115–L123](https://raw.githubusercontent.com/Dav1dde/pasteofexile/master/app/src/pages/paste.rs)). A live page fetch showed the unlabeled code string `eNrsfWlX...` near the end of the page ([pobb.in/fp7KDl--5i7W](https://pobb.in/fp7KDl--5i7W)). **No JS needed to read the code.**
- **Endpoints.** `/<id>/raw`, `/u/<name>/<id>/raw`, `/<id>/json`, `/<id>/xml` (and user variants), `/pob/<id>`, and `/oembed.json` ([worker/src/route.rs](https://raw.githubusercontent.com/Dav1dde/pasteofexile/master/worker/src/route.rs)). The README calls only the two `/raw` URLs public and asks integrations for a User-Agent identifying the app with contact info ([README](https://raw.githubusercontent.com/Dav1dde/pasteofexile/master/README.md)).
- **Stages.** When a build has more than one tree spec, there is a "Select tree" dropdown over the PoB tree specs. A "Select loadout" dropdown names each loadout by its tree spec title, falling back to the skill set title, then the item set title ([pob_tree_preview.rs `render_select`](https://raw.githubusercontent.com/Dav1dde/pasteofexile/master/app/src/components/pob_tree_preview.rs), [pob_loadout.rs `get_name`](https://raw.githubusercontent.com/Dav1dde/pasteofexile/master/app/src/components/pob_loadout.rs)). The tree itself is a client-loaded SVG with a "Level N (M passives)" label linking to the spec's official URL (PoE1 only; only `pathofexile.com` URLs are linked; `get_tree_url`).
- **PoE2.** Supported (`gv.is_poe2()` branches in the same component).
- **Login.** None for viewing. A sample page showed only a login link.
- **Robots/ToS.** robots.txt disallows `/api/`, `/pob`, login/oauth and paths ending in `raw`/`json`/`xml` ([pobb.in/robots.txt](https://pobb.in/robots.txt)). A content script reading the page the user already opened is not crawling. Fetching `/raw` from an extension is what PoB does, but it should set an identifying User-Agent as the README asks.

## pob.codes

- **Format.** A JS app. The build page showed only section headings ("Gear, Stats, Gems, Configs, Passive Tree") and "Loading build..." without JS ([pob.codes/b/DBUEx5EWUlG](https://pob.codes/b/DBUEx5EWUlG)). The raw code comes from `api.pob.codes/<id>/raw` (PoB BuildSiteTools, above). Source is private ([feedback repo README](https://raw.githubusercontent.com/AdamZ-8113/pob-codes-feedback/main/README.md)).
- **Games.** PoE1. The changelog mentions 3.29/3.30 and no PoE2 ([pob.codes/content](https://pob.codes/content)).
- **Stages.** The changelog mentions "compact set selectors on build pages" and Gem Route "floating passive tree that highlights each leveling stage". The labels were not seen. _Unverified_ that they are PoB spec titles, though likely.
- **Login.** None seen for viewing.
- **Robots/ToS.** robots.txt allows all paths for `*`, sets `Content-Signal: search=yes,ai-train=no,use=reference`, and blocks ~40 AI crawlers ([robots.txt](https://pob.codes/robots.txt)). The terms forbid abusing the site or bypassing safeguards and mention IP-hash rate limiting. They have no clause on extensions ([terms](https://pob.codes/content/terms)).

## poe.ninja (builds)

- **Format.** Character pages show "equipment, passives, skill gems and stats simulated through Path of Building" on a custom tree renderer ([launching builds post](https://poe.ninja/posts/launching-builds)). PoB uploads are viewable as a page and importable into PoB. Their raw codes are at `poe.ninja/poe1/pob/raw/<id>` and `poe.ninja/poe2/pob/raw/<id>` (PoB BuildSiteTools). PoE2 characters can export an in-game `.build` file with per-weapon-set passive toggles ([post](https://poe.ninja/posts/poe2-build-planner-prototype)).
- **Not verified.** `poe.ninja/builds` and `/sitemap.xml` returned a client error to the fetcher. `poe.ninja/poe2` returned text only. The character-page URL shape, the DOM, and whether an internal JSON API backs it were not seen.
- **Stages.** One tree per character. There is no level-staged guide content. Time Machine snapshots the meta, not one character ([dawn-of-the-hunt post](https://poe.ninja/posts/dawn-of-the-hunt)).
- **Login.** None for viewing. OAuth only to add your own character.
- **Robots.** Only `/dev/` is disallowed ([robots.txt](https://poe.ninja/robots.txt)). No ToS page was read.

## poedb.tw / poe2db.tw

- **Format.** Its own tree viewer, taking the GGG binary format in the path: `poedb.tw/passive-skill-tree/AAAABg…` (version 6, PoE1) and `poe2db.tw/passive-skill-tree/AAAABw…` (version 7, PoE2; seen in search results, [poedb search results](https://poedb.tw/us/)). The viewer page is JS-rendered: the fetch showed only nav and "Download .build" ([poedb.tw/us/passive-skill-tree/](https://poedb.tw/us/passive-skill-tree/)). There is also an atlas viewer at `/us/atlas-skill-tree/` (equally empty without JS). A PoE2 path planner is at [poe2db.tw/passive-1.0/](https://poe2db.tw/passive-1.0/).
- **PoB mirror.** `poedb.tw/pob/<id>` mirrors pobb.in/pastebin ids. `GET /pob/:id/raw` returns raw data. `POST /pob/api/gen` shares a build, and its API users are asked for an identifying User-Agent ([poedb.tw/us/pob](https://poedb.tw/us/pob)). The build page showed no tree in text ([poedb.tw/pob/eQVFNoqVZrza](https://poedb.tw/pob/eQVFNoqVZrza)).
- **Stages.** Not observed.
- **Robots.** Only `/*/marked` and `/*/markdown_history` are disallowed ([robots.txt](https://poedb.tw/robots.txt)). No ToS was found, only Privacy and Disclaimers links.
- **Caveat.** PoE2 tree links start `AAAABw` (version 7). PoB's PoE1 decoder rejects versions above 6. _The PoE2 layout was not verified._

## maxroll.gg

- **Format.** Maxroll runs its own planners: PoEPlanner (PoE1) with "variants" for passive and atlas trees, plus "steps" ([announcement](https://maxroll.gg/poe/news/new-poeplanner-tool)). PoE2Planner has "variant trees" and respec steps recorded with a "record respec" button, navigated with "Prev and Next" ([PoE2 alpha announcement](https://maxroll.gg/poe2/news/announcing-the-maxroll-poe2planner-alpha)). PoB codes are served at `maxroll.gg/poe|poe2/pob/<id>` with raw at `/api/pob/<id>` (PoB BuildSiteTools).
- **Guides.** One PoE1 levelling guide fetched as text had a "Passive Tree Progression" section in prose and an image caption. It had no planner or PoB links in the extracted text ([duelist levelling guide](https://maxroll.gg/poe/build-guides/duelist-leveling-build-guide)). **The guide embed format (iframe vs. inline widget, data source) is unverified.** Most guide pages and all PoE2 pages returned `robots_disallowed` to the fetcher.
- **Login.** Viewing guides needs no login, judging by the public guide URLs. Notes are "limited to Maxroll members" (alpha post).
- **Robots/ToS.** Their robots.txt itself was refused to the fetcher, so its rules were not read. ToS not read. **Treat as unverified. Check before shipping.**

## mobalytics.gg

- **Format.** JS-rendered guide widgets. Fetched text shows "Path of Building Code", "Passive Tree" with only counters ("main: 123 / 123", "set 1", "set 2" on PoE2; "main … ascendancy: 8 8" on PoE1), and on PoE2 a "Build Planner Export" section ("Export this build variant directly to your game") ([PoE2 Fubgun](https://mobalytics.gg/poe-2/builds/fubgun-deadeye-leveling), [PoE2 Lich](https://mobalytics.gg/poe-2/builds/plants-lich-deadrabb1t), [PoE1 Scorpius](https://mobalytics.gg/poe/builds/shadow-league-start-leveling-scorpius)). No tree links were seen. Some pages returned a client error to the fetcher.
- **Stages.** Named build variants, which guides use for levelling stages, e.g. "1-12 | Cobra Lash", "13-28 | Pconc", "29+ | Bounce Pconc" (Scorpius page). "Use the build variants above to see skill tree progression" (Fubgun page).
- **Data source.** _Unverified._ The page state/JSON was not visible. Expect to read it from rendered DOM or the app's own XHR.
- **Robots.** Allows `/` except other games' paths and locale folders ([robots.txt](https://mobalytics.gg/robots.txt)). ToS not read.

## poe-vault.com

- **PoE1.** Guides link one pobb.in build for all stages. One guide says "All versions, League Start, Mid Budget and Min Max have been rolled into one PoB", linked to `https://pobb.in/7_6IS6EVRZfT` ([SRS Necromancer PoB page](https://www.poe-vault.com/guides/balormage-summon-raging-spirits-necromancer-pob-passive-skill-tree-gem-links)). A levelling guide links `https://pobb.in/8-9u-rZYxc0a` and describes tree steps per act in prose ([Necromancer levelling](https://www.poe-vault.com/guides/necromancer-levelling-guide)). No iframes, tree images or official tree links. The stages live inside the PoB's tree sets, if anywhere.
- **PoE2.** One pobb.in link, plus per-act "step-by-step guide on how to assign your passive skill tree points" widgets (Act I, II, III, Acts I–III Cruel). These showed only "Class 0 / 123, 0 / 24, 0 / 24" without JS, so their data source is _unverified_ ([Gemling minion levelling](https://poe-vault.com/poe2/mercenary/gemling-legionnaire/minion-leveling-guide)).
- **Robots.** Disallows `/profile/*`, `/dev-tracker`, `/items` ([robots.txt](https://www.poe-vault.com/robots.txt)). ToS not read.

## poeplanner.com

- **Format.** JS-only SPA ("doesn't work properly without JavaScript enabled"), covering PoE1 and PoE2, passive and atlas trees ([home](https://poeplanner.com/)). The build lives in the URL as base64 with a **little-endian** layout: `serializationVersion: u16, buildType: u8, isPoE2: u8, treeBuild …`. Ascendancy nodes sit in a separate array, and legacy URLs look like `/?v=…#<b64>` ([PassiveSpec.lua `DecodePoePlannerURL` L394–L481](https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding/dev/src/Classes/PassiveSpec.lua); PoE2 version map at [PoE2 PassiveSpec.lua L504–L520](https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/dev/src/Classes/PassiveSpec.lua)).
- **Stages.** Not verified.
- **Robots.** `Allow: /` ([robots.txt](https://poeplanner.com/robots.txt)).

## pathofexile.com (official links in guides)

- **Format.** Plain links. The tree is entirely in the URL (format above). The tree page is an interactive client app, and the fetch returned only UI text ([passive-skill-tree](https://pathofexile.com/passive-skill-tree)).
- **Stages.** One tree per link. Guides label them by link text or heading (no example captured in this pass).
- **Robots.** Disallows `/api/`, `/search/`, account and forum-posting paths. `/passive-skill-tree` is not disallowed ([robots.txt](https://www.pathofexile.com/robots.txt)). GGG's ToS was not read.

## Implications for the extension (inference)

1. The cheapest, widest detector is a link matcher for the PoB-list patterns plus `pathofexile.com/(fullscreen-)?passive-skill-tree/`, `poeplanner.com/`, and `poedb.tw|poe2db.tw/passive-skill-tree/`. That covers poe-vault, most forum/Reddit guides and pobb.in.
2. Reading the in-page code works on pobb.in (`[data-marker-content]`). It needs no network call.
3. Stage labels come from PoB `Spec title`s (free text). The extension must parse levels out of strings like "Level 30" or "Act 5". Mobalytics and maxroll keep stages in their own variant/step models, behind JS. They need site-specific adapters, and those could not be verified here.
4. Nothing requires login to read. Fetching raw endpoints should send an identifying User-Agent (pobb.in, poedb ask for one) and respect robots where it disallows `/raw` (pobb.in).
