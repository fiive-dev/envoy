# Passive tree link to Path of Building code, and back

Researched 2026-12-05 for a planned browser extension. Sources: Path of Building Community (PoE1) at `dev` commit `c93b63b`, the PoE2 fork at `dev` commit `97b8e1d`, the PoB runtime (SimpleGraphic) at `421d188`, GGG's `skilltree-export` / `atlastree-export` READMEs, GGG's forum and developer docs. pathofexile.com and poeplanner.com themselves could not be fetched from this sandbox (proxy refused), so nothing here was checked against the live tree pages.

## Short answer

**PoE1 passive tree: yes.** An official tree URL (and a poeplanner link) holds the class, ascendancy, node ids, cluster node ids and mastery choices as fixed binary fields. A PoB code is the build XML, zlib-compressed and then encoded as URL-safe base64. Both directions need only plain TypeScript, `atob`/`btoa`, `DataView` and `CompressionStream('deflate')`. Converting from a link to a code needs **no tree data**, because PoB's `<Spec nodes="…">` takes the raw node ids. The one thing you must supply is a `treeVersion` string (for example `3_27`). An official link carries no tree version in its bytes, so it comes from the URL path or defaults to the latest.

**Partly, for the other cases:**
- **Code back to an official link** needs a small table of class-start and ascendancy-start node ids, which the link leaves out. The link also cannot hold jewels, tattoos, PoE2 attribute choices or weapon sets, and it holds at most 255 nodes.
- **Cluster jewel nodes** come through in the bytes, but PoB keeps them only when a matching cluster jewel is socketed in Items. A tree-only build loses them.
- **PoE2: mostly no.** GGG publishes no PoE2 tree link format. The PoE2 fork only reuses the PoE1 codec. PoE2's in-game Build Planner reads a JSON `.build` file keyed by string passive ids, so converting to it does need tree data.
- **Atlas tree: no PoB target.** PoB has no atlas tree. A grep for "atlas" in the fetched PoB files found nothing, so there is nothing for an atlas link to become. The atlas link's byte layout is **unverified**.

## 1. Official PoE1 passive tree URL

Form: `https://www.pathofexile.com/passive-skill-tree/<x.y.z>/<data>`, with a `fullscreen-passive-skill-tree` variant. Ruthless and alternate trees use `/ruthless/`, `/ruthless-alternate/` and `/alternate/` in place of a version, per PoB's comments at [TreeTab.lua L815-822](https://github.com/PathOfBuildingCommunity/PathOfBuilding/blob/c93b63b494cb6751ce61648eacb2d8f1b4fcce0b/src/Classes/TreeTab.lua#L815-L822). PoB reads the tree version from the path with `tree/([0-9]+)%.([0-9]+)%.([0-9]+)/`. When that fails, or the version is out of range, it uses the latest version ([TreeTab.lua L703, L746-760](https://github.com/PathOfBuildingCommunity/PathOfBuilding/blob/c93b63b494cb6751ce61648eacb2d8f1b4fcce0b/src/Classes/TreeTab.lua#L703-L760)).

