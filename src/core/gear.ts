// maxroll PoE2 gear and skills as Path of Building items and skill groups
// (fiive-dev/envoy#17, #30): uniques from PoB's data with the guide's rolls,
// rares and magic items as base plus matched mods, full skill groups, and
// anything not matched reported through `miss` (it goes in the build's Notes).

import { escapeXml as esc } from './xml';

/** The bundled game data (public/data/poe2.json, built by scripts/build-poe2-data.mjs). */
export interface GameData {
  patch: string;
  mods: Record<string, string[]>;
  gems: Record<string, { name?: string; skillId?: string; variantId?: string }>;
  uniqueText: Record<string, string>;
  runes: string[];
  bases: Record<string, string>;
  uniques: Record<string, string>;
  notables: Record<string, string>;
}

export interface PlannerItem {
  base?: string; rarity?: string; name?: string; unique?: string; ilvl?: number; quality?: number; flags?: number;
  sockets?: unknown[];
  mods?: Partial<Record<string, Record<string, Record<string, unknown>>>>;
}
export interface SkillStep { name?: string; skills?: { weaponSet?: number; gems?: { id?: string; level?: number; quality?: number }[] }[] }

type Miss = (what: string) => void;
const own = <T>(table: Record<string, T>, key: unknown): T | undefined =>
  typeof key === 'string' && Object.hasOwn(table, key) ? table[key] : undefined;
const whole = (n: unknown, min: number, max: number) => (Number.isInteger(n) && (n as number) >= min && (n as number) <= max ? (n as number) : null);

const SLOT: Record<string, string> = {
  Weapon: 'Weapon 1', Offhand: 'Weapon 2', Weapon2: 'Weapon 1 Swap', Offhand2: 'Weapon 2 Swap',
  Helm: 'Helmet', BodyArmour: 'Body Armour', Gloves: 'Gloves', Boots: 'Boots', Belt: 'Belt', Amulet: 'Amulet',
  Ring: 'Ring 1', Ring2: 'Ring 2', Ring3: 'Ring 3', Flask1: 'Flask 1', Flask2: 'Flask 2',
  Charm1: 'Charm 1', Charm2: 'Charm 2', Charm3: 'Charm 3',
};
export const pobSlot = (slot: string) => own(SLOT, slot) ?? null;

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : String(+n.toFixed(2)));

/** Fills each "(a-b)" in a mod's lines with the guide's roll. maxroll stores raw stat values
 * (milliseconds, negative for "reduced"), so try the usual conversions and take one that fits. */
export function fillLines(lines: string[], values: unknown): string[] {
  const pool = Object.values((values ?? {}) as Record<string, unknown>).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  return lines.map((line) => line.replace(/\((-?[\d.]+)-(-?[\d.]+)\)/g, (whole, a: string, b: string) => {
    const lo = Math.min(+a, +b);
    const hi = Math.max(+a, +b);
    for (let i = 0; i < pool.length; i++) {
      const v = pool[i]!;
      const hit = [v, -v, v / 1000, -v / 1000, v / 10, v / 100, -v / 100].find((x) => x >= lo - 1e-9 && x <= hi + 1e-9);
      if (hit !== undefined) { pool.splice(i, 1); return fmt(hit); }
    }
    return whole; // PoB picks its default roll for a range
  }));
}

const stripTags = (line: string) => line.replace(/^(\{[^}]*\})+/, '');
const lookupUnique = (data: GameData, id: string) =>
  own(data.uniques, id) ?? own(data.uniques, id + '_') ?? own(data.uniques, id.replace(/_$/, ''));

// Implicit-like lines first (counted by "Implicits: N"), then explicits, in PoB's order.
const IMPLICIT_KINDS: [string, string][] = [['enchant', '{enchant}'], ['implicit', '']];
const EXPLICIT_KINDS: [string, string][] = [['fractured', '{fractured}'], ['explicit', ''], ['crafted', '{crafted}']];

function modLines(item: PlannerItem, kinds: [string, string][], data: GameData, miss: Miss) {
  const out: string[] = [];
  for (const [kind, flag] of kinds) {
    for (const [id, values] of Object.entries(item.mods?.[kind] ?? {})) {
      if (id === 'GrantedPassive') {
        const node = (values as { mod_granted_passive_hash?: unknown })?.mod_granted_passive_hash;
        const name = own(data.notables, String(node));
        if (name) out.push(`${flag}Allocates ${name}`);
        else miss(`anoint (passive node ${typeof node === 'number' ? node : '?'})`);
        continue;
      }
      const lines = own(data.mods, id);
      if (!lines) { miss(`mod ${id}`); continue; }
      for (const l of fillLines(lines, values)) out.push(flag + l);
    }
  }
  return out;
}

