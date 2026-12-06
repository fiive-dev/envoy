// Turns a maxroll planner build into Path of Building XML: trees only, one
// tree spec per passive variant, grouped into stages (fiive-dev/envoy#16, #29).
// Formats: research/maxroll-planner-format.md, research/pob-build-format.md.
// pobb.in needs Build@mainSocketGroup with a child, a Skills section, and an
// official pathofexile.com <URL> on every spec to draw its preview (#16).

import { escapeXml as esc } from './xml';
import { itemText, pairWith, pobSlot, skillGroupsXml, type GameData, type PlannerItem, type SkillStep } from './gear';

export type PlannerGame = 'poe' | 'poe2';

export interface Planner {
  game: PlannerGame;
  id: string;
  name: string;
  /** The wrapper's `data`, parsed. */
  data: PlannerData;
}

interface Variant { name?: string; version?: number; history?: unknown[]; attributes?: Record<string, number> }
interface Variant2 extends Variant { jewels?: Record<string, unknown> }
interface EquipmentVariant { name?: string; items?: Record<string, unknown> }
interface Profile {
  name?: string; class?: string; ascendancy?: string; version?: number; level?: number; hidden?: boolean;
  passives?: { active?: number; variants?: Variant2[] };
  equipment?: { active?: number; variants?: EquipmentVariant[] };
  skills?: { steps?: SkillStep[] };
}
interface Embed { type?: string; name?: string; charClass?: string; ascendancy?: string; variants?: Variant[]; steps?: number[][] }
export interface PlannerData { profiles?: Profile[]; embeds?: Embed[]; activeProfile?: number; items?: Record<string, PlannerItem> }

export class PlannerError extends Error {}

/** Reads the planner endpoint's reply. The wrapper's `data` is a JSON string. */
export function parsePlanner(game: PlannerGame, id: string, reply: unknown): Planner {
  if (typeof reply !== 'object' || reply === null) throw new PlannerError('not a planner');
  const r = reply as { name?: unknown; data?: unknown };
  let data: unknown = r.data;
  if (typeof data === 'string') {
    try { data = JSON.parse(data); } catch { throw new PlannerError('planner data is not JSON'); }
  }
  if (typeof data !== 'object' || data === null) throw new PlannerError('planner has no data');
  return { game, id, name: typeof r.name === 'string' ? r.name : 'maxroll planner', data: data as PlannerData };
}

// PoE2 class ids in PoB2 (tree 0_5); the class is the ascendancy id without its number.
const POE2_CLASS: Record<string, number> = { Witch: 1, Ranger: 2, Warrior: 6, Sorceress: 7, Huntress: 8, Mercenary: 9, Monk: 10, Druid: 11 };
const POE2_ASC_NAME: Record<string, string> = {
  Witch1: 'Infernalist', Witch2: 'Blood Mage', Witch3: 'Lich', Witch3b: 'Abyssal Lich', Ranger1: 'Deadeye', Ranger3: 'Pathfinder',
  Warrior1: 'Titan', Warrior2: 'Warbringer', Warrior3: 'Smith of Kitava', Sorceress1: 'Stormweaver', Sorceress2: 'Chronomancer',
  Sorceress3: 'Disciple of Varashta', Huntress1: 'Amazon', Huntress2: 'Spirit Walker', Huntress3: 'Ritualist',
  Mercenary1: 'Tactician', Mercenary2: 'Witchhunter', Mercenary3: 'Gemling Legionnaire', Monk1: 'Martial Artist', Monk2: 'Invoker',
  Monk3: 'Acolyte of Chayula', Druid1: 'Oracle', Druid2: 'Shaman',
};
// PoB2's numeric ascendClassId (position in its class) per tree version; PoB keys on the internal id.
const POE2_ASC_POS: Record<string, Record<string, number>> = {
  '0_5': { Witch1: 1, Witch2: 2, Witch3: 3, Witch3b: 4, Ranger1: 1, Ranger3: 2, Warrior1: 1, Warrior2: 2, Warrior3: 3,
    Sorceress1: 1, Sorceress2: 2, Sorceress3: 3, Huntress1: 1, Huntress2: 2, Huntress3: 3, Mercenary1: 1, Mercenary2: 2,
    Mercenary3: 3, Monk1: 1, Monk2: 2, Monk3: 3, Druid1: 1, Druid2: 2 },
  '0_4': { Huntress1: 1, Huntress3: 2, Monk2: 1, Monk3: 2 },
};
/** Tree versions envoy knows. A newer planner gets the latest, with a note. */
export const POE2_TREES = ['0_1', '0_2', '0_3', '0_4', '0_5'];
export const POE1_LATEST_TREE = 30;

