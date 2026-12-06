# Path of Building build format (PoE1 + PoE2): writing a code that loads

Researched 2026-12-06 from source only. Line numbers refer to these commits:

- **PoB2** = PathOfBuildingCommunity/PathOfBuilding-PoE2 @ `97b8e1d340ec` (2026-12-02)
- **PoB1** = PathOfBuildingCommunity/PathOfBuilding @ `f2c023e64438` (2026-12-05)
- **SG** = PathOfBuildingCommunity/PathOfBuilding-SimpleGraphic @ `421d18871ccc` (native `Deflate`/`Inflate`)

Paths are under `src/` unless noted. "Unverified" = inferred from reading code, not run in PoB.

## Summary

- A code is `base64url(zlib(xmlText))`. zlib means the RFC 1950 stream with its header, not raw deflate. Padding is optional.
- The root is `<PathOfBuilding2>` (PoE2) or `<PathOfBuilding>` (PoE1). Under it go `<Build>`, `<Tree>`, `<Items>`, `<Skills>` and `<Config>`. Every section except `Build` is optional.
- `Build@targetVersion` must be `0_1` for PoE2 and `3_0` for PoE1. If it is missing or wrong, PoB opens a "convert build" popup instead of loading.
- Every `<Spec>` needs `treeVersion`, a `nodes` attribute, and a class and an ascendancy. The current trees are PoE2 `0_5` and PoE1 `3_30`.
  - **PoE2:** write `classInternalId` plus `ascendancyInternalId` (e.g. `Mercenary2`). The numeric `ascendClassId` of an ascendancy changes between tree versions.
  - **PoE1:** write `classId` (0–6) plus `ascendClassId` (0–3).
- Things PoB fills in itself: the class start node, the ascendancy start node, unknown or missing sections, and the item set, skill set and config set when there is none.
- Things PoB drops silently: unknown node ids, items whose base type it can't resolve, and gems it can't resolve (they show an error in the UI but the build still loads).
- Hard failures (the build closes or Lua errors):
  - the wrong root element
  - an unknown `treeVersion`
  - a Spec with `nodes` but no class or ascendancy
  - a `classId` that isn't in the tree (crashes on nil; unverified)
  - a resolvable gem with no `level` (`math.max(1,nil)`; unverified)
  - a Socket without `nodeId`/`itemId`
  - a config `Input` without a value
- Loadouts are not stored anywhere. PoB derives them from set titles: a tree spec titled `Name {id}` pairs with the item, skill and config sets whose titles contain `{id}`, or `{id1,id2}`. A kind that has only one set matches every tree.

## Worked example (PoE2: two trees, one item set, one skill set, one config set → 2 loadouts)

Real ids from tree `0_5`: Mercenary start node 50986, Witchhunter start node 7120, and attribute nodes 7741 and 42500. Gem and base names come from PoB2 `Data/Gems.lua` and `Data/Bases/*.lua`. This XML is well formed and round-trips through zlib+base64url. **It has not been loaded in PoB.** A copy is in `example-poe2.xml`.