The `<data>` segment is base64 with `+` written as `-` and `/` written as `_` ([PassiveSpec.lua L499](https://github.com/PathOfBuildingCommunity/PathOfBuilding/blob/c93b63b494cb6751ce61648eacb2d8f1b4fcce0b/src/Classes/PassiveSpec.lua#L499); the same rule is in GGG's [forum post, 2013](https://www.pathofexile.com/forum/view-thread/83305)). Decoding follows [PassiveSpec.lua L498-542](https://github.com/PathOfBuildingCommunity/PathOfBuilding/blob/c93b63b494cb6751ce61648eacb2d8f1b4fcce0b/src/Classes/PassiveSpec.lua#L498-L542), and encoding follows [L545-591](https://github.com/PathOfBuildingCommunity/PathOfBuilding/blob/c93b63b494cb6751ce61648eacb2d8f1b4fcce0b/src/Classes/PassiveSpec.lua#L545-L591). All numbers are big-endian.

| Bytes | Field | Notes |
|---|---|---|
| 0-3 | format version, u32 | Currently 6; PoB rejects anything above 6 (L503-506). Version 2 (2013) had `class, fullscreen` and then nodes until the end of the data. |
| 4 | class id, u8 | Same number as PoB's `classId`; the 2013 post gives 3 = Witch, 1 = Marauder. |
| 5 | ascendancy byte (v4+) | bits 0-1 = `ascendClassId`, bits 2-3 = `secondaryAscendClassId` (L509-511, encoder L546) |
| 6 | node count n, u8 (v5+) | |
| 7.. | n x u16 node ids | Excludes the class-start and ascendancy-start nodes, ids >= 65536, and anything past 255 nodes (encoder [L562](https://github.com/PathOfBuildingCommunity/PathOfBuilding/blob/c93b63b494cb6751ce61648eacb2d8f1b4fcce0b/src/Classes/PassiveSpec.lua#L562)). Mastery nodes are included. |
| next | cluster count m, u8, then m x u16 | Stored as (id - 65536); PoB adds 65536 back (L527-530, [AllocateDecodedNodes L332-349](https://github.com/PathOfBuildingCommunity/PathOfBuilding/blob/c93b63b494cb6751ce61648eacb2d8f1b4fcce0b/src/Classes/PassiveSpec.lua#L332-L349)). |
| next (v6) | mastery count o, u8, then o x (u16 effectId, u16 masteryNodeId) | The effect comes first (L536-540, [AllocateMasteryEffects L351-361](https://github.com/PathOfBuildingCommunity/PathOfBuilding/blob/c93b63b494cb6751ce61648eacb2d8f1b4fcce0b/src/Classes/PassiveSpec.lua#L351-L361)). poedb's PHP example agrees ([poedb API:Passive Skill Tree](https://poedb.tw/API%3APassive_Skill_Tree)). |

Node ids are the `skill` hashes in GGG's tree data ([grindinggear/skilltree-export](https://github.com/grindinggear/skilltree-export)). That README documents the JSON layout but **not** the URL format, so the table above rests on PoB's code, poedb and GGG's 2013 forum post. No official GGG specification of v4-v6 was found.

## 2. poeplanner links

poeplanner publishes no specification that I could find; poeplanner.com was also unreachable from here. PoB's comment at [PassiveSpec.lua L416-436](https://github.com/PathOfBuildingCommunity/PathOfBuilding/blob/c93b63b494cb6751ce61648eacb2d8f1b4fcce0b/src/Classes/PassiveSpec.lua#L416-L436) is the best available description. A poeplanner link is the same base64url scheme, but **little-endian** and covering the whole build:

- `serializationVersion u16, buildType u8, isPoE2 u8`, then TreeBuild: `treeSerializationVersion u16, treeVersion u16, character u8, ascendancy u8, banditChoice u8, nodeCount u16 + u16[], clusterNodeCount u16 + u16[], ascendancyNodeCount u16 + u16[], selectedMasteryEffectCount u16 + {masteryID u16, effectID u16}[], selectedAttributeChoiceCount u16 + {nodeHash u16, choice u8}[]`.
- After the tree come equipment, skills, config and gzip-compressed notes. PoB reads only the tree.
- poeplanner's tree version id maps to a PoB version through `poePlannerVersions` ([GameVersions.lua L238-280](https://github.com/PathOfBuildingCommunity/PathOfBuilding/blob/c93b63b494cb6751ce61648eacb2d8f1b4fcce0b/src/GameVersions.lua#L238-L280)), for example 55 = `3_30` and 43 = `3_27`. Its source is `https://cdn.poeplanner.com/json/versions.json` (not fetched).
- Ascendancy nodes sit in their own array, and the mastery pair order is the reverse of GGG's (L376-381).
- PoB's PoE2 fork reads different offsets (major at byte 4, minor at byte 6, through a small table), and its table only covers old PoE1 minors ([PoE2 PassiveSpec.lua L505-588](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/97b8e1d340ec2a498ac15818885033a1c6370236/src/Classes/PassiveSpec.lua#L505-L588)). Treat poeplanner PoE2 links as **unverified**.

Encoding a poeplanner link means writing the equipment, skill and config sections as well. Their layout is not documented anywhere I found, so **only the decode direction is practical**.

## 3. PoB build XML for a tree-only build with several specs

Root `<PathOfBuilding>`. The `Build` element is loaded first, and every other child is handed to a "saver" by element name: `Tree`, `Items`, `Skills`, `Config`, `Notes` and others ([Build.lua L541-553, L2694-2732](https://github.com/PathOfBuildingCommunity/PathOfBuilding/blob/c93b63b494cb6751ce61648eacb2d8f1b4fcce0b/src/Modules/Build.lua#L2694-L2732)). Sections you leave out are simply skipped.

- **`<Build targetVersion="3_0" …>`.** If `Build` is present without `targetVersion`, the build counts as legacy (`2_6`) and PoB opens the conversion popup ([Build.lua L1145](https://github.com/PathOfBuildingCommunity/PathOfBuilding/blob/c93b63b494cb6751ce61648eacb2d8f1b4fcce0b/src/Modules/Build.lua#L1145), [L107-113](https://github.com/PathOfBuildingCommunity/PathOfBuilding/blob/c93b63b494cb6751ce61648eacb2d8f1b4fcce0b/src/Modules/Build.lua#L107-L113), `liveTargetVersion = "3_0"` at [GameVersions.lua L6](https://github.com/PathOfBuildingCommunity/PathOfBuilding/blob/c93b63b494cb6751ce61648eacb2d8f1b4fcce0b/src/GameVersions.lua#L6)). Omitting `Build` entirely keeps the default `3_0`. Include it anyway with `targetVersion="3_0"`.
- **`<Tree activeSpec="N">`**, holding one `<Spec>` per tree set ([TreeTab.lua L500-547](https://github.com/PathOfBuildingCommunity/PathOfBuilding/blob/c93b63b494cb6751ce61648eacb2d8f1b4fcce0b/src/Classes/TreeTab.lua#L500-L547)).
- **`<Spec>` attributes** (written by [PassiveSpec.lua Save L197-226](https://github.com/PathOfBuildingCommunity/PathOfBuilding/blob/c93b63b494cb6751ce61648eacb2d8f1b4fcce0b/src/Classes/PassiveSpec.lua#L197-L226); read by [Load L103-195](https://github.com/PathOfBuildingCommunity/PathOfBuilding/blob/c93b63b494cb6751ce61648eacb2d8f1b4fcce0b/src/Classes/PassiveSpec.lua#L103-L195)):
  - `treeVersion`: **required in practice.** Leave it out and PoB uses `defaultTreeVersion` = `3_6` (TreeTab L517, GameVersions L17). An unknown value aborts the load with "Unknown Passive Tree Version" (TreeTab L513-516). Valid values are in `treeVersionList` ([GameVersions.lua L11-13](https://github.com/PathOfBuildingCommunity/PathOfBuilding/blob/c93b63b494cb6751ce61648eacb2d8f1b4fcce0b/src/GameVersions.lua#L11-L13)): `3_30` is the latest, and `_ruthless` / `_alternate` variants exist.
  - `classId` and `ascendClassId`: required (load errors without them). `secondaryAscendClassId` is optional.
  - `nodes`: comma-separated decimal ids. Start nodes may be included or left out, because `SelectClass` / `SelectAscendClass` allocate them anyway (L301-303). Cluster nodes use their full id (>= 65536). Ids missing from the tree go to `allocSubgraphNodes` and only appear if a jewel creates them (L316-318).
  - `masteryEffects`: `{masteryNodeId,effectId},…`. A mastery node is allocated only when it has an entry here (L310-313).
  - `clusterHashFormatVersion="2"`: set it. When it is missing and `nodes` is present, PoB treats the spec as the legacy cluster hash format 1 (L106).
  - `title`: the tree set's name. A title containing `{1}` or `{1,2}` links that tree to item, skill and config sets of the same id as a PoB **loadout** ([Build.lua SyncLoadouts L684-730](https://github.com/PathOfBuildingCommunity/PathOfBuilding/blob/c93b63b494cb6751ce61648eacb2d8f1b4fcce0b/src/Modules/Build.lua#L684-L730)). Plain titles are just named tree sets, which works as "stages".
  - Children: `<URL>` (legacy, read only when `nodes` is missing), `<Sockets>` and `<Overrides>` (tattoos) are all optional.
- **PoE2 fork differences** ([PoE2 PassiveSpec.lua Load L117-250, Save L252-370](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/97b8e1d340ec2a498ac15818885033a1c6370236/src/Classes/PassiveSpec.lua#L117-L250)):
  - `classInternalId` and `ascendancyInternalId` are the preferred class fields; `classId` and `ascendClassId` are still read.
  - New children `<WeaponSet1|2 nodes="…">` and `<Overrides><AttributeOverride strNodes dexNodes intNodes/></Overrides>`.
  - Tree versions are `0_1` to `0_5`, with `defaultTreeVersion` = `0_1` ([PoE2 GameVersions.lua L11-15](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/97b8e1d340ec2a498ac15818885033a1c6370236/src/GameVersions.lua#L11-L15)).

## 4. PoB code: compression and encoding

- Export: `common.base64.encode(Deflate(self.build:SaveDB("code"))):gsub("+","-"):gsub("/","_")` ([ImportTab.lua L505](https://github.com/PathOfBuildingCommunity/PathOfBuilding/blob/c93b63b494cb6751ce61648eacb2d8f1b4fcce0b/src/Classes/ImportTab.lua#L505), [Build.lua L2070](https://github.com/PathOfBuildingCommunity/PathOfBuilding/blob/c93b63b494cb6751ce61648eacb2d8f1b4fcce0b/src/Modules/Build.lua#L2070)).
- Import: `Inflate(common.base64.decode(buf:gsub("-","+"):gsub("_","/")))` ([ImportTab.lua L632](https://github.com/PathOfBuildingCommunity/PathOfBuilding/blob/c93b63b494cb6751ce61648eacb2d8f1b4fcce0b/src/Classes/ImportTab.lua#L632)).
- `Deflate` is C code in the runtime: `deflateInit2(…, Z_BEST_COMPRESSION, Z_DEFLATED, MAX_WBITS, …)`, which is the **zlib** format (RFC 1950, header `78 xx`). `Inflate` uses `MAX_WBITS + 32`, so it accepts both zlib and gzip ([ui_api.cpp L1552-1565, L1620](https://github.com/PathOfBuildingCommunity/PathOfBuilding-SimpleGraphic/blob/421d18871cccb2696b5a57e6d72a9fc22fa641ae/ui_api.cpp#L1552-L1620)).
- PoB's base64 writes `=` padding ([runtime/lua/base64.lua L21](https://github.com/PathOfBuildingCommunity/PathOfBuilding/blob/c93b63b494cb6751ce61648eacb2d8f1b4fcce0b/runtime/lua/base64.lua#L21)).

**Browser fit:** `CompressionStream('deflate')` and `DecompressionStream('deflate')` produce and read the zlib format, so they match PoB on both sides. I checked this in Node 22 (same web API): the output starts `78 9c`, and Python's `zlib.decompress` read it back. PoB's level-9 output will differ byte-for-byte from the browser's default level, but either inflates fine. Use `atob`/`btoa` with the `-_` swap; `atob` accepts input without padding.

## 5. Tree data a converter needs

| Direction | Data needed |
|---|---|
| Official link or poeplanner link to PoB code | None. Only a `treeVersion` string: from the URL path, from `poePlannerVersions`, or the latest. Class and ascendancy names (for display) need a small table per version. |
| PoB code to official link | The class-start and ascendancy-start node ids, so they can be dropped (otherwise PoB's own encoder would not output them; how GGG's site treats them is **unverified**). Also a cap of 255 nodes. |
| Checking that nodes exist or connect, or naming them | GGG `data.json` for that version ([skilltree-export](https://github.com/grindinggear/skilltree-export)), or PoB's `src/TreeData/<ver>/tree.lua`. These are several MB per version, so fetch them on demand. |
| PoE2 Build Planner `.build` | A map from numeric hash to string `PassiveSkills` id (for example `strength89`), per [GGG developer docs: Build Planner (PoE2 only)](https://web.poecdn.com/developer/docs/game). **Unverified** whether PoB2's tree data includes that string id. |

## 6. Worked example

Input (PoB's own example link, [TreeTab.lua L817](https://github.com/PathOfBuildingCommunity/PathOfBuilding/blob/c93b63b494cb6751ce61648eacb2d8f1b4fcce0b/src/Classes/TreeTab.lua#L817)):
`https://www.pathofexile.com/passive-skill-tree/3.15.0/AAAABgMADI6-HwKSwQQHLJwtH9-wTLNfKoP3ES3r5AAA`

The decoded bytes `00 00 00 06 | 03 | 00 | 0C | 8E BE 1F 02 …` give version 6, class 3 (Witch), no ascendancy, 12 nodes `[36542, 7938, 37569, 1031, 11420, 11551, 57264, 19635, 24362, 33783, 4397, 60388]`, 0 cluster nodes and 0 masteries. Re-encoding gives back the same string exactly.

The XML below holds two tree sets. "Act 1" takes the first 5 node ids and is for illustration only, so it may not be a connected path. Tree version `3_15` comes from the URL path.

```xml
<?xml version="1.0" encoding="UTF-8"?>
<PathOfBuilding>
<Build level="1" targetVersion="3_0" viewMode="TREE"/>
<Tree activeSpec="2">
<Spec title="Act 1" treeVersion="3_15" classId="3" ascendClassId="0" secondaryAscendClassId="0" clusterHashFormatVersion="2" nodes="1031,7938,11420,36542,37569" masteryEffects=""/>
<Spec title="Act 5" treeVersion="3_15" classId="3" ascendClassId="0" secondaryAscendClassId="0" clusterHashFormatVersion="2" nodes="1031,4397,7938,11420,11551,19635,24362,33783,36542,37569,57264,60388" masteryEffects=""/>
</Tree>
</PathOfBuilding>
```

After `CompressionStream('deflate')` and base64url:

```
eJzFkV9LwzAUxd_7KcJ9jq5Jmv6BpmPKhj6IotVXCentVkhbSbLqvr10MBwTn326h3u4h9_hlsuv3pIJne_GQQG7joHgYMamG7YKXuvNVQ7LKiqfdNg9tjf7zs5OFZVHSSxOaBUwIEG7LYa3U5B4j4FMHX4-jA0qqJ_Xa1hUUVk7RKJN6CZ8-UCjgEMVlbMkoQsWFaxMIHOeQzxLYxKIsdr7-0aBAKK9waG5PW1iIB7NODTaHVa_LGP3PqC70363GV2vfzA5kGFs0CtgsWA0K0ROGUt4TEUqE05FJtMCSK_n-8O6bdEEr-BY5RJa_hN0IorsnJwxKRllRSok5YlIORUiy8V5IyozniY0jUWe_9FuMX9qnhef_wZCc6wc
```

This round-trips through `DecompressionStream` and Python `zlib`. It was **not** loaded in a real PoB, because none can run in this sandbox. The steps, in TypeScript:

```ts
const fromB64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const toB64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_');
// decode: DataView big-endian u32 version, u8 class, u8 asc (asc & 3, (asc >> 2) & 3), u8 n, n x u16,
//         u8 m, m x (u16 + 65536), u8 o, o x {effect u16, node u16}
async function pobCode(xml: string) {
  const z = await new Response(new Blob([xml]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer();
  return toB64url(new Uint8Array(z)); // for large input, build the binary string in chunks, not with spread
}
```

## Unverified or open

- The atlas tree link format (`/atlas-skill-tree/…`): no primary source was found, and PoB has no atlas support to convert into.
- Whether pathofexile.com accepts format versions above 6, or start nodes inside the node list.
- Whether GGG's cluster node ids (stored as id - 65536) match PoB's `clusterHashFormatVersion` 2 hashes.
- poeplanner's own documentation and `versions.json` (host blocked from this sandbox). poeplanner PoE2 links.
- Whether a PoE2 official web tree link exists at all.