function socketLines(item: PlannerItem, data: GameData, miss: Miss) {
  const socks = (Array.isArray(item.sockets) ? item.sockets : []).filter((s): s is string => typeof s === 'string' && !!s).slice(0, 6);
  if (!socks.length) return [];
  const out = [`Sockets: ${socks.map(() => 'S').join(' ')}`];
  for (const s of socks) {
    const name = own(data.bases, s);
    if (name && data.runes.includes(name)) out.push(`Rune: ${name}`);
    else { out.push('Rune: None'); miss(`socketed ${name ?? s}`); }
  }
  return out;
}

/** One maxroll item as PoB item text, or null when it can't be made. */
export function itemText(item: PlannerItem, data: GameData, miss: Miss): string | null {
  const base = own(data.bases, item.base);
  const header: string[] = [];
  const ilvl = whole(item.ilvl, 1, 100);
  const quality = whole(item.quality, 1, 100);
  if (ilvl) header.push(`Item Level: ${ilvl}`);
  if (quality) header.push(`Quality: ${quality}`);
  const corrupted = (whole(item.flags, 0, 2 ** 30) ?? 0) & 1 ? ['Corrupted'] : [];
  const oneLine = (s: unknown) => String(s ?? '').replace(/[\r\n]+/g, ' ').slice(0, 100);

  if (item.rarity === 'unique') {
    const name = (item.unique && lookupUnique(data, item.unique)) || (item.name ? oneLine(item.name) : undefined);
    const block = name ? own(data.uniqueText, name) : undefined;
    if (block) return uniqueFromBlock(block, item, data, miss, header, corrupted);
    if (!base) { miss(`unique ${name ?? item.unique ?? '?'}`); return null; }
    // PoB builds some uniques in code; write them from the guide's own mods.
    const imp = modLines(item, IMPLICIT_KINDS, data, miss);
    return ['Rarity: UNIQUE', name ?? 'Unknown Unique', base, ...header, ...socketLines(item, data, miss),
      `Implicits: ${imp.length}`, ...imp, ...modLines(item, EXPLICIT_KINDS, data, miss), ...corrupted].join('\n');
  }

  if (!base) { miss(`base ${oneLine(item.base)}`); return null; }
  const rarity = ['normal', 'magic', 'rare'].includes(String(item.rarity)) ? String(item.rarity).toUpperCase() : 'NORMAL';
  const names = rarity === 'RARE' ? [item.name ? oneLine(item.name) : 'Guide Rare', base] : [base];
  const imp = modLines(item, IMPLICIT_KINDS, data, miss);
  return [`Rarity: ${rarity}`, ...names, ...header, ...socketLines(item, data, miss),
    `Implicits: ${imp.length}`, ...imp, ...modLines(item, EXPLICIT_KINDS, data, miss), ...corrupted].join('\n');
}

// A line's shape (numbers as #) and its numbers as signed [lo, hi] pairs, so the guide's rolled
// line matches PoB's unique line even when the ranges changed between patches.
const NUM = /([+-]?)(?:\((-?[\d.]+)-(-?[\d.]+)\)|(\d+(?:\.\d+)?))/g;
const shape = (l: string) => stripTags(l).replace(NUM, '#');
function numbers(l: string): [number, number][] {
  return [...stripTags(l).matchAll(NUM)].map((m) => {
    const sign = m[1] === '-' ? -1 : 1;
    const a = m[4] !== undefined ? +m[4] : +m[2]!;
    const b = m[4] !== undefined ? +m[4] : +m[3]!;
    return [Math.min(sign * a, sign * b), Math.max(sign * a, sign * b)];
  });
}
const fits = (guide: string, pob: string) => {
  const g = numbers(guide);
  const p = numbers(pob);
  return g.length === p.length && g.every(([v], i) => v >= p[i]![0] - 1e-9 && v <= p[i]![1] + 1e-9);
};
const variantsOf = (l: string) => l.match(/\{variant:([\d,]+)\}/)?.[1]!.split(',').map(Number) ?? null;