// PoE1: maxroll names the class by its attributes.
const POE1_CLASS: Record<string, number> = { StrDexInt: 0, Str: 1, Dex: 2, Int: 3, StrDex: 4, StrInt: 5, DexInt: 6 };
const POE1_CLASS_NAME = ['Scion', 'Marauder', 'Ranger', 'Witch', 'Duelist', 'Templar', 'Shadow'];
const POE1_ASC = [
  ['Ascendant', 'Reliquarian', 'Luminary'], ['Juggernaut', 'Berserker', 'Chieftain'], ['Warden', 'Deadeye', 'Pathfinder'],
  ['Occultist', 'Elementalist', 'Necromancer'], ['Slayer', 'Gladiator', 'Champion'], ['Inquisitor', 'Hierophant', 'Guardian'],
  ['Assassin', 'Trickster', 'Saboteur'],
];

const isNode = (n: unknown): n is number => Number.isInteger(n) && (n as number) > 0 && (n as number) < 1_000_000;
/** Own-property lookup, so planner text like "constructor" finds nothing. */
const own = <T>(table: Record<string, T>, key: unknown): T | undefined =>
  typeof key === 'string' && Object.hasOwn(table, key) ? table[key] : undefined;
const wholeIn = (n: unknown, min: number, max: number, fallback: number) =>
  Number.isInteger(n) && (n as number) >= min && (n as number) <= max ? (n as number) : fallback;
/** Most trees and nodes per planner, so a crafted planner can't make a huge build. */
export const MAX_TREES = 100;
const MAX_NODES = 2000;

/** Replays a variant's history into its allocated nodes and PoE2 weapon-set nodes. */
export function replay(history: unknown[] = []) {
  const nodes = new Set<number>();
  const sets: Record<number, Set<number>> = { 1: new Set(), 2: new Set() };
  for (const h of history) {
    if (isNode(h)) nodes.add(h);
    else if (h && typeof h === 'object') {
      const e = h as { add?: unknown[]; remove?: unknown[]; id?: unknown; set?: unknown };
      for (const n of e.add ?? []) if (isNode(n)) nodes.add(n);
      for (const n of e.remove ?? []) if (isNode(n)) { nodes.delete(n); sets[1]!.delete(n); sets[2]!.delete(n); }
      // {id, set}: a node taken for weapon set 1 or 2 (unverified reading).
      if (isNode(e.id)) { nodes.add(e.id); if (e.set === 1 || e.set === 2) sets[e.set]!.add(e.id); }
    }
  }
  return { nodes: [...nodes].slice(0, MAX_NODES), sets: { 1: [...sets[1]!].filter((n) => nodes.has(n)), 2: [...sets[2]!].filter((n) => nodes.has(n)) } };
}

const b64url = (bytes: number[]) => {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_');
};

/** The official tree link PoB writes in every spec (PassiveSpec EncodeURL); pobb.in draws its preview from it. */
export function officialTreeUrl(classId: number, ascId: number, nodes: number[]): string {
  const ids = [...new Set(nodes)].filter((n) => n < 65536).sort((a, b) => a - b).slice(0, 255);
  const bytes = [0, 0, 0, 6, classId, ascId, ids.length];
  for (const n of ids) bytes.push(n >> 8, n & 255);
  bytes.push(0, 0); // no cluster nodes, no masteries
  return 'https://www.pathofexile.com/passive-skill-tree/' + b64url(bytes);
}

export interface TreesResult {
  xml: string;
  /** How many trees became loadouts. */
  trees: number;
  /** Things the reader should know, also written in the build's Notes. */
  notes: string[];
}

