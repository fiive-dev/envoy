# Maxroll planner build format (PoE1 and PoE2)

Researched 2026-12-06 for a browser extension that turns maxroll.gg planner builds into Path of Building (PoB) codes.

## Access note

From this container, the proxy blocks `planners.maxroll.gg`, `maxroll.gg` and `assets-ng.maxroll.gg` (`CONNECT tunnel failed, response 403`). I could not download the raw JSON or maxroll's JS bundles. Instead I used:

- **WebFetch** on both sample profiles. This fetched the JSON on a remote host but only returned summaries and quotes under 125 characters. It also cut the page off at about 80,000 characters, so the `data.items` map, which comes after `profiles`, was never visible.
- **GGG's tree export** and **PoB's own data** (`raw.githubusercontent.com`), to check what the ids mean.
- **Five open-source projects** that already read maxroll planners (listed under Sources). These are secondary sources.

How each claim was checked:

- **[seen]**: seen in the sample JSON through WebFetch.
- **[checked]**: checked against GGG or PoB data.
- **[2nd-hand]**: taken from third-party code that parses maxroll. Not checked against a live payload.
- **[unverified]**: my inference.

## Summary

- **Endpoint.** `GET https://planners.maxroll.gg/profiles/load/<poe|poe2>/<id>` and `GET https://planners.maxroll.gg/profiles/<poe|poe2>/<id>` both return the profile. Four of the parsers use the second, shorter form. The response is a wrapper object whose `data` field is a JSON string. Parsing it gives `{ profiles[], items{}, embeds[], globalNotes, pobLinks?, ... }`.
- **PoE2.** One planner document holds several **profiles**, which are the guide's stages ("Campaign", "Early Mapping"). Each profile holds `equipment`, `skills`, `passives`, `atlas` and `genesis`. Equipment, passives and atlas each have `variants[]` plus an `active` index. Skills have `steps[]`.
- **PoE1.** Two shapes exist. Full planners use the same `profiles[]` shape, plus `mercenary`, `pantheon` and `bandits` [seen]. "Embed" documents, such as the duelist leveling sample, have an empty `profiles` and instead a `data.embeds[]` list of standalone widgets: `skills`, `passives` and `ascendancy`, each with a numeric `id` [seen].
- **Passive node ids are GGG's skill hashes.** Every sample id resolved to the right node in GGG's `skilltree-export` for PoE1 and in PoB2's `TreeData/0_5/tree.json` for PoE2 [checked]. `history` is the order nodes were taken. Each entry is a bare node id, `{add:[...], remove:[...]}` or, in PoE2, `{id, set}`. Replay the entries to get the final allocation.
- **Items** live once in `data.items`, keyed by a numeric id. Equipment variants map slot names to those ids. An item has `base` (a GGG metadata path), `rarity`, `unique`, `ilvl`, `quality`, `flags` (bit 1 = corrupted), `sockets`, and mods stored as **ids plus numbers, with no display text** [2nd-hand]. The mod block's layout seems to differ between the games (see the Items section).
- **Gems.** In PoE2, a gem `id` is GGG's metadata path, which equals PoB2's `gameId` [checked]. In PoE1, the ids are short, like `SpectralThrow` and `SupportChanceToBleed`, which match PoB1's `grantedEffectId` [seen, checked for 3 gems].
- **Ascendancy.** In PoE2 it is GGG's internal id: `Mercenary1` is Tactician, `Mercenary3` is Gemling Legionnaire. It matches PoB2's `ascendancies[].internalId` [checked].
- **PoB export.** Maxroll does not export PoE2 planners to PoB.
  - **PoE1:** maxroll says the PoE1 planner has "PoB import / export support". PoE1 planners can also carry author-attached `pobLinks`. Those point at `maxroll.gg/poe/pob/<id>`, and `GET https://maxroll.gg/poe/api/pob/<id>` returns a ready PoB code (taken from PoB's own `BuildSiteTools.lua`) [checked in PoB source].
  - **PoE2:** maxroll hosts PoB2 codes at `/poe2/pob/<id>` and `/poe2/api/pob/<id>` [checked in PoB2 source], but planners carry no PoB link [2nd-hand]. In maxroll's own words, loading a PoB code into the PoE2 planner is "in the future".
  - **What this means for the extension:** for PoE1, reuse `pobLinks`, or a `/poe/pob/` link in the guide, when there is one, and translate only when there isn't. For PoE2, you must translate. I could not confirm whether the PoE1 planner builds PoB codes in client-side code: the bundles were unreachable.
- **Prior art.** `wellrcosta/PathOfBuildingResking` `reskin/maxroll.lua` already turns a PoE2 planner into PoB2 XML: specs, item sets, skill sets and notes per profile. It is the closest model for the extension.

## Fetching

| Way | Returns | Status |
|---|---|---|
| `GET planners.maxroll.gg/profiles/load/<game>/<id>` | profile wrapper | [seen] via WebFetch |
| `GET planners.maxroll.gg/profiles/<game>/<id>` | the same wrapper | [seen] via WebFetch; used by pob-redux, UPOE-Trade, GemRecommender, lama, cheatsheet-monster |
| Planner page `maxroll.gg/poe2/planner/<id>` HTML | `window.__remixContext` → `state.loaderData["poe2-planner-by-id"].profile` (the same wrapper, `data` still a string) | [2nd-hand] reskin |
| Guide page HTML | `window.__remixContext` → `state.loaderData["branch-posts"].post.gutenbergBlock[i].plannerProfile` (the full profile is inlined in the guide page) | [2nd-hand] reskin. A content script on a guide may need no extra request. |
| `GET maxroll.gg/<poe\|poe2>/api/pob/<id>` | raw PoB code (base64 deflate) | [checked] PoB `BuildSiteTools.lua` |

One project (cheatsheet-monster) says the profile endpoint's CORS headers allowed its site. An extension with host permissions doesn't depend on that [unverified].

## Wrapper (response object)

These top-level fields were [seen] on the PoE1 sample `6o6e0d4i`. The PoE2 sample showed `id`, `date`, `name`, `class` and `data`; the rest was cut off.

```json
{
  "id": "6o6e0d4i",
  "date": "2026-07-24 18:09:16",
  "name": "SSF Sunder Duelist League Starter Leveling Guide",
  "class": "StrDex",
  "data": "{\"embeds\":[...],\"activeEmbed\":4}",
  "userId": 0, "user": { "id": 0, "username": "…", "active": 3 },
  "public": false, "shared": false, "folder": 0,
  "game": "poe",
  "type": "embed",
  "season": "", "tags": null,
  "accessed": 1789601733, "average_rating": 0, "total_ratings": 0,
  "profiles": [], "items": {}, "globalNotes": {},
  "activeEmbed": 4, "activeProfile": -1
}
```

I replaced the author's real user id and name above.

- **`game`** is `poe` or `poe2`. If it is missing, `data.profiles` usually means a full planner, which is the only shape PoE2 has; that is how cheatsheet-monster decides.
- **`type`** was `"embed"` for the PoE1 guide-embed document. Full planners presumably have another value [unverified].
- **`class`** is the planner's class:
  - PoE1 uses attribute names: `Str`, `Dex`, `Int`, `StrDex`, `StrInt`, `DexInt`, `StrDexInt`. They map to Marauder, Ranger, Witch, Duelist, Templar, Shadow and Scion.
  - PoE2 uses GGG character ids, such as `StrDexFourb` for Mercenary [seen]. Translate the class from `ascendancy` instead.

## `data` (parsed)

| Key | Meaning | Status |
|---|---|---|
| `profiles[]` | build stages (full planners) | [seen] |
| `items{}` | `"<n>": item`, shared by every profile, variant and jewel socket | [2nd-hand] reskin, UPOE-Trade |
| `embeds[]` | standalone widgets (PoE1 embed documents); `[]` in PoE2 | [seen] |
| `activeEmbed` | index into embeds | [seen] |
| `globalNotes` | `{intro, summary, faqs, changelog, …}` as Lexical rich text (`root.children[]`, nodes of type `text`, `paragraph`, `heading`, `listitem`, `linebreak`, `embed`) | [2nd-hand] |
| `pobLinks[]` | PoE1 only: `{name, link}`. `link` is a full PoB-site URL or a bare maxroll pob id. | [2nd-hand] pob-redux, reskin |

## `profiles[]`

```json
{
  "id": "82xaiRDE",
  "name": "Campaign",
  "class": "StrDexFourb",
  "ascendancy": "Mercenary1",
  "version": 404,
  "level": 100,
  "hidden": false,
  "equipment": { "active": 0, "variants": [ … ] },
  "skills":    { "steps": [ … ] },
  "passives":  { "active": 0, "variants": [ … ] },
  "atlas":     { "active": 0, "variants": [] },
  "genesis":   { "active": 0, "variants": [] },
  "widgetNotes": { "skills": {…}, "passives": {…}, "ascendancy": {…}, "equipment": {…}, "skillPriority": {…}, "skillRotations": {…} },
  "buildMetadata": { "minLevel": 1 },
  "skillPriorities": { "active": [{ "text": "Clear", "gems": [...] }], "spirit": [...], "support": [...] },
  "skillRotations": …,
  "questMods": …
}
```

This is PoE2 sample `nwgl0t0i`, profile 1, trimmed [seen], except `hidden`, which is [2nd-hand]: reskin skips hidden profiles.

- **`version`** is the PoE2 game patch: 404 is 0.4.x. PoE1 uses 3290 for 3.29 [seen on `a89ts0q6`]. Use it to pick the PoB tree version [unverified mapping].
- **`level`** is the target level (93 or 100 in the sample). The profile's name usually carries the level range instead.
- **`ascendancy`:**
  - PoE2 uses GGG's internal id, `<Class><n>` [checked]. Examples: `Mercenary3` is Gemling Legionnaire, `Witch3b` is Abyssal Lich, `Druid2` is Shaman.
  - PoE1 full planners use the display name, such as `"Juggernaut"` [seen].
- **PoE1 full-planner extras:** `mercenary`, `pantheon`, `bandits` (`"eramir"`) [seen].

## Passives

### PoE2 variant [seen]

```json
{
  "name": "Campaign (1-52)",
  "history": [59915, 7741, 2455, 48588, 13081, 44605, 8092, 59028, 41210, 43578, 49657, 63526, 28370, 14997, 47856],
  "masteries": {},
  "jewels": {},
  "attributes": { "7741": 2, "59915": 2 },
  "notes": []
}
```

A later variant from profile 2 ("Level 52 Swap") edits an earlier allocation:

```json
"history": [ …, {"remove":[38779,44605,44836,8092,41210,43578,59028,2455,13081,48588]}, …, {"id":59661,"set":1}, … ]
```

- **Node ids** are GGG passive hashes [checked]. For example, 7741 is an Attribute node and 59661 is "Faster Ignites and Flammability Magnitude".
- **`history`** is replayed in order:
  - A bare number adds that node.
  - `{add:[…]}` adds nodes.
  - `{remove:[…]}` removes nodes.
  - `{id, set}` probably assigns the node to weapon set 1 or 2, which PoB2 models as weapon-set passives [unverified; no parser handles it].
  - The order is the order the guide takes the nodes. Reskin's translator puts the bare ids straight into PoB `nodes` and ignores `remove`, which is a bug to avoid. cheatsheet-monster replays add and remove.
- **`attributes`** maps a node id to `0` (Str), `1` (Dex) or `2` (Int) for Attribute nodes [2nd-hand, both reskin and cheatsheet-monster]. This maps to PoB2's `<Overrides><AttributeOverride strNodes dexNodes intNodes>`. It holds only nodes the author set by hand. It is **not trimmed on respec**, and an unset node uses maxroll's default, which the profile doesn't record [2nd-hand]. The tree's attribute `options` list Str, Dex, Int in that order [checked], so 0/1/2 is plausible.
- **`jewels`** maps a socket node id to an item id in `data.items`. In PoB this becomes `<Socket nodeId itemId>`.
- The PoE2 history includes ascendancy nodes. There is no separate ascendancy embed [unverified; PoE1 embeds keep them separate].

### PoE1 variant [seen]

```json
{
  "name": "Standard",
  "version": 326,
  "history": [
    { "add": [47389] }, { "add": [39725] },
    { "add": [5237, 6363, 30030, 29543, 42637, 26096, 28039], "remove": [34666, 43412] }
  ],
  "masteries": { "2841": 5, "8556": 1, "24224": 3 },
  "jewels": { "26196": 79 },
  "tattoos": {},
  "notes": []
}
```

- **Node ids** are GGG skill hashes [checked]. In `skilltree-export`, 47389 is Physical Attack Damage and Life, 2841 is Mana Mastery, and 26196 is Basic Jewel Socket.
- **`masteries`** maps a mastery node to a position in that node's `masteryEffects` list. It is not the effect id [2nd-hand cheatsheet-monster]. The values 1, 3 and 5 against 6-effect lists fit that. It is 0-based [unverified]. PoB wants `masteryEffects="{node,effectId}"`, so map through the tree's `masteryEffects[index].effect`. Masteries dropped by a respec stay in the map; keep only taken nodes.
- **`version`** on the variant is the tree version: 326 and 3290 were both seen.
- **`tattoos`**: format not seen (always empty).

### PoE1 ascendancy embed [seen]

```json
{ "type": "ascendancy", "id": 3, "name": "Ascendancy 1", "version": 3290, "ascendancy": "Slayer",
  "steps": [[20954, 38180], [20954, 38180, 42293, 62817], …] }
```

Each step is the cumulative allocation, so the last step is the final one. 20954 and 38180 are Slayer nodes in GGG's tree [checked].

## Equipment

### Variant [seen; PoE2]

```json
{
  "id": "BCQHj0jl", "name": "Campaign",
  "items": { "Weapon": 15, "BodyArmour": 16, "Boots": 17, "Ring": 18, "Ring2": 19, "Gloves": 20,
             "Belt": 21, "Helm": 22, "Amulet": 23, "Flask1": 24, "Flask2": 25, "Charm1": 26, "Weapon2": 42 },
  "slotMetadata": { … },
  "priority": { "Amulet": { "required": [{ "id": "pseudo.pseudo_total_resistance", "rank": 0, "value": 20 }], "optional": [ … ] } }
}
```

- **`priority`** holds trade-style stat ids for "what to look for". The ids are trade-site stat ids such as `pseudo.pseudo_total_resistance` and `base_maximum_life`. These are not item mods.
- **Slot to PoB slot** (from reskin, [2nd-hand]):

  | Maxroll | PoB |
  |---|---|
  | `Weapon`, `Offhand` | Weapon 1, Weapon 2 |
  | `Weapon2`, `Offhand2` | Weapon 1 Swap, Weapon 2 Swap |
  | `Helm` | Helmet |
  | `BodyArmour` | Body Armour |
  | `Ring`, `Ring2`, `Ring3` | Ring 1, Ring 2, Ring 3 |
  | `Flask1`–`Flask2`, `Charm1`–`Charm3` | the same |
  | `Gloves`, `Boots`, `Belt`, `Amulet` | the same |

  The widget's CSS uses `Helmet`, `Weapon1` and `Shield` as aliases.

### Item (`data.items["<n>"]`) [2nd-hand, not seen]

The common fields:

- **`base`** is a GGG metadata path, such as `Metadata/Items/Armours/…`. Translate it to a base name with game data: maxroll's `assets-ng.maxroll.gg/poeplanner/game/data.min.json` (45 MB, PoE1, has `items`, `mods`, `translations`, `gems`) or RePoE / PoB bases.
- **`rarity`** is `normal`, `magic`, `rare`, `unique` or `relic`, in lowercase.
- **`name`**: rares carry a placeholder label, so use it only for uniques.
- **`unique`** is the unique's id, such as `UniqueWand22`, also used as `data-poe-id` in guide text.
- **`ilvl`**, **`quality`**.
- **`flags`**: bit 1 means corrupted.
- **`properties`**: `{armour, evasion, energy_shield}` (PoE1).

The two games differ in where they put mods and what sockets hold:

| | PoE1 (UPOE-Trade parser) | PoE2 (reskin translator) |
|---|---|---|
| Mods key | `stats.{implicit, explicit, crafted, fractured, enchant}` | `mods.{implicit, explicit, enchant}` |
| Mod format | `{ "<statId>": number }`, for example `"base_maximum_life": 90`. Text comes from the stat translations. | `{ "<modId>": { "<statKey>": number, … } }`. `modId` matches PoB2's `data.itemMods` keys. Rolls fill the mod's `(a-b)` ranges. |
| Anoint | not described | `mods.enchant.GrantedPassive.mod_granted_passive_hash` = the tree node, which becomes "Allocates <name>" |
| Sockets | `[{ "color": "red"\|"green"\|"blue"\|"white"\|"abyss", "link": bool }]` | an array of rune or soul-core **base metadata paths** (one per socket) |

The PoE1/PoE2 split could also be the two projects describing different item kinds. Check this against a real payload before building.

**Uniques:** use the `unique` id to find the item in PoB's unique DB and take its text there. Don't rebuild uniques from mods.

## Skills

### PoE2 [seen]

```json
"skills": { "steps": [
  { "name": "Act 1", "buildMetadata": { "minLevel": 1 },
    "skills": [
      { "gems": [
          { "id": "Metadata/Items/Gem/SkillGemExplosiveGrenade", "level": 20, "quality": 0, "corrupted": false },
          { "id": "Metadata/Items/Gems/SupportGemScattershot", "level": 20, "quality": 0, "corrupted": false },
          { "id": "Metadata/Items/Gems/SupportGemMagnifiedEffect", "level": 20, "quality": 0, "corrupted": false } ] },
      { "weaponSet": 2, "gems": [ … ] } ] } ] }
```

- The first gem is the active skill and the rest are its supports [2nd-hand GemRecommender].
- **`id`** equals PoB2's `gameId`, including GGG's irregular `Gem/` vs `Gems/` paths. PoB2 has `gameId = "Metadata/Items/Gem/SkillGemExplosiveGrenade"` [checked]. Look gems up with `data.gemsByGameId[id]`.
- **`weaponSet`** (1 or 2) is optional per group.
- **`buildMetadata.minLevel`** is the step's starting level.
- There is no `enabled`, `count` or `slot` field on groups or gems.
- **Reskin's translator** emits only the **last step** of each profile as the PoB skill set. A leveling translation may want one PoB skill set per step.

### PoE1 [seen]

```json
{ "type": "skills", "id": 1, "name": "Skills 1",
  "steps": [ { "name": "Level 1 - 12",
    "skills": [ { "type": 0, "gems": [
      { "id": "SpectralThrow", "level": 20, "quality": 20, "corrupted": false },
      { "id": "SupportChanceToBleed", "level": 20, "quality": 20, "corrupted": false },
      { "id": "SupportVolley", "level": 20, "quality": 20, "corrupted": false } ] } ] } ] }
```

- **`id`** matches PoB1's `grantedEffectId`. `SupportChanceToBleed` is PoB's `grantedEffectId`, while its `variantId` is `SupportChancetoBleed` [checked for 3 gems]. Alt-quality gems use `…AltX` and `…AltY` ids [2nd-hand].
- **`type`** is always 0 in the sample. Its meaning is unknown, possibly the socket-group kind [unverified].
- The guide sets every gem to level 20 even for Act 1, so level and quality describe the target gem, not a level-appropriate one.

## Guide embeds

- **PoE2:**
  - `data-poe2-profile="<planner id>"` names the planner document [2nd-hand lama, poe2-build-tracker].
  - `data-poe2-variant` and `data-poe2-type` pick the widget, by the same pattern as PoE1 [unverified; no source showed the values].
- **PoE1:**
  - `data-poe-profile="<planner id>"` [2nd-hand UPOE-Trade, piety].
  - `data-poe-type` names the widget: `plannerEquipment` and `pob` were seen in code [2nd-hand].
  - `data-poe-variant` holds a **profile id** such as `82xaiRDE`; the equipment widget starts on that profile [2nd-hand UPOE-Trade].
  - piety takes the first `data-poe-profile` whose `data-poe-type="pob"` as "the guide's main build".
- **`data-poe-id` has two uses:**
  - On `span.poe-item` mentions in the guide text, it is an item id starting with a capital (`UniqueWand22`, a base) or a gem hash [2nd-hand].
  - On a planner embed against an embed document, it most likely picks `data.embeds[i].id` [unverified].
- **Without attributes:** planner links in guide HTML look like `maxroll.gg/<game>/planner/<id>#<embed or tab>`, for example `#planner&pob` or `#1&ascendancy` [2nd-hand pob-redux tests]. Use the first planner link as a fallback.

## PoB export by maxroll itself

- **PoE1:**
  - The maxroll announcement (`/poe/news/new-poeplanner-tool`) says: "We've also rolled out PoB import / export support for Path of Exile". It also mentions checking damage and defence stats with custom configs.
  - Authors attach `pobLinks`, and guides show an "Open in PoB" button using them [2nd-hand pob-redux, reskin].
  - The `#planner&pob` hash suggests a PoB tab in the planner. Whether that tab builds codes in the browser (reusable JS) or uploads them was **not checked**: the bundles were blocked.
- **PoE2:**
  - Maxroll hosts PoB2 builds (`/poe2/news/pob2-release-and-pob-team-partnership`): "you can import and export PoB codes, then share the URL"; loading a PoB code into the planner is "in the future".
  - PoE2 planners carry no PoB links [2nd-hand pob-redux, 2026].
- **Hosting API** (both games, from PoB's `BuildSiteTools.lua`):
  - `POST https://maxroll.gg/<game>/api/pob` with `pobCode=<code>` uploads.
  - `GET https://maxroll.gg/<game>/api/pob/<id>` downloads the code.
  - The extension should only use the GET, to reuse an existing link.
- **Recommendation:** for PoE1, prefer `data.pobLinks[0]`, or a `/poe/pob/<id>` link on the guide page, and fall back to translating. For PoE2, translate, following reskin's `buildXml`: one `<Spec>`, `<ItemSet>` and `<SkillSet>` per non-hidden profile, using `classInternalId` from the tree's class `integerId` and `ascendancyInternalId` = `profile.ascendancy`. Fix its gaps: the `remove`/`set` history ops, all skill steps, and non-active variants.

## Open questions (need a raw payload)

1. The exact item JSON in each game, including runes and soul cores, the abyss and flags bits, and influences.
2. What `{id, set}` means in PoE2 history.
3. The values of `data-poe2-variant` and `data-poe2-type`, and of PoE1 `data-poe-id` on planner embeds.
4. Whether maxroll's PoE1 planner bundle has a reusable "to PoB" encoder.
5. The value of `type` on a full planner, as opposed to an embed document.

## Sources

**Maxroll** (through WebFetch):

- `planners.maxroll.gg/profiles/load/poe2/nwgl0t0i`
- `planners.maxroll.gg/profiles/load/poe/6o6e0d4i`
- `planners.maxroll.gg/profiles/poe/a89ts0q6`
- `maxroll.gg/poe/news/new-poeplanner-tool`
- `maxroll.gg/poe2/news/pob2-release-and-pob-team-partnership`
- `maxroll.gg/poe2/news/announcing-the-maxroll-poe2planner-alpha`
- `maxroll.gg/poe2/news/poe2planner-character-import-feature`

The PoE2 guide page refused WebFetch (robots), and the PoE1 guide page's text had no embed attributes.

**GGG / PoB:**

- `grindinggear/skilltree-export` `data.json`
- `PathOfBuildingCommunity/PathOfBuilding{,-PoE2}` `src/Modules/BuildSiteTools.lua` and `src/Data/Gems.lua`
- PoB2 `src/TreeData/0_5/tree.json`

**Third-party parsers** (GitHub, `main` branch, read 2026-12-06):

- `wellrcosta/PathOfBuildingResking` `reskin/maxroll.lua`
- `pobredux/pob-redux` `src-tauri/src/maxroll.rs`
- `DeeKahy/UPOE-Trade` `maxroll.js`, `maxroll-parser.js`, `tools/build-maxroll-data.py`
- `emeria/cheatsheet-monster-2.0` `cheatsheet-app/src/lib/maxrollPlanner.js`
- `myrahz/GemRecommender` `tools/maxroll/maxroll_digest.py`
- `CouloirGG/lama` `src/guide_scraper.py`
- `sethryder/piety` `src/main/pob.ts`
