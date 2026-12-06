// Builds the PoE2 game data envoy bundles for translating maxroll gear and skills
// (fiive-dev/envoy#17, #30) from a Path of Building PoE2 checkout plus RePoE's PoE2
// base_items.json and uniques.json. Run after each game patch, then commit the output:
//   node scripts/build-poe2-data.mjs <PathOfBuilding-PoE2 checkout> <dir with base_items.json, uniques.json> [out.json]
// Same inputs give a byte-identical file (no dates; inputs identified by commit and hash).
// Item data (c) Grinding Gear Games, via Path of Building (MIT) and RePoE.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const [pobDir, repoeDir, outArg] = process.argv.slice(2);
if (!pobDir || !repoeDir) throw new Error('usage: build-poe2-data.mjs <pob2 checkout> <repoe dir> [out.json]');
const dataDir = path.join(pobDir, 'src/Data');
const read = (f) => fs.readFileSync(path.join(dataDir, f), 'utf8');

// Splits a Lua table body at top-level commas, keeping quoted strings and nested braces whole.
function topLevel(body) {
  const parts = [];
  let depth = 0, cur = '', q = false;
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (q) { cur += c; if (c === '\\') { cur += body[++i]; } else if (c === '"') q = false; continue; }
    if (c === '"') { q = true; cur += c; continue; }
    if (c === '{') depth++;
    if (c === '}') depth--;
    if (c === ',' && depth === 0) { parts.push(cur.trim()); cur = ''; continue; }
    cur += c;
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts;
}
const unquote = (s) => s.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\');

// Mod id -> its text lines, from every item mod file. The first file to define an id wins.
const mods = {};
for (const f of fs.readdirSync(dataDir).sort().filter((x) => /^Mod.*\.lua$/.test(x) && !/ModCache|ModScalability|ModMap/.test(x))) {
  for (const line of read(f).split('\n')) {
    const m = line.match(/^\t\["([^"]+)"\] = \{(.*)\},?\s*$/);
    if (!m || mods[m[1]]) continue;
    const lines = topLevel(m[2]).filter((p) => p.startsWith('"')).map(unquote);
    if (lines.length) mods[m[1]] = lines;
  }
}

// Gem gameId -> what PoB writes in a <Gem>. The game id (maxroll's gem id) can differ from the table key.
const gems = {};
const gemSrc = read('Gems.lua');
for (const m of gemSrc.matchAll(/\n\t\["([^"]+)"\] = \{\n([\s\S]*?)\n\t\},/g)) {
  const field = (k) => m[2].match(new RegExp(`\\n?\\t\\t${k} = "([^"]*)"`))?.[1];
  const gameId = field('gameId') || m[1];
  gems[gameId] = { name: field('name'), skillId: field('grantedEffectId'), variantId: field('variantId') };
  if (m[1] !== gameId && !gems[m[1]]) gems[m[1]] = gems[gameId];
}

// Unique name -> PoB's item text block (first block wins when a name repeats).
const uniqueText = {};
for (const f of fs.readdirSync(path.join(dataDir, 'Uniques')).sort().filter((x) => x.endsWith('.lua'))) {
  const src = fs.readFileSync(path.join(dataDir, 'Uniques', f), 'utf8');
  for (const m of src.matchAll(/\[\[\n([\s\S]*?)\n\]\]/g)) {
    const name = m[1].split('\n')[0].trim();
    if (!uniqueText[name]) uniqueText[name] = m[1];
  }
}

// Rune and soul core names PoB knows (ModRunes.lua is keyed by name).
const runes = [...read('ModRunes.lua').matchAll(/^\t\["([^"]+)"\] = \{/gm)].map((m) => m[1]);

// Base metadata path -> base name, for item kinds a build can equip or socket.
const KEEP = /^Metadata\/Items\/(Armours|Weapons|Rings|Amulets|Belts|Flasks|Jewels|Quivers|SoulCores|Charms|Talismans|Focus|Offhands)/;
const bases = {};
for (const [p, b] of Object.entries(JSON.parse(fs.readFileSync(path.join(repoeDir, 'base_items.json'), 'utf8')))) {
  if (KEEP.test(p) && b.name) bases[p] = b.name;
}

// Unique art id (maxroll's `unique`) -> unique name. PoB's FlavourText.lua has the ids maxroll uses
// (some end in "_"); RePoE fills the rest.
const uniques = {};
for (const m of read('FlavourText.lua').matchAll(/\["id"\] = "([^"]+)",\s*\["name"\] = "([^"]+)"/g)) uniques[m[1]] = m[2];
for (const u of Object.values(JSON.parse(fs.readFileSync(path.join(repoeDir, 'uniques.json'), 'utf8')))) {
  if (u.visual_identity?.id && u.name && !uniques[u.visual_identity.id]) uniques[u.visual_identity.id] = u.name;
}

// Notable passive id -> name, so an anoint (maxroll's GrantedPassive) becomes "Allocates <name>".
const notables = {};
const treeVersions = fs.readdirSync(path.join(pobDir, 'src/TreeData')).filter((v) => /^\d+_\d+$/.test(v)).sort((a, b) => { const [am, an] = a.split('_').map(Number); const [bm, bn] = b.split('_').map(Number); return am - bm || an - bn; });
for (const v of treeVersions) {
  const f = path.join(pobDir, 'src/TreeData', v, 'tree.lua');
  if (!fs.existsSync(f)) continue;
  for (const m of fs.readFileSync(f, 'utf8').matchAll(/\n\t\t\[(\d+)\]=\{\n([\s\S]*?)\n\t\t\},/g)) {
    if (!/\n\t\t\tisNotable=true/.test('\n' + m[2])) continue;
    const name = m[2].match(/(?:^|\n)\t\t\tname="([^"]+)"/)?.[1];
    if (name) notables[m[1]] = name;
  }
}

let pobCommit = '';
try { pobCommit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: pobDir, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch {}
const hash = (f) => crypto.createHash('sha256').update(fs.readFileSync(path.join(repoeDir, f))).digest('hex').slice(0, 12);
// The newest PoE2 patch this data covers, from PoB's newest tree ("0_5" -> "0.5").
const patch = (treeVersions.at(-1) ?? '0_0').replace('_', '.');
const sorted = (o) => Object.fromEntries(Object.keys(o).sort().map((k) => [k, o[k]]));
const out = {
  source: { pob2: pobCommit, repoe: { base_items: hash('base_items.json'), uniques: hash('uniques.json') } },
  patch,
  mods: sorted(mods), gems: sorted(gems), uniqueText: sorted(uniqueText), runes: [...runes].sort(),
  bases: sorted(bases), uniques: sorted(uniques), notables: sorted(notables),
};
const file = outArg ? path.resolve(outArg) : new URL('../public/data/poe2.json', import.meta.url).pathname;
fs.mkdirSync(path.dirname(file), { recursive: true });
fs.writeFileSync(file, JSON.stringify(out));
console.log(Object.fromEntries(Object.entries(out).map(([k, v]) => [k, typeof v === 'object' ? Object.keys(v).length : v])), fs.statSync(file).size, 'bytes');