function uniqueFromBlock(block: string, item: PlannerItem, data: GameData, miss: Miss, header: string[], corrupted: string[]) {
  const lines = block.split('\n').filter((l) => !/^(Sockets|Rune):/.test(l));
  const guide = ['implicit', 'explicit'].flatMap((k) => Object.entries(item.mods?.[k] ?? {}))
    .flatMap(([id, vals]) => fillLines(own(data.mods, id) ?? [], vals).map((text) => ({ id, vals, text })));
  // PoB's variant whose lines fit the guide's rolls best (ties go to the newest).
  const score: Record<number, number> = {};
  for (const g of guide) {
    for (const l of lines) {
      const vs = variantsOf(l);
      if (vs && shape(l) === shape(g.text) && fits(g.text, l)) for (const v of vs) score[v] = (score[v] ?? 0) + 1;
    }
  }
  const sel: Record<string, string> = {};
  const best = Object.entries(score).sort((a, b) => b[1] - a[1] || +b[0] - +a[0])[0];
  if (best) sel['Selected Variant'] = best[0];
  // "Legacy of (1-14)" style mods carry the variant number itself, one per variant slot.
  const ALT = ['Selected Variant', 'Selected Alt Variant', 'Selected Alt Variant Two', 'Selected Alt Variant Three'];
  for (const g of guide) {
    const n = Number(g.id.match(/^UniqueMagesLegacy0(\d)$/)?.[1]);
    const v = n ? Object.values((g.vals ?? {}) as Record<string, unknown>)[0] : undefined;
    if (typeof v === 'number' && ALT[n - 1]) sel[ALT[n - 1]!] = String(v);
  }
  for (const [key, v] of Object.entries(sel)) {
    const i = lines.findIndex((l) => l.startsWith(key + ':'));
    if (i >= 0) lines[i] = `${key}: ${v}`;
    else lines.splice(2, 0, `${key}: ${v}`);
  }
  // Put the guide's rolls on lines that still show a range.
  const variant = Number(sel['Selected Variant'] ?? 0);
  for (const g of guide) {
    const i = lines.findIndex((l) => /\(/.test(stripTags(l)) && shape(l) === shape(g.text) && fits(g.text, l)
      && (!variantsOf(l) || !variant || variantsOf(l)!.includes(variant)));
    if (i >= 0) {
      const line = lines[i]!;
      lines[i] = line.slice(0, line.length - stripTags(line).length) + g.text.replace(/^\+?/, (m) => (stripTags(line).startsWith('+') ? '+' : m));
    }
  }
  lines.splice(2, 0, ...header, ...socketLines(item, data, miss));
  return ['Rarity: UNIQUE', ...lines, ...corrupted].join('\n');
}

/** One maxroll skill step as PoB <Skill> groups. */
export function skillGroupsXml(step: SkillStep | null | undefined, data: GameData, miss: Miss): string {
  const groups: string[] = [];
  for (const sk of step?.skills ?? []) {
    const gems: string[] = [];
    for (const g of sk.gems ?? []) {
      const d = own(data.gems, g.id);
      if (!d) { miss(`gem ${String(g.id ?? '?').split('/').pop()}`); continue; }
      const level = whole(g.level, 1, 40) ?? 1;
      const quality = whole(g.quality, 0, 100) ?? 0;
      gems.push(`<Gem nameSpec="${esc(d.name ?? '')}" skillId="${esc(d.skillId ?? '')}" gemId="${esc(g.id!)}" variantId="${esc(d.variantId ?? '')}" level="${level}" quality="${quality}" enabled="true" enableGlobal1="true" enableGlobal2="true" count="1"/>`);
    }
    if (!gems.length) continue;
    const set1 = sk.weaponSet !== 2;
    const set2 = sk.weaponSet !== 1;
    groups.push(`<Skill enabled="true" includeInFullDPS="false" set1="${set1}" set2="${set2}" mainActiveSkill="1" mainActiveSkillCalcs="1">${gems.join('')}</Skill>`);
  }
  return groups.join('\n      ');
}

/** The entry of `list` that goes with a loadout named `name` at position i of `count`:
 * same name, then most shared words, then same position when the lists line up, else the default (#15). */
export function pairWith<T extends { name?: string }>(list: T[], name: string, i: number, count: number, fallback: T | null | undefined, usable: (x: T) => boolean = () => true): T | null {
  if (!list.length) return null;
  const words = (s: unknown) => new Set(String(s ?? '').toLowerCase().match(/[a-z0-9]{3,}/g) ?? []);
  const exact = list.find((x) => x.name?.trim().toLowerCase() === name.trim().toLowerCase());
  if (exact && usable(exact)) return exact;
  const want = words(name);
  let best: T | null = null;
  let bestScore = 0;
  for (const x of list) {
    const score = [...words(x.name)].filter((w) => want.has(w)).length;
    if (score > bestScore && usable(x)) { best = x; bestScore = score; }
  }
  if (best) return best;
  if (list.length === count && list[i] && usable(list[i]!)) return list[i]!;
  return fallback ?? null;
}