```xml
<?xml version="1.0" encoding="UTF-8"?>
<PathOfBuilding2>
  <Build targetVersion="0_1" level="20" viewMode="TREE" mainSocketGroup="1"
         className="Mercenary" ascendClassName="Witchhunter" characterLevelAutoMode="false"/>
  <Tree activeSpec="1">
    <Spec title="Act 1 {1}" treeVersion="0_5"
          classId="9" ascendClassId="2" classInternalId="9" ascendancyInternalId="Mercenary2"
          secondaryAscendClassId="0"
          nodes="7120,25172,59915,7741,97,2455,42500,48588,13081" masteryEffects="">
      <WeaponSet2 nodes="2455,48588,13081"/>
      <Sockets/>
      <Overrides>
        <AttributeOverride strNodes="" dexNodes="7741,42500" intNodes=""/>
      </Overrides>
    </Spec>
    <Spec title="Act 2 {2}" treeVersion="0_5"
          classId="9" ascendClassId="2" classInternalId="9" ascendancyInternalId="Mercenary2"
          secondaryAscendClassId="0"
          nodes="7120,25172,20830,59915,7741,97,14254,52442,2455,42500,48588,13081" masteryEffects="">
      <Sockets/>
      <Overrides>
        <AttributeOverride strNodes="7741" dexNodes="42500" intNodes=""/>
      </Overrides>
    </Spec>
  </Tree>
  <Items activeItemSet="1" useSecondWeaponSet="false">
    <Item id="1">Rarity: NORMAL
Makeshift Crossbow</Item>
    <Item id="2">Rarity: MAGIC
Leather Vest
Implicits: 0
+20 to maximum Life</Item>
    <ItemSet id="1" title="Campaign {1,2}" useSecondWeaponSet="false">
      <Slot name="Weapon 1" itemId="1"/>
      <Slot name="Body Armour" itemId="2"/>
    </ItemSet>
  </Items>
  <Skills activeSkillSet="1" defaultGemLevel="normalMaximum" defaultGemQuality="0">
    <SkillSet id="1" title="Campaign {1,2}">
      <Skill enabled="true" includeInFullDPS="true" set1="true" set2="true" mainActiveSkill="1">
        <Gem nameSpec="Explosive Grenade" gemId="Metadata/Items/Gem/SkillGemExplosiveGrenade"
             variantId="ExplosiveGrenade" skillId="ExplosiveGrenadePlayer"
             level="5" quality="0" enabled="true" count="1"/>
        <Gem nameSpec="Rapid Attacks I" gemId="Metadata/Items/Gems/SupportGemMartialTempo"
             variantId="RapidAttacksSupport" skillId="SupportRapidAttacksPlayer"
             level="1" quality="0" enabled="true" count="1"/>
      </Skill>
    </SkillSet>
  </Skills>
  <Config activeConfigSet="1">
    <ConfigSet id="1" title="Campaign {1,2}">
      <Input name="enemyIsBoss" string="None"/>
    </ConfigSet>
  </Config>
</PathOfBuilding2>
```

Some notes on the example:

- In tree 1, the node path 59915→2455→48588→13081 is marked as a weapon-set-2 path. Those nodes also appear in `nodes`.
- Node 25172 sits next to the Witchhunter start node, and 20830 also connects to 7120.
- In tree 0_5, 59915 connects to 50986 (the Mercenary/Duelist start), and the other nodes in the example chain off it. I derived this from the `connections` in `TreeData/0_5/tree.lua`.

## 1. Encoding

| Step | Source |
|---|---|
| Export: `common.base64.encode(Deflate(SaveDB("code"))):gsub("+","-"):gsub("/","_")` | PoB2 `Classes/ImportTab.lua:136`; PoB1 `Classes/ImportTab.lua:505` |
| Import: `Inflate(common.base64.decode(buf:gsub("-","+"):gsub("_","/")))` | PoB2 `ImportTab.lua:263`; PoB1 `ImportTab.lua:632` |
| `Deflate` = `deflateInit2(..., Z_BEST_COMPRESSION, Z_DEFLATED, MAX_WBITS (+16 if gzip) ...)`, so it writes a zlib stream at level 9 | SG `ui_api.cpp:1553-1566` |
| `Inflate` = `inflateInit2(&z, MAX_WBITS + 32)`, which auto-detects zlib **or gzip**. Raw deflate (no header) fails | SG `ui_api.cpp:1597-1620` |
| The base64 decoder strips every character outside `[A-Za-z0-9+/=]` and ignores `=`, so padding is optional and whitespace or newlines are fine | PoB2 `runtime/lua/base64.lua:25-38` |

In JS: `pako.deflate(utf8Bytes)` (zlib, not `deflateRaw`), then base64 with `+`→`-` and `/`→`_`. `CompressionStream('deflate')` also produces zlib format.

## 2. Top level and `<Build>`

