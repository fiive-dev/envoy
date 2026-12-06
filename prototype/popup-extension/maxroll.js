// PROTOTYPE: turns a maxroll planner build into a Path of Building code: trees only (toPobXml),
// or for PoE2 trees, gear and skills paired into loadouts (toPobBuild).
import { itemText, skillGroupsXml, pobSlot, pairWith } from './gear.js';
// Formats: research/maxroll-planner-format.md and research/pob-build-format.md.

// PoE2 class ids in PoB2 (tree 0_5); the class is the ascendancy id without its number ("Mercenary3" -> Mercenary).
const POE2_CLASS = { Witch: 1, Ranger: 2, Warrior: 6, Sorceress: 7, Huntress: 8, Mercenary: 9, Monk: 10, Druid: 11 };
// PoE1: maxroll names the class by its attributes.
const POE1_CLASS = { StrDexInt: 0, Str: 1, Dex: 2, Int: 3, StrDex: 4, StrInt: 5, DexInt: 6 };
const POE1_CLASS_NAME = ['Scion', 'Marauder', 'Ranger', 'Witch', 'Duelist', 'Templar', 'Shadow'];
const POE1_ASC = [
  ['Ascendant', 'Reliquarian', 'Luminary'], ['Juggernaut', 'Berserker', 'Chieftain'], ['Warden', 'Deadeye', 'Pathfinder'],
  ['Occultist', 'Elementalist', 'Necromancer'], ['Slayer', 'Gladiator', 'Champion'], ['Inquisitor', 'Hierophant', 'Guardian'],
  ['Assassin', 'Trickster', 'Saboteur'],
];
const POE2_ASC_NAME = {
  Witch1: 'Infernalist', Witch2: 'Blood Mage', Witch3: 'Lich', Witch3b: 'Abyssal Lich', Ranger1: 'Deadeye', Ranger3: 'Pathfinder',
  Warrior1: 'Titan', Warrior2: 'Warbringer', Warrior3: 'Smith of Kitava', Sorceress1: 'Stormweaver', Sorceress2: 'Chronomancer',
  Sorceress3: 'Disciple of Varashta', Huntress1: 'Amazon', Huntress2: 'Spirit Walker', Huntress3: 'Ritualist',
  Mercenary1: 'Tactician', Mercenary2: 'Witchhunter', Mercenary3: 'Gemling Legionnaire', Monk1: 'Martial Artist', Monk2: 'Invoker',
  Monk3: 'Acolyte of Chayula', Druid1: 'Oracle', Druid2: 'Shaman',
};
const POE2_TREES = ['0_1', '0_2', '0_3', '0_4', '0_5'];

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export async function loadProfile(game, id) {
  const res = await fetch(`https://planners.maxroll.gg/profiles/load/${game}/${id}`);
  if (!res.ok) throw new Error(`maxroll planner ${id}: ${res.status}`);
  const j = await res.json();
  return { name: j.name, game, id, data: typeof j.data === 'string' ? JSON.parse(j.data) : j.data };
}

// Replays a passive variant's history into allocated nodes (and PoE2 weapon-set nodes).
function replay(history) {
  const nodes = new Set();
  const sets = { 1: new Set(), 2: new Set() };
  for (const h of history || []) {
    if (typeof h === 'number') nodes.add(h);
    else if (h && typeof h === 'object') {
      for (const n of h.add || []) nodes.add(n);
      for (const n of h.remove || []) { nodes.delete(n); sets[1].delete(n); sets[2].delete(n); }
      // PoE2 {id, set}: read here as a node allocated to weapon set 1 or 2 (unverified).
      if (typeof h.id === 'number') { nodes.add(h.id); if (sets[h.set]) sets[h.set].add(h.id); }
    }
  }
  return { nodes: [...nodes], sets: { 1: [...sets[1]].filter((n) => nodes.has(n)), 2: [...sets[2]].filter((n) => nodes.has(n)) } };
}

