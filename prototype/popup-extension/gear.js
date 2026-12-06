// PROTOTYPE: maxroll PoE2 gear and skills as Path of Building items and skill groups.
// Decisions: fiive-dev/envoy#17 (uniques from PoB data, rares as base + matched mods, full skill groups,
// anything unmatched listed in Notes). Data: data/poe2.json, built by prototype/tools/build-poe2-data.mjs.

const SLOT = {
  Weapon: 'Weapon 1', Offhand: 'Weapon 2', Weapon2: 'Weapon 1 Swap', Offhand2: 'Weapon 2 Swap',
  Helm: 'Helmet', BodyArmour: 'Body Armour', Gloves: 'Gloves', Boots: 'Boots', Belt: 'Belt', Amulet: 'Amulet',
  Ring: 'Ring 1', Ring2: 'Ring 2', Ring3: 'Ring 3', Flask1: 'Flask 1', Flask2: 'Flask 2',
  Charm1: 'Charm 1', Charm2: 'Charm 2', Charm3: 'Charm 3',
};
export const pobSlot = (s) => SLOT[s] || null;

const fmt = (n) => (Number.isInteger(n) ? String(n) : String(+n.toFixed(2)));

// Fills each "(a-b)" in a mod's text lines with a value from the guide's roll. maxroll stores raw stat
// values (milliseconds, negative for "reduced"), so try the usual conversions and take one that fits.
export function fillLines(lines, values) {
  const pool = Object.values(values || {}).filter((v) => typeof v === 'number');
  return lines.map((line) => line.replace(/\((-?[\d.]+)-(-?[\d.]+)\)/g, (whole, a, b) => {
    const lo = Math.min(+a, +b), hi = Math.max(+a, +b);
    for (let i = 0; i < pool.length; i++) {
      const v = pool[i];
      const hit = [v, -v, v / 1000, -v / 1000, v / 10, v / 100, -v / 100].find((x) => x >= lo - 1e-9 && x <= hi + 1e-9);
      if (hit !== undefined) { pool.splice(i, 1); return fmt(hit); }
    }
    return whole; // PoB picks its default roll for a range it is given
  }));
}

const stripTags = (line) => line.replace(/^(\{[^}]*\})+/, '');
const lookupUnique = (data, id) => data.uniques[id] || data.uniques[id + '_'] || data.uniques[id.replace(/_$/, '')];

// The mod kinds in PoB order: implicit-like lines first (counted by "Implicits: N"), then explicits.
const IMPLICIT_KINDS = [['enchant', '{enchant}'], ['implicit', '']];
const EXPLICIT_KINDS = [['fractured', '{fractured}'], ['explicit', ''], ['crafted', '{crafted}']];

function modLines(item, kinds, data, miss) {
  const out = [];
  for (const [kind, flag] of kinds) {
    for (const [id, values] of Object.entries(item.mods?.[kind] || {})) {
      if (id === 'GrantedPassive') {
        const node = values?.mod_granted_passive_hash, name = data.notables?.[node];
        if (name) out.push(`${flag}Allocates ${name}`); else miss(`anoint (passive node ${node ?? '?'})`);
        continue;
      }
      const lines = data.mods[id];
      if (!lines) { miss(`mod ${id}`); continue; }
      for (const l of fillLines(lines, values)) out.push(flag + l);
    }
  }
  return out;
}

function socketLines(item, data, miss) {
  const socks = (item.sockets || []).filter(Boolean);
  if (!socks.length) return [];
  const out = [`Sockets: ${socks.map(() => 'S').join(' ')}`];
  for (const s of socks) {
    const name = data.bases[s];
    if (name && data.runes.includes(name)) out.push(`Rune: ${name}`);
    else { out.push('Rune: None'); miss(`socketed ${name || s}`); }
  }
  return out;
}

// One maxroll item as PoB item text. `miss(text)` records anything left out.
export function itemText(item, data, miss) {
  const base = data.bases[item.base];
  const header = [];
  if (item.ilvl) header.push(`Item Level: ${item.ilvl}`);
  if (item.quality) header.push(`Quality: ${item.quality}`);
  const corrupted = (item.flags & 1) ? ['Corrupted'] : [];

  if (item.rarity === 'unique') {
    const name = (item.unique && lookupUnique(data, item.unique)) || item.name;
    const block = name && data.uniqueText[name];
    if (block) return uniqueFromBlock(block, item, data, miss, header, corrupted);
    if (!base) { miss(`unique ${name || item.unique}`); return null; }
    // PoB builds some uniques (Loreweave) in code; write them from the guide's own mods.
    const imp = modLines(item, IMPLICIT_KINDS, data, miss);
    return ['Rarity: UNIQUE', name || 'Unknown Unique', base, ...header, ...socketLines(item, data, miss),
      `Implicits: ${imp.length}`, ...imp, ...modLines(item, EXPLICIT_KINDS, data, miss), ...corrupted].join('\n');
  }

  if (!base) { miss(`base ${item.base}`); return null; }
  const rarity = (item.rarity || 'normal').toUpperCase();
  const names = rarity === 'RARE' ? [item.name || 'Guide Rare', base] : [base];
  const imp = modLines(item, IMPLICIT_KINDS, data, miss);
  return [`Rarity: ${rarity}`, ...names, ...header, ...socketLines(item, data, miss),
    `Implicits: ${imp.length}`, ...imp, ...modLines(item, EXPLICIT_KINDS, data, miss), ...corrupted].join('\n');
}

