# Gear and skills data for a guide-to-PoB browser extension (PoE1 and PoE2)

Researched 2026-12-06. Sources pinned:

- PoB PoE1: `PathOfBuildingCommunity/PathOfBuilding` branch `dev` @ `f2c023e6` (2026-12-05).
- PoB PoE2: `PathOfBuildingCommunity/PathOfBuilding-PoE2` branch `dev` @ `97b8e1d3` (2026-12-02).
- RePoE: `repoe-fork/repoe-fork` @ `3d442ae1` (code + docs), data repos `repoe-fork/poe1` (exported game version 3.30.0.6) and `repoe-fork/poe2` @ `4eb02627` (version 0.5.5.10, 2026-11-29).

Line numbers refer to those commits. "Unverified" marks anything not read in a primary source.

## Summary

1. **PoB's item format is plain text, one item per `<Item>`**, and the parser is forgiving: `Rarity: X`, then name (rare/unique) and base type lines, then `Key: value` spec lines, then `Implicits: N`, then N implicit lines, then explicit lines, with `{crafted}`, `{fractured}`, `{enchant}` etc. as line prefixes and `Corrupted` as a bare line. PoE2 adds `Sockets: S S`, `Rune: <name>` lines and `{rune}`/`{desecrated}` flags. Base type is resolved by **display name** (`data.itemBases[name]`), so the extension must turn a metadata path into a base name before writing an item.
2. **Metadata path to base name:** PoB PoE1 base files carry `baseId = "Metadata/Items/..."`; **PoB PoE2 base files do not**. RePoE's `base_items.json` (both games) is keyed by metadata path with `name`, so it covers `Metadata/Items/Rings/FourRing4` → "Sapphire Ring".
3. **Mod ids to text:** PoB's `Mod*.lua` files are keyed by GGG mod id (`Strength1`) with the text and trade hash; RePoE `mods.json` + `stat_translations/*.json` cover mod id → stat ids → text.
4. **Unique ids:** RePoE PoE2 `uniques.json` maps the art id (`visual_identity.id = "FourUniqueRing17"`) to `name = "Blackflame"`. PoB's `FlavourText.lua` also pairs `FourUniqueRing…` ids with names. Unique full text (base + mod lines) is in PoB `src/Data/Uniques/*.lua`, already in PoB item format.
5. **Gems:** PoB `Gems.lua` (both repos) is keyed by metadata path and holds `gameId`, `variantId`, `grantedEffectId`, `name`. PoB's build XML stores `gemId` = `gameId`, `variantId`, `skillId` = `grantedEffectId`, and `nameSpec`; a gem with only a valid `skillId` loads too.
6. **Licences:** PoB is MIT (code); its data files say "Item data (c) Grinding Gear Games". RePoE code is MIT; the data repos have no licence file and RePoE's README says the data belongs to GGG. Nothing grants a licence to GGG's data; bundling is the same practice PoB and every tool follow, not a granted right (unverified legal position, no GGG statement found).

**Recommendation:** use **PoB's own data files as the single source**, converted once per patch into compact JSON by a build script and **bundled** in the extension (a few MB), with RePoE `base_items.json` only to fill the PoE2 metadata-path → base-name gap. Reasons below.

## 1. PoB item text, as `Item.lua` parses it

`ItemClass:ParseRaw` — PoE1 `src/Classes/Item.lua:424`, PoE2 `src/Classes/Item.lua:472`. The writer `ItemClass:BuildRaw` (PoE1 `:1801`) is the best template for what to emit, since its output always round-trips.

Shape PoB writes (PoE1 `BuildRaw`, `:1801-2075`):

```
Rarity: RARE
Doom Loop
Sapphire Ring
Unique ID: <hex>            (optional)
Item Level: 84
Quality: 20
Sockets: R-G-B B
LevelReq: 64
Implicits: 1
{crafted}+(20-30)% to Cold Resistance     <- implicits first, exactly N
+45 to maximum Life                       <- explicits
{crafted}+12% to Fire Resistance
{fractured}+30 to Strength
Corrupted
```

How each part is read:

| Part | Rule | Cite (PoE1 / PoE2) |
|---|---|---|
| Optional `Item Class:` line | skipped, base decides class | PoE1 :442-445 |
| `Rarity: X` | uppercased into `self.rarity` (NORMAL, MAGIC, RARE, UNIQUE, RELIC); without it, the text is read in "WIKI" mode and defaults to UNIQUE | :427-468, :431 `self.rarity = rarity or "UNIQUE"` |
| Name / base | next line is the name; for RARE/UNIQUE the following line is the base. For NORMAL/MAGIC the base is found by exact or longest substring match against `data.itemBases` | :469-487; base lookup :971-1012 |
| Base type match | any later line equal to a key of `data.itemBases` (after stripping `Superior `, `Synthesised `, `Vestigial `) sets the base; matched by **display name** | :1004-1013 
| `Key: value` lines | regex `^([%a %(%)]+:?): (.+)$` | :666 |
| `Item Level` | `self.itemLevel` | :677 / PoE2 :800 |
| `Quality` | `self.quality` | :690 / PoE2 :815 |
| `Sockets` | PoE1: letters `RGBWA`, `-` links, space starts a new group | :692-700 |
| | PoE2: `S` per rune socket, `J` per jewel socket | PoE2 :817-827 |
| `Rune: <name>` (PoE2) | one line per socket, appended to `self.runes`; writer emits `Rune: None` for empty | PoE2 :828; writer :2079-2082 |
| `LevelReq` / `Requires Level` | requirement level | :757, :761 |
| `Implicits: N` | the next N mod lines are implicits (enchants and crafted lines count first) | :832-834; assignment :1321-1333 |
| `Prefix:` / `Suffix:` | optional `{range:x}<modId>` lines; ties a line to a mod id from `Mod*.lua` | :810-831 |
| `Corrupted` | bare line, sets `self.corrupted` | :560 / PoE2 :688 (`Twice Corrupted` also, :690) |
| `Mirrored`, `Split`, `Fractured Item`, `Synthesised Item`, influence names | bare lines | :556-571 |
| Line flags | `{crafted}`, `{fractured}`, `{enchant}`, `{implicit}`, `{scourge}`, `{crucible}`, `{mutated}`, `{custom}`, `{exarch}`, `{eater}`, `{synthesis}`, `{prefix}`, `{suffix}`, … as a prefix; also accepted as a ` (crafted)` style suffix | flags table PoE1 :114-135, PoE2 :101-114 (adds `desecrated`, `rune`, drops influence ones); parsing :885-956 (`{flag}` prefixes :885, ` (flag)` suffixes :951) |
| `{range:0.5}` | roll position within `(a-b)`, 0..1; lines with `(a-b)` and no range use the user's default | :916-918, :1287 |
| `{tags:…}`, `{variant:…}` | used by unique data files | :885-928 |
| In-game Ctrl+Alt+C "advanced copy" (`{ Prefix Modifier "Name" (Tier: 1) — Life }`) | also accepted; maps affix names back to mod ids | :588-646 |

Practical notes for the extension:

- Emit `Implicits: N` explicitly; without it PoB guesses implicits from section breaks (`--------`) only in game-copy mode (:648-664).
- An enchant written as `{enchant}` counts as an implicit (:958-961, :1321).
- PoE2 runes: emit `Sockets: S S` and one `Rune: <exact rune name>` per socket; PoB rebuilds rune mod lines from `data.itemMods.Runes` (PoE2 :1379-1420) keyed by rune name (`src/Data/ModRunes.lua`).
- Values can be written fixed (`+45 to maximum Life`) or ranged with `{range:}`; fixed is simplest when the guide shows rolled values.

## 2. Game ids to names

### 2a. Base metadata path → base type name

- **PoB PoE1** `src/Data/Bases/*.lua`: each entry has `baseId`, e.g. `itemBases["Iron Ring"] = { baseId = "Metadata/Items/Rings/Ring1", … implicitIds = { "AddedPhysicalDamageImplicitRing1" } }` (`src/Data/Bases/ring.lua:5-13`). Written by `src/Export/Scripts/bases.lua:120`.
- **PoB PoE2** `src/Data/Bases/*.lua`: **no `baseId` field** (`src/Data/Bases/ring.lua:5-24` shows `type`, `tags`, `implicit`, `req` only; `grep baseId` finds 0 in that file). So PoE2 needs another source.
- **RePoE PoE2** `data/base_items.json` (8.2 MB) or per-class `data/base_items/Ring.json` (40 KB): keyed by metadata path. Verified: `"Metadata/Items/Rings/FourRing4"` → `"name": "Sapphire Ring"`, `"implicits": ["RingImplicitColdResistance1"]`, `"item_class": "Ring"`. Body armours are in `data/base_items/Body Armour.json` (not opened; same shape assumed).
- RePoE PoE1 equivalent: `repoe-fork/poe1` `data/base_items.json` (not opened; same exporter).