function poe2Spec(title: string, profile: Profile, variant: Variant, notes: string[], sockets: [string, number][] = []) {
  const asc = profile.ascendancy ?? '';
  const cls = asc.replace(/\d+\w?$/, '');
  const classId = own(POE2_CLASS, cls);
  if (!classId) throw new PlannerError(`unknown PoE2 class "${asc}"`);
  const major = Math.floor(wholeIn(profile.version, 100, 9999, 500) / 100);
  if (major > POE2_TREES.length) {
    const note = `This planner is for patch 0.${major}; envoy knows trees up to ${POE2_TREES.at(-1)!.replace('_', '.')}, so trees use that version.`;
    if (!notes.includes(note)) notes.push(note);
  }
  const tv = POE2_TREES[Math.min(Math.max(major, 1), POE2_TREES.length) - 1]!;
  const { nodes, sets } = replay(variant.history);
  const attr: Record<number, string[]> = { 0: [], 1: [], 2: [] };
  for (const [n, a] of Object.entries(variant.attributes ?? {})) {
    if ((a === 0 || a === 1 || a === 2) && /^\d+$/.test(n) && nodes.includes(Number(n))) attr[a]!.push(n);
  }
  const ascId = own(POE2_ASC_POS[tv] ?? {}, asc) ?? own(POE2_ASC_POS['0_5']!, asc) ?? 0;
  return `<Spec title="${esc(title)}" treeVersion="${tv}" classId="${classId}" ascendClassId="${ascId}" classInternalId="${classId}" ascendancyInternalId="${esc(asc)}" secondaryAscendClassId="0" nodes="${nodes.join(',')}" masteryEffects="">
      <URL>${officialTreeUrl(classId, ascId, nodes)}</URL>
      ${sets[1].length ? `<WeaponSet1 nodes="${sets[1].join(',')}"/>` : ''}${sets[2].length ? `<WeaponSet2 nodes="${sets[2].join(',')}"/>` : ''}
      <Sockets>${sockets.map(([n, id]) => `<Socket nodeId="${n}" itemId="${id}"/>`).join('')}</Sockets><Overrides><AttributeOverride strNodes="${attr[0]!.join(',')}" dexNodes="${attr[1]!.join(',')}" intNodes="${attr[2]!.join(',')}"/></Overrides>
    </Spec>`;
}

function poe1TreeVersion(version: unknown, notes: string[]) {
  const v = wholeIn(version, 300, 9999, 3290);
  const minor = v >= 1000 ? Math.floor(v / 10) % 100 : v % 100;
  if (minor > POE1_LATEST_TREE) {
    const note = `This planner is for patch 3.${minor}; envoy knows trees up to 3.${POE1_LATEST_TREE}, so trees use that version.`;
    if (!notes.includes(note)) notes.push(note);
  }
  return `3_${Math.min(Math.max(minor, 0), POE1_LATEST_TREE)}`;
}

function poe1Spec(title: string, cls: string | undefined, ascName: string | undefined, version: unknown, nodes: number[], notes: string[]) {
  const classId = own(POE1_CLASS, cls);
  if (classId === undefined) throw new PlannerError(`unknown PoE1 class "${cls ?? ''}"`);
  const ascId = POE1_ASC[classId]!.indexOf(String(ascName ?? '')) + 1; // 0 = none
  return `<Spec title="${esc(title)}" treeVersion="${poe1TreeVersion(version, notes)}" classId="${classId}" ascendClassId="${ascId}" secondaryAscendClassId="0" nodes="${nodes.join(',')}" masteryEffects=""><URL>${officialTreeUrl(classId, ascId, nodes)}</URL><Sockets/></Spec>`;
}

const plannerPage = (p: Planner) => `https://maxroll.gg/${p.game}/planner/${p.id}`;