// A line's shape (numbers and ranges as #) and its numbers as signed [lo, hi] pairs, so the guide's
// rolled line can be matched to PoB's unique line even when the ranges changed between patches.
const NUM = /([+-]?)(?:\((-?[\d.]+)-(-?[\d.]+)\)|(\d+(?:\.\d+)?))/g;
const shape = (l) => stripTags(l).replace(NUM, '#');
function numbers(l) {
  return [...stripTags(l).matchAll(NUM)].map((m) => {
    const sign = m[1] === '-' ? -1 : 1;
    const a = m[4] !== undefined ? +m[4] : +m[2], b = m[4] !== undefined ? +m[4] : +m[3];
    return [Math.min(sign * a, sign * b), Math.max(sign * a, sign * b)];
  });
}
const fits = (guide, pob) => {
  const g = numbers(guide), p = numbers(pob);
  return g.length === p.length && g.every(([v], i) => v >= p[i][0] - 1e-9 && v <= p[i][1] + 1e-9);
};
const variantsOf = (l) => l.match(/\{variant:([\d,]+)\}/)?.[1].split(',').map(Number) || null;

function uniqueFromBlock(block, item, data, miss, header, corrupted) {
  const lines = block.split('\n').filter((l) => !/^(Sockets|Rune):/.test(l));
  const guide = ['implicit', 'explicit'].flatMap((k) => Object.entries(item.mods?.[k] || {}))
    .flatMap(([id, vals]) => fillLines(data.mods[id] || [], vals).map((text) => ({ id, vals, text })));
  // Pick PoB's variant whose lines fit the guide's rolls best (ties go to the newest).
  const score = {};
  for (const g of guide) {
    for (const l of lines) {
      const vs = variantsOf(l);
      if (vs && shape(l) === shape(g.text) && fits(g.text, l)) for (const v of vs) score[v] = (score[v] || 0) + 1;
    }
  }
  const sel = {};
  const best = Object.entries(score).sort((a, b) => b[1] - a[1] || b[0] - a[0])[0];
  if (best) sel['Selected Variant'] = best[0];
  // Mageblood-style "Legacy of (1-14)" mods carry the variant number itself, one per variant slot.
  const ALT = ['Selected Variant', 'Selected Alt Variant', 'Selected Alt Variant Two', 'Selected Alt Variant Three'];
  for (const g of guide) {
    const n = g.id.match(/^UniqueMagesLegacy0(\d)$/)?.[1];
    const v = n && Object.values(g.vals || {})[0];
    if (v && ALT[n - 1]) sel[ALT[n - 1]] = String(v);
  }
  for (const [key, v] of Object.entries(sel)) {
    const i = lines.findIndex((l) => l.startsWith(key + ':'));
    if (i >= 0) lines[i] = `${key}: ${v}`; else lines.splice(2, 0, `${key}: ${v}`);
  }
  // Put the guide's rolls on lines that still show a range.
  const variant = +(sel['Selected Variant'] || 0);
  for (const g of guide) {
    const i = lines.findIndex((l) => /\(/.test(stripTags(l)) && shape(l) === shape(g.text) && fits(g.text, l)
      && (!variantsOf(l) || !variant || variantsOf(l).includes(variant)));
    if (i >= 0) lines[i] = lines[i].slice(0, lines[i].length - stripTags(lines[i]).length) + g.text.replace(/^\+?/, (m) => (stripTags(lines[i]).startsWith('+') ? '+' : m));
  }
  lines.splice(2, 0, ...header, ...socketLines(item, data, miss));
  return ['Rarity: UNIQUE', ...lines, ...corrupted].join('\n');
}

// One maxroll skill step as PoB <Skill> groups.
export function skillGroupsXml(step, data, miss, esc) {
  const groups = [];
  for (const sk of step?.skills || []) {
    const gems = [];
    for (const g of sk.gems || []) {
      const d = data.gems[g.id];
      if (!d) { miss(`gem ${g.id.split('/').pop()}`); continue; }
      gems.push(`<Gem nameSpec="${esc(d.name)}" skillId="${esc(d.skillId)}" gemId="${esc(g.id)}" variantId="${esc(d.variantId)}" level="${g.level || 1}" quality="${g.quality || 0}" enabled="true" enableGlobal1="true" enableGlobal2="true" count="1"/>`);
    }
    if (!gems.length) continue;
    const set1 = sk.weaponSet !== 2, set2 = sk.weaponSet !== 1;
    groups.push(`<Skill enabled="true" includeInFullDPS="false" set1="${set1}" set2="${set2}" mainActiveSkill="1" mainActiveSkillCalcs="1">${gems.join('')}</Skill>`);
  }
  return groups.join('\n      ');
}

// Picks the entry of `list` that goes with a loadout named `name` at position i of `count`:
// same name, then most shared words, then same position when the lists line up, else the default.
export function pairWith(list, name, i, count, fallback, usable = () => true) {
  if (!list.length) return null;
  const words = (s) => new Set(String(s || '').toLowerCase().match(/[a-z0-9]{3,}/g) || []);
  const exact = list.find((x) => x.name?.trim().toLowerCase() === String(name).trim().toLowerCase());
  if (exact && usable(exact)) return exact;
  const want = words(name);
  let best = null, bestScore = 0;
  for (const x of list) {
    const score = [...words(x.name)].filter((w) => want.has(w)).length;
    if (score > bestScore && usable(x)) { best = x; bestScore = score; }
  }
  if (best) return best;
  if (list.length === count && usable(list[i])) return list[i];
  return fallback;
}