// PoB2's numeric ascendClassId: the ascendancy's position in its class, per tree version
// (research/pob-build-format.md). PoB itself keys on ascendancyInternalId; pobb.in reads the number.
const POE2_ASC_POS = {
  '0_5': { Witch1: 1, Witch2: 2, Witch3: 3, Witch3b: 4, Ranger1: 1, Ranger3: 2, Warrior1: 1, Warrior2: 2, Warrior3: 3,
    Sorceress1: 1, Sorceress2: 2, Sorceress3: 3, Huntress1: 1, Huntress2: 2, Huntress3: 3, Mercenary1: 1, Mercenary2: 2,
    Mercenary3: 3, Monk1: 1, Monk2: 2, Monk3: 3, Druid1: 1, Druid2: 2 },
  '0_4': { Huntress1: 1, Huntress3: 2, Monk2: 1, Monk3: 2 },
};
const ascPos = (tv, asc) => POE2_ASC_POS[tv]?.[asc] ?? POE2_ASC_POS['0_5'][asc] ?? 0;

// The official tree link PoB2 writes into every spec (PassiveSpec.lua EncodeURL). pobb.in only draws
// a tree preview when the spec has one starting https://www.pathofexile.com.
export function officialTreeUrl(classId, ascId, nodes) {
  const ids = [...new Set(nodes)].filter((n) => n < 65536).sort((a, b) => a - b).slice(0, 255);
  const bytes = [0, 0, 0, 6, classId, ascId, ids.length];
  for (const n of ids) bytes.push(n >> 8, n & 255);
  bytes.push(0, 0); // no cluster nodes, no masteries
  return 'https://www.pathofexile.com/passive-skill-tree/' + btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_');
}

function poe2Spec(title, profile, variant, sockets = []) {
  const asc = profile.ascendancy || '';
  const cls = asc.replace(/\d+\w?$/, '');
  const classId = POE2_CLASS[cls];
  if (!classId) throw new Error(`unknown PoE2 class for "${profile.class}" / "${asc}"`);
  const v = Math.floor((profile.version || 500) / 100);
  const tv = POE2_TREES[Math.min(Math.max(v, 1), POE2_TREES.length) - 1];
  const { nodes, sets } = replay(variant.history);
  const attr = { 0: [], 1: [], 2: [] };
  for (const [n, a] of Object.entries(variant.attributes || {})) if (nodes.includes(+n) && attr[a]) attr[a].push(n);
  const ascId = ascPos(tv, asc);
  return `<Spec title="${esc(title)}" treeVersion="${tv}" classId="${classId}" ascendClassId="${ascId}" classInternalId="${classId}" ascendancyInternalId="${esc(asc)}" secondaryAscendClassId="0" nodes="${nodes.join(',')}" masteryEffects="">
      <URL>${officialTreeUrl(classId, ascId, nodes)}</URL>
      ${sets[1].length ? `<WeaponSet1 nodes="${sets[1].join(',')}"/>` : ''}${sets[2].length ? `<WeaponSet2 nodes="${sets[2].join(',')}"/>` : ''}
      <Sockets>${sockets.map(([n, id]) => `<Socket nodeId="${n}" itemId="${id}"/>`).join('')}</Sockets><Overrides><AttributeOverride strNodes="${attr[0].join(',')}" dexNodes="${attr[1].join(',')}" intNodes="${attr[2].join(',')}"/></Overrides>
    </Spec>`;
}

function poe1Spec(title, cls, ascName, version, nodes) {
  const classId = POE1_CLASS[cls];
  if (classId == null) throw new Error(`unknown PoE1 class "${cls}"`);
  const ascId = POE1_ASC[classId].indexOf(ascName) + 1; // 0 = none
  const tv = version >= 1000 ? `3_${Math.floor(version / 10) % 100}` : `3_${version % 100}`;
  // Masteries are left out: maxroll stores an index into the node's effects, which needs tree data.
  return `<Spec title="${esc(title)}" treeVersion="${tv}" classId="${classId}" ascendClassId="${ascId}" secondaryAscendClassId="0" nodes="${nodes.join(',')}" masteryEffects=""><URL>${officialTreeUrl(classId, ascId, nodes)}</URL><Sockets/></Spec>`;
}

