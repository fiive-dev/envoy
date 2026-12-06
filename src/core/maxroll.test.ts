import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readBuildXml } from './build';
import { parsePlanner, PlannerError, plannerTrees, replay, type PlannerGame } from './maxroll';

const planner = (game: PlannerGame, file: string) => {
  const reply = JSON.parse(readFileSync(join(__dirname, '../../fixtures/maxroll', file), 'utf8'));
  return parsePlanner(game, reply.id, reply);
};
const read = (xml: string) => {
  const r = readBuildXml(xml);
  if (!r.ok) throw new Error(r.reason);
  return r.build;
};

describe('maxroll planner trees', () => {
  it('[#29 E1] turns a PoE2 planner into one loadout per passive variant, titled "Stage · Loadout"', () => {
    const { xml, trees } = plannerTrees(planner('poe2', 'poe2-planner.json'));
    const build = read(xml);
    expect(trees).toBe(4);
    expect(build).toMatchObject({ game: 'PoE2', className: 'Mercenary', ascendancy: 'Gemling Legionnaire' });
    expect(build.loadouts.map((l) => [l.title, l.stage, l.active, l.treeVersion])).toEqual([
      ['Campaign · Campaign (1-52)', 'Campaign', false, '0_4'],
      ['Mapping · Brass Dome', 'Mapping', false, '0_4'],
      ['Mapping · Loreweave Setup', 'Mapping', true, '0_4'],
      ['Mapping · Alternate', 'Mapping', false, '0_4'],
    ]);
  });

  it('[#29 E2] gives every tree an official pathofexile.com link, which pobb.in needs for its preview', () => {
    for (const [game, file] of [['poe2', 'poe2-planner.json'], ['poe', 'poe1-embeds.json']] as const) {
      const { xml } = plannerTrees(planner(game, file));
      const urls = [...xml.matchAll(/<URL>([^<]*)<\/URL>/g)].map((m) => m[1]!);
      expect(urls.length).toBe((xml.match(/<Spec /g) ?? []).length);
      for (const u of urls) expect(u).toMatch(/^https:\/\/www\.pathofexile\.com\/passive-skill-tree\/[\w-]+=*$/);
      // pobb.in's parser also needs Build@mainSocketGroup with a child, and a Skills section.
      expect(xml).toMatch(/<Build [^>]*mainSocketGroup="1"[^>]*>\s*<TimelessData\/>/);
      expect(xml).toContain('<Skills');
    }
  });

  it('[#29 E3] gives PoE1 trees without masteries, and says so in Notes', () => {
    const { xml, notes } = plannerTrees(planner('poe', 'poe1-embeds.json'));
    const build = read(xml);
    expect(build).toMatchObject({ game: 'PoE1', className: 'Duelist', ascendancy: 'Slayer' });
    expect(build.loadouts.map((l) => [l.title, l.treeVersion])).toEqual([['Leveling · Act 1-5', '3_29'], ['Leveling · Act 6-10', '3_29']]);
    expect(xml).toMatch(/nodes="47389,39725,5237,30030,20954,38180,42293,62817"/);
    expect(xml).toContain('masteryEffects=""');
    expect(notes).toEqual(['Masteries are left out: maxroll stores them in a form that needs tree data.']);
    expect(xml).toMatch(/<Notes>[^<]*Masteries are left out/);
  });

  it('replays add, remove and weapon-set entries', () => {
    expect(replay([1, { add: [2, 3] }, { remove: [1] }, { id: 4, set: 2 }, { id: 5, set: 1 }, { remove: [5] }, 'junk', -3])).toEqual({
      nodes: [2, 3, 4],
      sets: { 1: [], 2: [4] },
    });
  });

  it('notes a planner from a newer patch than envoy knows, and still builds its trees', () => {
    const p = planner('poe2', 'poe2-planner.json');
    for (const prof of p.data.profiles!) prof.version = 712;
    const { xml, notes } = plannerTrees(p);
    expect(notes[0]).toMatch(/patch 0\.7; envoy knows trees up to 0\.5/);
    expect(read(xml).loadouts[0]!.treeVersion).toBe('0_5');
  });

  it('finds nothing for ascendancy names like object properties', () => {
    const p = planner('poe2', 'poe2-planner.json');
    for (const prof of p.data.profiles!) prof.ascendancy = 'constructor';
    expect(() => plannerTrees(p)).toThrow(/unknown PoE2 class/);
  });

  it('refuses a planner with too many trees', () => {
    const variants = Array.from({ length: 101 }, (_, i) => ({ name: `v${i}`, history: [1] }));
    const p = parsePlanner('poe2', 'x', { data: JSON.stringify({ profiles: [{ name: 'A', ascendancy: 'Monk2', passives: { variants } }] }) });
    expect(() => plannerTrees(p)).toThrow(/more than 100 trees/);
  });

  it('refuses replies that are not planners, and planners without trees', () => {
    expect(() => parsePlanner('poe2', 'x', 'nope')).toThrow(PlannerError);
    expect(() => parsePlanner('poe2', 'x', { data: '{bad json' })).toThrow(PlannerError);
    expect(() => plannerTrees(parsePlanner('poe2', 'x', { data: '{"profiles":[]}' }))).toThrow(/no passive trees/);
  });

  it('keeps planner names out of the XML markup', () => {
    const p = planner('poe2', 'poe2-planner.json');
    p.data.profiles![0]!.name = '<Stage "1"> & more';
    p.name = '</Notes><x>';
    Object.assign(p.data.profiles![1]!, { level: '"><x/>', ascendancy: 'Mercenary3' });
    Object.assign(p.data.profiles![1]!.passives!, { active: 'NaN' });
    p.data.profiles![1]!.passives!.variants![0]!.attributes = { ' 7741': 0, '0x1E3D': 1, '59915': 7 as never };
    const { xml } = plannerTrees(p);
    const build = read(xml);
    expect(build.loadouts[0]!.title).toBe('<Stage "1"> & more · Campaign (1-52)');
    expect(build.level).toBe(1);
    expect(build.loadouts[1]!.active).toBe(true);
    expect([...xml.matchAll(/<AttributeOverride [^/]*/g)][1]![0]).toBe('<AttributeOverride strNodes="" dexNodes="" intNodes=""');
  });
});