### 2b. Mod ids / stat ids → mod text

- **PoB** mod files are keyed by GGG mod id with text, tier data and trade hash: PoE1 `src/Data/ModExplicit.lua:5` `["Strength1"] = { type = "Suffix", affix = "of the Brute", "+(8-12) to Strength", … tradeHashes = { [4080418644] = … } }`; PoE2 `src/Data/ModItem.lua:5` same shape. Other PoE1 sets: `ModItemExclusive.lua` (3.1 MB, uniques/special), `ModMaster.lua` (bench), `ModVeiled.lua`, `ModCorrupted.lua`, `ModScourge.lua`, `ModJewel*.lua`, `ModFlask.lua`, etc. PoE2: `ModItem.lua` (1.0 MB), `ModItemExclusive.lua` (1.8 MB), `ModRunes.lua` (298 KB, keyed by rune name → slot → lines).
- PoB does **not** carry stat id → text for item mods in an easy form; it has `src/Data/StatDescriptions/stat_descriptions.lua` (PoE1 4.2 MB), a Lua port of GGG's description files.
- **RePoE** `mods.json` (PoE2 13.6 MB, PoE1 35 MB) gives mod id → stat ids with min/max; `stat_translations/stat_descriptions.json` (PoE2 10.7 MB) gives stat ids → text templates. Needed only if a guide site gives stat ids rather than text.

### 2c. Unique id → unique name

- **RePoE PoE2** `data/uniques.json` (171 KB, 449 entries): `visual_identity.id` `"FourUniqueRing17"` → `name` `"Blackflame"`, `item_class` `"Ring"`. README: "Lists the names and art files of unique items - this is the only information included" (repoe-fork README, Files section). No base type, no mods.
- **PoB PoE2** `src/Data/FlavourText.lua` (88 KB) pairs ids and names, e.g. `id = "FourUniqueRing1", name = "Blackheart"` (lines ~1963-1969). Only uniques with flavour text appear; coverage not checked (unverified that every unique is present). PoB PoE1 has the same file with `UniqueOneHandAxe5` → "Jack, the Axe".
- **PoB Uniques text** `src/Data/Uniques/*.lua` (both games) hold each unique in PoB item format, e.g. PoE2 `Uniques/ring.lua:5-12` "Andvarius / Gold Ring / Implicits: 1 / …". This is the easiest way to make a unique item: look up the name, copy the block, pick the variant.

## 3. Gem / skill ids → PoB gemId and skillId

- PoB `src/Data/Gems.lua` (PoE1 407 KB, 836 entries; PoE2 501 KB, 967 entries), keyed by metadata path:
  - PoE1 `:5145-5150` `["Metadata/Items/Gems/SkillGemSpectralThrow"] = { name = "Spectral Throw", gameId = "Metadata/Items/Gems/SkillGemThrownWeapon", variantId = "SpectralThrow", grantedEffectId = "SpectralThrow" }` — note the key and `gameId` differ.
  - PoE1 `:8425-8429` `["Metadata/Items/Gems/SkillGemSupportChancetoBleed"]` → `gameId = "Metadata/Items/Gems/SupportGemChanceToBleed"`, `variantId = "SupportChancetoBleed"`, `grantedEffectId = "SupportChanceToBleed"` (case differs between ids).
  - PoE2 `:5-12` `["Metadata/Items/Gems/SkillGemIceNova"]` → `grantedEffectId = "IceNovaPlayer"`, plus `additionalStatSet1/2`.
- What PoB writes in build XML: `nameSpec`, `skillId = grantedEffectId`, `gemId = gemData.gameId`, `variantId` (PoE1 `src/Classes/SkillsTab.lua:603-606`; PoE2 `:499-502`).
- What PoB reads: if `gemId` is present, look up `data.gemsByGameId[gemId][variantId]` (or match `skillId` to `grantedEffectId`); else if only `skillId`, look up `data.skills[skillId]` (PoE1 `SkillsTab.lua:464-493`; PoE2 `:309-338`). Index built in `src/Modules/Data.lua:1094-1095`.
- So a guide id like `SpectralThrow` or `SupportChanceToBleed` (granted effect ids) is enough on its own: write `skillId="SpectralThrow"` and PoB fills the rest. A guide that gives a display name can use `data.gemForBaseName` (lowercased name, PoE1 `ImportTab.lua:1841`); the extension can build the same name → entry index from `Gems.lua`.
- RePoE PoE2 `skill_gems.json` (1.35 MB) maps gem metadata path → `grants_skills` (e.g. `SkillGemIceNova` → `IceNovaPlayer`); note some keys use `Metadata/Items/Gem/` (singular). `skills.json` is 28 MB, not needed.