// One tree set per passive variant, titled "Profile · Variant {n}" so later gear and skill sets can pair by {n}.
// pobb.in's parser (Dav1dde/pasteofexile pob/src/serde/model.rs) requires Build mainSocketGroup,
// at least one Build child, and a Skills element; empty Items and Config match what PoB writes.
export function toPobXml(p) {
  const d = p.data;
  const specs = [];
  let active = 1;
  let className = '', ascName = '', level = 1;
  const tag = () => ` {${specs.length + 1}}`;
  if (p.game === 'poe2') {
    (d.profiles || []).forEach((prof, pi) => {
      const vars = prof.passives?.variants || [];
      if (pi === d.activeProfile) active = specs.length + 1 + (prof.passives?.active || 0);
      for (const v of vars) {
        const name = vars.length > 1 || v.name !== prof.name ? `${prof.name} · ${v.name}` : prof.name;
        specs.push(poe2Spec(name + tag(), prof, v));
      }
      // The build header follows the guide's active profile (else the first).
      if (!className || pi === d.activeProfile) { ascName = POE2_ASC_NAME[prof.ascendancy] || ''; className = (prof.ascendancy || '').replace(/\d+\w?$/, ''); level = prof.level || 1; }
    });
  } else {
    // PoE1 guide embeds: passive embeds hold variants; ascendancy embeds hold steps of ascendancy nodes.
    const ascEmbeds = (d.embeds || []).filter((e) => e.type === 'ascendancy');
    for (const e of (d.embeds || []).filter((x) => x.type === 'passives')) {
      const asc = ascEmbeds[0];
      const ascNodes = asc?.steps?.length ? asc.steps[asc.steps.length - 1] : [];
      for (const v of e.variants || []) {
        const { nodes } = replay(v.history);
        specs.push(poe1Spec(`${v.name || e.name}${tag()}`, e.charClass, asc?.ascendancy, v.version || 3290, [...nodes, ...ascNodes]));
      }
      if (!className) { className = POE1_CLASS_NAME[POE1_CLASS[e.charClass]] || ''; ascName = asc?.ascendancy || ''; }
    }
    // PoE1 planner documents use profiles like PoE2.
    for (const prof of d.profiles || []) {
      for (const v of prof.passives?.variants || []) {
        const { nodes } = replay(v.history);
        specs.push(poe1Spec(`${prof.name} · ${v.name}${tag()}`, prof.class, prof.ascendancy, v.version || prof.version || 3290, nodes));
      }
    }
  }
  if (!specs.length) throw new Error('no passive trees in this maxroll build');
  const root = p.game === 'poe2' ? 'PathOfBuilding2' : 'PathOfBuilding';
  return `<?xml version="1.0" encoding="UTF-8"?>
<${root}>
  <Build targetVersion="${p.game === 'poe2' ? '0_1' : '3_0'}" level="${level}" viewMode="TREE" className="${esc(className)}" ascendClassName="${esc(ascName)}" mainSocketGroup="1" characterLevelAutoMode="false">
    <TimelessData/>
  </Build>
  <Tree activeSpec="${Math.min(active, specs.length)}">
    ${specs.join('\n    ')}
  </Tree>
  <Skills activeSkillSet="1"><SkillSet id="1"/></Skills>
  <Items activeItemSet="1"><ItemSet id="1"/></Items>
  <Config activeConfigSet="1"><ConfigSet id="1"/></Config>
  <Notes>Trees from the maxroll planner "${esc(p.name)}": https://maxroll.gg/${p.game}/planner/${esc(p.id)}</Notes>
</${root}>`;
}