- The root must be `PathOfBuilding2` (PoB2 `Modules/Build.lua:2700`) or `PathOfBuilding` (PoB1 `Modules/Build.lua:2703`). Otherwise the load fails with an error message.
- `Build` is loaded first. All other sections are dispatched through `savers`: `Config, Notes, Party, Tree, TreeView, Items, Skills, Calcs, Import`. A legacy top-level `Spec` is also accepted (PoB2 `Build.lua:544-557`). Unknown elements are ignored, and so is a missing section.
- `Tree` loads last, after the items, so jewel sockets can refer to items (PoB2 `Build.lua:564-589`).
- `targetVersion` defaults to `legacyTargetVersion` when it is missing (PoB2 `Build.lua:1139`). The values:
  - PoB2: `legacyTargetVersion="0_0"`, `liveTargetVersion="0_1"` (PoB2 `GameVersions.lua:4,6`).
  - PoB1: `"2_6"` and `"3_0"` (PoB1 `GameVersions.lua:4,6`).
  - If `targetVersion ~= liveTargetVersion`, PoB shows a conversion popup instead of loading (PoB2 `Build.lua:73-80`).
- Other `Build` attributes that are read:
  - `level` (clamped 1–100) and `characterLevelAutoMode` (PoB2 `Build.lua:1143-1144`).
  - `mainSocketGroup` (or the legacy `mainSkillIndex`), default 1 (`:1145`).
  - `viewMode`.
  - PoB1 also reads the bandit and pantheon fields (`self[diff] = xml.attrib[diff] or "None"`, PoB1 `Build.lua` ~1150).
- `className` and `ascendClassName` are written on save (`:1185-1186`) but **not read** on load. They are informational only.

## 3. `<Tree>` and `<Spec>`

`<Tree activeSpec="n">` holds one `<Spec>` per tree set.

- Without `activeSpec`, the first spec is active (PoB2 `Classes/TreeTab.lua:519`).
- A `treeVersion` that isn't in `treeVersions` opens an "Unknown Passive Tree Version" popup and aborts the load (`TreeTab.lua:506-509`).
- A missing `treeVersion` falls back to `defaultTreeVersion` (`:510`). That is `0_1` in PoB2 and `3_6` in PoB1 (`GameVersions.lua` `treeVersionList[1]`/`[2]`), so always set it.
- With no `<Spec>` at all, PoB creates an empty spec on the latest tree (`:516-518`).

### treeVersion values

- **PoB2:** `treeVersionList = { "0_1", "0_2", "0_3", "0_4", "0_5" }`; latest is `0_5` (PoB2 `GameVersions.lua:10-12`).
- **PoB1:** the list runs up to `"3_30_ruthless", "3_30"`; latest is `3_30` (PoB1 `GameVersions.lua:12-15`). Ruthless and `_alternate` variants exist for older leagues. There is no alternate tree for 3.29 or 3.30.

### Spec attributes

PoB2 `Classes/PassiveSpec.lua` Load is at 117-250 and Save at 252-366.

| Attribute | Meaning |
|---|---|
| `title` | Set name. Carries the loadout `{id}` (see §7). |
| `treeVersion` | See above. |
| `nodes` | Comma-separated node ids. It **must be present** (even as `""`) for the attribute path to run. Without it, PoB decodes the child `<URL>` instead (`:175`, `:246-247`). |
| `classId`, `ascendClassId` | The legacy numeric ids. PoB2 still writes them (`:293-295`). |
| `classInternalId` | PoB2 only. The class `integerId`, mapped through `classIntegerIdMap` (`:187-191`). |
| `ascendancyInternalId` | PoB2 only. For example `"Mercenary2"`, or `""` for no ascendancy. Mapped through `internalAscendNameMap` (`:195-202`). |
| `secondaryAscendClassId` | Default 0 (`:245`). In PoB1 it indexes `tree.alternate_ascendancies` (the Bloodline-style secondary ascendancy, PoB1 `PassiveSpec.lua:654-662`). |
| `masteryEffects` | `{masteryNodeId,effectId},{...}` (`:218-223`). Effects ≥ 65536 are ignored (`:403-408`). A Mastery node in `nodes` without a selected effect is **not** allocated (`:420-424`). This matters for PoE1; PoE2 trees have no masteries, so write `""`. |
| `clusterHashFormatVersion` | PoB1 only. If it is missing and `nodes` is present, PoB treats the spec as legacy v1 cluster hashes (PoB1 `PassiveSpec.lua:106`). Write `"2"` (`:215`). |