## 4. Sources compared

| Source | Covers | Size | Licence | Update cadence | Bundle or fetch |
|---|---|---|---|---|---|
| PoB PoE1 `src/Data` | bases (with `baseId`), uniques as PoB text, mods by id, gems | 207 MB whole dir, mostly `TimelessJewelData` zips; needed files: Bases ~0.8 MB, Uniques ~0.8 MB, Gems 0.4 MB, mod files ~10 MB | MIT (`LICENSE.md:1-20`); data headers "(c) Grinding Gear Games" | Releases follow patches: v2.68.0 2026-11-17, v2.69.0 2026-11-24 (`CHANGELOG.md`); `dev` gets commits most days | Bundle a converted subset; or fetch raw from GitHub at a pinned tag |
| PoB PoE2 `src/Data` | bases (no metadata path), uniques, mods, runes, gems | 49 MB whole dir; needed files ~4 MB | MIT, same | v0.18–v0.23 in June–July 2026 (`CHANGELOG.md`), several per patch | Same |
| RePoE `repoe-fork/poe2` data | base_items by path, mods, stat translations, uniques (name + art id only), gems | 709 JSON files; base_items 8.2 MB, mods 13.6 MB, uniques 171 KB | No licence file (404); README: data belongs to GGG; exporter code MIT | Workflow checks the game version every 4 hours and re-exports on change (`.github/workflows/export.yml`: `cron: 40 */4 * * *`) | Fetch per-class files (e.g. `base_items/Ring.json`) or bundle a trimmed map |
| RePoE `repoe-fork/poe1` data | same for PoE1 | mods.json 35 MB | none found | same exporter (version 3.30.0.6) | Fetch / trim |
| repoe-fork.github.io hosted exports | same, as a website | — | — | — | Proxy here refused the host; not checked |
| poe2db | display site | — | No licence found; not a primary source; not fetched | — | Scraping only; not recommended |
| GGG official | only `grindinggear/skilltree-export` and `atlastree-export` (passive trees) | — | — | per league | No item, mod or gem export from GGG (no such repo found). The trade site's static data endpoints exist but were not checked (unverified) |

## Recommendation: the plainest route

1. **Bundle, don't fetch at runtime.** A build script (Node, run per patch) reads the pinned PoB `dev`/release files and writes small JSON maps into the extension:
   - `gems.json`: grantedEffectId / gem metadata path / lowercased name → `{ skillId, gemId: gameId, variantId, nameSpec }` from `Gems.lua`.
   - `bases.json`: metadata path → base name (PoE1 from PoB `baseId`; PoE2 from RePoE `base_items/*.json` filtered to equipment classes).
   - `uniques.json`: unique id → name (RePoE `uniques.json` / PoB `FlavourText.lua`) and name → PoB item text block (from PoB `Uniques/*.lua`).
   - `runes.json` (PoE2): rune names from `ModRunes.lua` so the extension can validate `Rune:` lines.
   Total should be a few MB at most (estimate, not measured). Bundled data works offline, passes store review without remote-code questions, and a new patch is one script run and one extension release.
2. **Write items as text PoB already writes** (the `BuildRaw` shape above), with fixed values and `Implicits: N`. Let PoB do the mod matching; the extension never needs mod ids or stat translations unless a guide only gives ids.
3. **Add RePoE `mods.json` + stat translations only if** a target guide site encodes mods as ids without text. That is the heaviest part (tens of MB) and should then be trimmed to the mods seen.
4. Leave poe2db out: no licence, not primary, and PoB + RePoE cover the same ids.

Licence caveat: PoB code is MIT and could be vendored; the game data inside it and in RePoE is GGG's and is used by the whole tool ecosystem without a written grant (unverified; no GGG policy text was checked here). Credit "Item data (c) Grinding Gear Games" as PoB does.