/** One tree spec per passive variant, titled "Stage · Variant {n}" so gear and skills can pair by {n}. */
export function plannerTrees(p: Planner): TreesResult {
  const d = p.data;
  const specs: string[] = [];
  const notes: string[] = [];
  let active = 1;
  let className = '';
  let ascName = '';
  let level = 1;
  const tag = () => ` {${specs.length + 1}}`;
  const profiles = (d.profiles ?? []).filter((x) => !x.hidden);

  if (p.game === 'poe2') {
    profiles.forEach((prof) => {
      const vars = prof.passives?.variants ?? [];
      const isActive = d.profiles?.indexOf(prof) === d.activeProfile;
      if (isActive) active = specs.length + 1 + Math.min(wholeIn(prof.passives?.active, 0, 1000, 0), Math.max(vars.length - 1, 0));
      for (const v of vars) {
        const stage = prof.name ?? 'Profile';
        const name = vars.length > 1 || v.name !== stage ? `${stage} · ${v.name ?? 'Tree'}` : stage;
        specs.push(poe2Spec(name + tag(), prof, v, notes));
      }
      if (!className || isActive) {
        ascName = own(POE2_ASC_NAME, prof.ascendancy) ?? '';
        className = String(prof.ascendancy ?? '').replace(/\d+\w?$/, '');
        level = wholeIn(prof.level, 1, 100, 1);
      }
    });
  } else {
    let masteries = false;
    // Guide embeds: passive embeds hold variants; an ascendancy embed holds steps of ascendancy nodes.
    const ascEmbed = (d.embeds ?? []).find((e) => e.type === 'ascendancy');
    const ascNodes = ascEmbed?.steps?.length ? ascEmbed.steps[ascEmbed.steps.length - 1]!.filter(isNode) : [];
    for (const e of (d.embeds ?? []).filter((x) => x.type === 'passives')) {
      for (const v of e.variants ?? []) {
        masteries ||= Object.keys((v as { masteries?: object }).masteries ?? {}).length > 0;
        const { nodes } = replay(v.history);
        const title = e.name && v.name ? `${e.name} · ${v.name}` : v.name ?? e.name ?? 'Tree';
        specs.push(poe1Spec(title + tag(), e.charClass, ascEmbed?.ascendancy, v.version, [...nodes, ...ascNodes], notes));
      }
      if (!className) { className = POE1_CLASS_NAME[own(POE1_CLASS, e.charClass) ?? -1] ?? ''; ascName = String(ascEmbed?.ascendancy ?? ''); }
    }
    // Full PoE1 planners use profiles, like PoE2.
    for (const prof of profiles) {
      for (const v of prof.passives?.variants ?? []) {
        masteries ||= Object.keys((v as { masteries?: object }).masteries ?? {}).length > 0;
        const { nodes } = replay(v.history);
        specs.push(poe1Spec(`${prof.name ?? 'Profile'} · ${v.name ?? 'Tree'}${tag()}`, prof.class, prof.ascendancy, v.version ?? prof.version, nodes, notes));
      }
      if (!className) {
        className = POE1_CLASS_NAME[own(POE1_CLASS, prof.class) ?? -1] ?? '';
        ascName = String(prof.ascendancy ?? '');
        level = wholeIn(prof.level, 1, 100, 1);
      }
    }
    if (masteries) notes.push('Masteries are left out: maxroll stores them in a form that needs tree data.');
  }
  if (!specs.length) throw new PlannerError('no passive trees in this maxroll planner');
  if (specs.length > MAX_TREES) throw new PlannerError(`more than ${MAX_TREES} trees`);

  const root = p.game === 'poe2' ? 'PathOfBuilding2' : 'PathOfBuilding';
  const notesText = [`Trees from the maxroll planner "${p.name}": ${plannerPage(p)}`, ...notes].join('\n\n');
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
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
  <Notes>${esc(notesText)}</Notes>
</${root}>`;
  return { xml, trees: specs.length, notes };
}

/** The PoE2 patch a planner is for ("0.4"), from its profiles' version (major * 10000 + minor * 100 + fix). */
export function plannerPatch(p: Planner): string | null {
  const v = (p.data.profiles ?? []).map((x) => wholeIn(x.version, 100, 999999, 0)).filter(Boolean);
  if (!v.length) return null;
  const top = Math.max(...v);
  return `${Math.floor(top / 10000)}.${Math.floor(top / 100) % 100}`;
}

/** Compares patches like "0.10" and "1.0" by major, then minor. */
export function patchNewer(a: string, b: string): boolean {
  const [am = 0, an = 0] = a.split('.').map(Number);
  const [bm = 0, bn = 0] = b.split('.').map(Number);
  return am !== bm ? am > bm : an > bn;
}

export interface FullBuildResult extends TreesResult {
  /** Gear, gems and anything else not matched to the game data; listed in Notes too. */
  unmatched: string[];
}

/**
 * PoE2 trees, gear and skills as one PoB build, one loadout per pairing (#15, #17):
 * within a profile, the longest of trees, gear sets and skill steps names the loadouts;
 * the others pair by name, then shared words, then position, else the profile's active one.
 */
export function plannerBuild(p: Planner, data: GameData): FullBuildResult {
  if (p.game !== 'poe2') throw new PlannerError('gear and skills are PoE2 only for now');
  const d = p.data;
  const specs: string[] = [];
  const itemSets: string[] = [];
  const skillSets: string[] = [];
  const unmatched: string[] = [];
  const notes: string[] = [];
  const itemIds = new Map<string, number | null>();
  const itemXml: string[] = [];
  let active = 1;
  let className = '';
  let ascName = '';
  let level = 1;
  const missFor = (where: string) => (what: string) => {
    const line = `${where}: ${what}`.replace(/[\r\n]+/g, ' ').slice(0, 200);
    if (!unmatched.includes(line) && unmatched.length < 500) unmatched.push(line);
  };

  const pobItem = (mid: unknown, where: string) => {
    const key = String(mid);
    if (itemIds.has(key)) return itemIds.get(key)!;
    const it = d.items && Object.hasOwn(d.items, key) ? d.items[key] : undefined;
    const text = it && typeof it === 'object' ? itemText(it, data, missFor(where)) : null;
    if (!text) { itemIds.set(key, null); if (!it) missFor(where)(`item ${key}`); return null; }
    const id = itemXml.length + 1;
    itemIds.set(key, id);
    itemXml.push(`<Item id="${id}">\n${esc(text)}\n</Item>`);
    return id;
  };

  const profiles = (d.profiles ?? []).filter((x) => !x.hidden);
  for (const prof of profiles) {
    const isActive = d.profiles?.indexOf(prof) === d.activeProfile;
    const stage = prof.name ?? 'Profile';
    const trees = prof.passives?.variants ?? [];
    const eqs = prof.equipment?.variants ?? [];
    const steps = prof.skills?.steps ?? [];
    const hasSkills = (s: SkillStep) => (s.skills ?? []).some((g) => g.gems?.length);
    const defTree = trees[wholeIn(prof.passives?.active, 0, 1000, 0)] ?? trees[0];
    const defEq = eqs[wholeIn(prof.equipment?.active, 0, 1000, 0)] ?? eqs[0];
    const defStep = [...steps].reverse().find(hasSkills) ?? steps[0];
    const count = Math.max(trees.length, eqs.length, steps.length);
    const namer: { name?: string }[] = trees.length === count ? trees : eqs.length === count ? eqs : steps;
    if (!className || isActive) {
      ascName = own(POE2_ASC_NAME, prof.ascendancy) ?? '';
      className = String(prof.ascendancy ?? '').replace(/\d+\w?$/, '');
      level = wholeIn(prof.level, 1, 100, 1);
    }
    for (let i = 0; i < count; i++) {
      const name = String(namer[i]?.name || stage).trim();
      const tree = trees.length === count ? trees[i] : pairWith(trees, name, i, count, defTree);
      const eq = eqs.length === count ? eqs[i] : pairWith(eqs, name, i, count, defEq);
      const step = steps.length === count && hasSkills(steps[i]!) ? steps[i] : pairWith(steps, name, i, count, defStep, hasSkills);
      if (!tree) continue;
      if (specs.length >= MAX_TREES) throw new PlannerError(`more than ${MAX_TREES} trees`);
      const n = specs.length + 1;
      const title = `${count > 1 || name !== stage ? `${stage} · ${name}` : stage} {${n}}`;
      if (isActive && tree === defTree && (eq === defEq || !eq) && active === 1) active = n;
      const where = `${stage} · ${name}`;
      const jewels = Object.entries(tree.jewels ?? {})
        .filter(([node]) => /^\d+$/.test(node))
        .map(([node, mid]) => [node, pobItem(mid, `${where} · jewel`)] as const)
        .filter((x): x is [string, number] => x[1] !== null);
      specs.push(poe2Spec(title, prof, tree, notes, jewels));
      const slots = Object.entries(eq?.items ?? {}).map(([slot, mid]) => {
        const s = pobSlot(slot);
        if (!s) { missFor(where)(`slot ${slot}`); return ''; }
        const id = pobItem(mid, `${where} · ${s}`);
        return id ? `<Slot name="${s}" itemId="${id}"/>` : '';
      }).join('');
      itemSets.push(`<ItemSet id="${n}" title="${esc(title)}" useSecondWeaponSet="false">${slots}</ItemSet>`);
      skillSets.push(`<SkillSet id="${n}" title="${esc(title)}">\n      ${skillGroupsXml(step, data, missFor(where))}\n    </SkillSet>`);
    }
  }
  if (!specs.length) throw new PlannerError('no passive trees in this maxroll planner');

  const notesText = [
    `Built from the maxroll planner "${p.name}": ${plannerPage(p)}`,
    ...notes,
    unmatched.length ? `Not translated (check the guide):\n${unmatched.map((u) => `- ${u}`).join('\n')}` : 'Everything in the planner was translated.',
  ].join('\n\n');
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
  <Notes>${esc(notesText)}</Notes>
</PathOfBuilding2>`;
  return { xml, trees: specs.length, notes, unmatched };
}