Failures:

- A spec with `nodes` but no class information shows an error ("'Spec' element missing 'classId' / 'classInternalId'", or the same for the ascendancy) and aborts (PoB2 `:204-212`; PoB1 `:141-148`).
- A `classId` that isn't in the tree: `SelectClass` indexes `self.tree.classes[classId].name` with no guard (PoB2 `PassiveSpec.lua:699-707`), so it errors. Unverified, but there is clearly no guard.
- An unknown `ascendClassId` falls back to ascendancy 0, None (`:730`).

Filled in automatically:

- `SelectClass` allocates the class start node and `SelectAscendClass` allocates the ascendancy start node (`:704-707`, `:735-738`), so you don't need to list them.
- Unknown node ids are stored in `allocSubgraphNodes` and skipped (`:426-427`), without an error.
- I did **not** verify whether nodes that aren't connected to the start node stay allocated after `BuildAllDependsAndPaths`. To be safe, write connected paths.

### Class and ascendancy ids

**PoB2.** `PassiveTree.lua:102-105` re-keys `classes` by `class.integerId`, so `classId == classInternalId == integerId`. `ascendClassId` is the 1-based position in the class's `ascendancies` array, and 0 means None (`PassiveTree.lua:116-136`). `ascendNameMap` accepts the ascendancy `id` or `name`.

The table below is from `TreeData/0_5/tree.lua:274-780`.

| Class | classId / classInternalId | Ascendancies: ascendClassId = name (ascendancyInternalId) |
|---|---|---|
| Witch | 1 | 1 Infernalist (Witch1), 2 Blood Mage (Witch2), 3 Lich (Witch3), 4 Abyssal Lich (Witch3b, `replace="Lich"`) |
| Ranger | 2 | 1 Deadeye (Ranger1), 2 Pathfinder (Ranger3) |
| Warrior | 6 | 1 Titan (Warrior1), 2 Warbringer (Warrior2), 3 Smith of Kitava (Warrior3) |
| Sorceress | 7 | 1 Stormweaver (Sorceress1), 2 Chronomancer (Sorceress2), 3 Disciple of Varashta (Sorceress3) |
| Huntress | 8 | 1 Amazon (Huntress1), 2 Spirit Walker (Huntress2), 3 Ritualist (Huntress3) |
| **Mercenary** | **9** | 1 Tactician (Mercenary1), **2 Witchhunter (Mercenary2)**, **3 Gemling Legionnaire (Mercenary3)** |
| Monk | 10 | 1 Martial Artist (Monk1), 2 Invoker (Monk2), 3 Acolyte of Chayula (Monk3) |
| Druid | 11 | 1 Oracle (Druid1), 2 Shaman (Druid2) |

The positions are **not stable across tree versions**. In `0_4`, Huntress is 1 Amazon and 2 Ritualist, and Monk is 1 Invoker and 2 Acolyte of Chayula (`TreeData/0_4/tree.lua`). Spirit Walker and Martial Artist were added in 0_5. So `ascendancyInternalId` is the safe key: PoB resolves it per version (`PassiveSpec.lua:195-202`).

For trees `0_1`–`0_3`, `legacyClassIdMap` remaps old numeric `classId`s, but only when `classInternalId` is absent (`PassiveSpec.lua:19-23`, `:192-193`). Always writing `classInternalId` avoids that remap.