// PoE2 trees, gear and skills as one PoB build, one loadout per pairing (fiive-dev/envoy#15, #17).
// Within a profile, the longest of trees, gear sets and skill steps names the loadouts; the others pair by
// name, then shared words, then position, else the profile's active one. Returns { xml, unmatched }.
export function toPobBuild(p, data) {
  if (p.game !== 'poe2') throw new Error('gear and skills are PoE2 only for now');
  const d = p.data;
  const specs = [], itemSets = [], skillSets = [], unmatched = [];
  const itemIds = new Map(); // maxroll item id -> PoB item id
  const itemXml = [];
  let active = 1, className = '', ascName = '', level = 1;
  const missFor = (where) => (what) => { const line = `${where}: ${what}`; if (!unmatched.includes(line)) unmatched.push(line); };

  const pobItem = (mid, where) => {
    if (itemIds.has(mid)) return itemIds.get(mid);
    const it = d.items?.[mid];
    const text = it && itemText(it, data, missFor(where));
    if (!text) { itemIds.set(mid, null); return null; }
    const id = itemIds.size + 1;
    itemIds.set(mid, id);
    itemXml.push(`<Item id="${id}">\n${esc(text)}\n</Item>`);
    return id;
  };

  (d.profiles || []).forEach((prof, pi) => {
    const trees = prof.passives?.variants || [];
    const eqs = prof.equipment?.variants || [];
    const steps = prof.skills?.steps || [];
    const hasSkills = (s) => (s.skills || []).some((g) => g.gems?.length);
    const defTree = trees[prof.passives?.active || 0] || trees[0];
    const defEq = eqs[prof.equipment?.active || 0] || eqs[0];
    const defStep = [...steps].reverse().find(hasSkills) || steps[0];
    const count = Math.max(trees.length, eqs.length, steps.length);
    const namer = trees.length === count ? trees : eqs.length === count ? eqs : steps;
    if (!className || pi === d.activeProfile) { ascName = POE2_ASC_NAME[prof.ascendancy] || ''; className = (prof.ascendancy || '').replace(/\d+\w?$/, ''); level = prof.level || 1; }
    for (let i = 0; i < count; i++) {
      const name = (namer[i].name || prof.name).trim();
      const tree = trees.length === count ? trees[i] : pairWith(trees, name, i, count, defTree);
      const eq = eqs.length === count ? eqs[i] : pairWith(eqs, name, i, count, defEq);
      const step = steps.length === count && hasSkills(steps[i]) ? steps[i] : pairWith(steps, name, i, count, defStep, hasSkills);
      if (!tree) continue;
      const n = specs.length + 1;
      const title = `${count > 1 || name !== prof.name ? `${prof.name} · ${name}` : prof.name} {${n}}`;
      if (pi === d.activeProfile && tree === defTree && (eq === defEq || !eq) && active === 1) active = n;
      const where = `${prof.name} · ${name}`;
      const jewels = Object.entries(tree.jewels || {}).map(([node, mid]) => [node, pobItem(mid, `${where} · jewel`)]).filter(([, id]) => id);
      specs.push(poe2Spec(title, prof, tree, jewels));
      const slots = Object.entries(eq?.items || {}).map(([slot, mid]) => {
        const s = pobSlot(slot);
        if (!s) { missFor(where)(`slot ${slot}`); return ''; }
        const id = pobItem(mid, `${where} · ${s}`);
        return id ? `<Slot name="${s}" itemId="${id}"/>` : '';
      }).join('');
      itemSets.push(`<ItemSet id="${n}" title="${esc(title)}" useSecondWeaponSet="false">${slots}</ItemSet>`);
      skillSets.push(`<SkillSet id="${n}" title="${esc(title)}">\n      ${skillGroupsXml(step, data, missFor(where), esc)}\n    </SkillSet>`);
    }
  });
  if (!specs.length) throw new Error('no passive trees in this maxroll build');
  const notes = [`Built from the maxroll planner "${p.name}": https://maxroll.gg/poe2/planner/${p.id}`,
    unmatched.length ? `\nNot translated (check the guide):\n${unmatched.map((u) => '- ' + u).join('\n')}` : '\nEverything in the planner was translated.'].join('\n');
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<PathOfBuilding2>
  <Build targetVersion="0_1" level="${level}" viewMode="ITEMS" className="${esc(className)}" ascendClassName="${esc(ascName)}" mainSocketGroup="1" characterLevelAutoMode="false">
    <TimelessData/>
  </Build>
  <Tree activeSpec="${active}">
    ${specs.join('\n    ')}
  </Tree>
  <Skills activeSkillSet="${active}">
    ${skillSets.join('\n    ')}
  </Skills>
  <Items activeItemSet="${active}" useSecondWeaponSet="false">
    ${itemXml.join('\n    ')}
    ${itemSets.join('\n    ')}
  </Items>
  <Config activeConfigSet="1"><ConfigSet id="1"/></Config>
  <Notes>${esc(notes)}</Notes>
</PathOfBuilding2>`;
  return { xml, unmatched };
}

export async function encodePob(xml) {
  const cs = new CompressionStream('deflate');
  const w = cs.writable.getWriter();
  w.write(new TextEncoder().encode(xml));
  w.close();
  const bytes = new Uint8Array(await new Response(cs.readable).arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_');
}