**PoB1.** For trees ≥ 3.10, `classes` is shifted to 0-based (`PassiveTree.lua:142-148`), and `class.classes = class.ascendancies` (`:204-207`). The table below is from `TreeData/3_30/tree.lua:229-545`.

| Class | classId | ascendClassId 1 / 2 / 3 |
|---|---|---|
| Scion | 0 | Ascendant / Reliquarian / Luminary |
| Marauder | 1 | Juggernaut / Berserker / Chieftain |
| Ranger | 2 | Warden (id `Raider`) / Deadeye / Pathfinder |
| Witch | 3 | Occultist / Elementalist / Necromancer |
| Duelist | 4 | Slayer / Gladiator / Champion |
| Templar | 5 | Inquisitor / Hierophant / Guardian |
| Shadow | 6 | Assassin / Trickster / Saboteur |

PoB1 Load requires the numeric `classId` and `ascendClassId` (PoB1 `PassiveSpec.lua:139-148`, `:190`).

### PoE2 attribute-node choices

- Each attribute node in the tree has `options[1..3]` = Strength, Dexterity, Intelligence ("+5 to …"). Its base text is "+5 to any Attribute" (`TreeData/0_5/tree.lua`, e.g. node 7741).
- On save, PoB writes `<Overrides><AttributeOverride strNodes="…" dexNodes="…" intNodes="…"/></Overrides>` (PoB2 `PassiveSpec.lua:340-366`).
- On load, each listed id goes through `SwitchAttributeNode(id, 1|2|3)` (`:224-243`, `:2765-2778`). Ids that aren't in the tree, or aren't attribute nodes, are skipped.
- An `AttributeOverride` has all three attributes, and PoB reads each one with `:gmatch`. A missing attribute would error (nil `:gmatch`, unverified). Write all three, even when empty.
- The node must also be in `nodes` to be allocated.

### PoE2 weapon-set trees

- Child elements `<WeaponSet1 nodes="…"/>` and `<WeaponSet2 nodes="…"/>` set `allocMode` = 1 or 2 for the listed ids (`PassiveSpec.lua:152-160`; save at `:262-271`, `:309-321`). Without `nodes`, the load errors.
- The ids must **also** be in the Spec's `nodes`: `allocMode` is applied only to nodes allocated from `hashList` (`:418-424`).
- Nodes that are not listed are shared (allocMode 0).

### Jewels and sockets

- Write `<Sockets><Socket nodeId="<tree socket node>" itemId="<Item id>"/></Sockets>` (PoB2 `PassiveSpec.lua:130-151`; PoB1 `:117-135`).
- A missing `nodeId` or `itemId` shows an error and aborts.
- PoB2 keeps a socket only if `itemId > 0` and the item exists (`:141-149`). The item set's slot for that socket is called `"Jewel <nodeId>"` (PoB2 `ItemsTab.lua:342`; PoB1 `:264`), but the Spec's `Sockets` is what binds a jewel to a node.
- The socket node must also be in `nodes`.

PoB1 also has tattoo `<Overrides><Override nodeId dn …/>` (PoB1 `PassiveSpec.lua:161-186`).

## 4. `<Items>`, `<ItemSet>`, `<Item>`

PoB2 `Classes/ItemsTab.lua` Load is at 1220-1347 and Save at 1349-1420. PoB1 has the same structure (`ItemsTab.lua` ~1290-1420).

**`<Item id="n" [variant=..]>RAW TEXT</Item>`**

- The body is parsed by `Item:ParseRaw`, which accepts the in-game Ctrl+C text: an optional `Item Class:` line, then `Rarity: X`, the name, and for rare or unique items a base line (PoB2 `Classes/Item.lua:472-545`).
- For NORMAL and MAGIC items, the base is found by an exact or substring match against `data.itemBases` (`Item.lua:1032-1066`).
- `Implicits: n` marks how many mod lines are implicits (`Item.lua:932-934`). PoB's own saves write it (`:2104`).
- An item whose base is not resolved (`item.base == nil`) is **silently dropped** (`ItemsTab.lua:1275-1282`), so any slot pointing at it ends up empty.
- Ids are numbers that you choose. `<ModRange>` children are optional and legacy.

**`<ItemSet id="n" title="…" useSecondWeaponSet="true|false">`**

- Contains `<Slot name="…" itemId="n" [active="true"]/>`. `itemId="0"` means empty (`ItemsTab.lua:1293-1317`).
- Unknown slot names are ignored (`if itemSet[slotName]`).
- PoB2 also has `<RuneSlot slotName runeName/>` and `<SocketIdURL/>`.
- With no ItemSet, a `"Default"` set 1 is created (`:1337-1341`). `activeItemSet` defaults to 1 (`:1342`).

**PoB2 slot names**

- `baseSlots`: `Weapon 1, Weapon 2, Helmet, Body Armour, Gloves, Boots, Amulet, Ring 1, Ring 2, Ring 3, Belt, Charm 1, Charm 2, Charm 3, Flask 1, Flask 2, Arm 1, Arm 2, Leg 1, Leg 2` (`ItemsTab.lua:32`).
- `Weapon 1 Swap` and `Weapon 2 Swap` (`:~239`).
- `<parent> Jewel Socket 1..6`, for items with jewel sockets (`:~219`).
- Rune slots: `Helmet Rune #1`, `Body Armour Rune #1/#2`, `Gloves Rune #1`, `Boots Rune #1` (`:34-40`).
- `Jewel <nodeId>`.

**PoB1 slot names**

- `Weapon 1, Weapon 2, Helmet, Body Armour, Gloves, Boots, Amulet, Ring 1, Ring 2, Ring 3, Belt, Graft 1, Graft 2, Flask 1..5` (PoB1 `ItemsTab.lua:58`).
- `<Weapon> Swap` (`:183`).
- `<slot> Abyssal Socket i` and `<slot> Swap Abyssal Socket i` (`:190`, `:211`).
- `Jewel <nodeId>` (`:264`).

## 5. `<Skills>`, `<SkillSet>`, `<Skill>`, `<Gem>`

PoB2 `Classes/SkillsTab.lua` LoadSkill is at 288-399, Load at 401-449 and Save at 451-520.

`<Skills activeSkillSet defaultGemLevel defaultGemQuality …>` contains `<SkillSet id title>` elements. Bare `<Skill>` elements directly under `Skills` are the old format and go into set 1 (`:427-434`).

**`<Skill>`** (a socket group):

- `enabled="true"`, or the legacy `active="true"`. **The default is disabled**, because it requires `== "true"` (`:294`).
- `includeInFullDPS`, `label`, `groupCount`, `mainActiveSkill` (default 1).
- PoB2 has `set1`/`set2`, the weapon sets the group is active in. A missing value becomes `nil` on load (`:302-303`), and some code checks `== false` while other code checks truthiness (`Modules/CalcSetup.lua:808`, `:1896`). Write `"true"` for both.
- PoB1 has `slot`, the item whose sockets hold the gems (PoB1 `SkillsTab.lua:451`).

**`<Gem>`** attributes:

| Attribute | Notes |
|---|---|
| `gemId` | The gem's **`gameId`**, not the `data.gems` table key. Resolved through `data.gemsByGameId[gemId][variantId]` (`SkillsTab.lua:309-331`; `Modules/Data.lua:1009-1019`). The two can differ: for example the key is `Metadata/Items/Gems/SkillGemExplosiveGrenade` but the gameId is `Metadata/Items/Gem/SkillGemExplosiveGrenade` (singular "Gem"), and Rapid Attacks I has gameId `…/SupportGemMartialTempo` (`Data/Gems.lua:5608-5612`, `:174-178`). |
| `variantId` | Picks the transfigured variant. Without it, PoB takes the first variant (PoB1 also tries matching `skillId`, PoB1 `SkillsTab.lua:470-480`). |
| `skillId` | The granted effect id (e.g. `ExplosiveGrenadePlayer`). Used when there is no `gemId` (`:332-339`). |
| `nameSpec` | The display name. It is the fallback: if neither id resolves, `FindSkillGem(nameSpec)` does a case-insensitive or abbreviation match and reports "Unrecognised" or "Ambiguous" (`:1233-1257`, `:1335-1343`). |
| `level` | **Must be given** for a gem that resolves. `calcLib.validateGemLevel` does `m_max(1, gemInstance.level)` with no nil guard (`Modules/CalcTools.lua:60-76`). Unverified crash. |
| `quality` | Write `"0"` if unknown. |
| `enabled` | Default true when missing (`:344`). |
| `enableGlobal1`, `enableGlobal2`, `count` (default 1), `statSetIndex`, `skillPart`, `skillMinion…`, `corrupted` | Optional. |

So the safest gem carries all of `nameSpec`, `gemId` (= gameId), `variantId`, `skillId` and `level`. An unresolved gem keeps its `nameSpec` and shows an error, but the build still loads.

## 6. `<Config>` and `<ConfigSet>`

PoB2 `Classes/ConfigTab.lua` Load is at 878-976 and Save at 999-1040.

- `<Config activeConfigSet>` contains `<ConfigSet id title>` elements, each holding:
  - `<Input name number|string|boolean/>`
  - `<Placeholder name number|string/>`
  - `<CustomModifierBlock title enabled>text</CustomModifierBlock>`
- An `Input` without a name, or without any of the three value attributes, shows an error and aborts (`:885-906`).
- Bare `Input` elements directly under `Config` are the old format and go into set 1 (`:928-941`).
- `configSetOrderList[index] = id` uses the child's position among *all* children (`:943-945`). Don't mix bare `Input`s with `ConfigSet`s.
- Option names and values live in `Modules/ConfigOptions.lua`. For example, `enemyIsBoss` takes `None`, `Boss`, `Pinnacle` or `Uber` (`:1982`).

## 7. Loadouts: pairing tree, item, skill and config sets

Loadouts are **computed** in `buildMode:SyncLoadouts()` (PoB2 `Modules/Build.lua:637-776`). Nothing is stored for them; they come from set titles.

- In a tree Spec title, `%{([%w,]+)%}` is the link id list: letters, digits and commas, e.g. `Act 1 {1}` or `{1,2}`. The loadout's name is the title with the braces stripped (`:658-683`).
- Item, skill and config set titles are scanned the same way. Each comma-separated id maps to that set (`:686-714`).
- A tree link id becomes a loadout when every other kind either has a set with that id **or has exactly one set** (`oneItem`, `oneSkill`, `oneConfig`; `:651-653`, `:726-732`). The loadout shows as `"<name> {<id>}"`.
- Without braces, a loadout is made only when the tree title **exactly equals** the item, skill and config set titles, or the kind has one set (`:716-723`). A tree that isn't on the latest version gets a `[0.x]` prefix that breaks this match (`:717`).
- Picking a loadout calls `SetActiveSet` for each kind, using the stored set ids.

So for N tree sets sharing one item set, one skill set and one config set, title the trees `Name {1}` … `Name {N}`. Titling the shared sets `… {1,2,…}` is also safe, and is required once a kind has two or more sets.

## 8. Minimal-code checklist

Required:

- the root element
- `Build@targetVersion`
- for each Spec: `treeVersion` and `nodes`, plus `classInternalId` + `ascendancyInternalId` (PoE2) or `classId` + `ascendClassId` (PoE1)
- `level` on each gem
- `enabled="true"` on each Skill group

Optional (PoB fills these in):

- `activeSpec`, `activeItemSet`, `activeSkillSet` and `activeConfigSet` (default 1)
- Notes, Calcs, TreeView, Import, Party
- `masteryEffects`, Overrides, Sockets, WeaponSet*
- an empty ItemSet, SkillSet or ConfigSet (Default ones are created)
- start nodes
