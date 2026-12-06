import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readBuildXml } from './build';
import { decodeCode } from './code';
import { parsePlanner, patchNewer, plannerBuild } from './maxroll';
import type { GameData } from './gear';
import { codeBehind, type FetcherDeps } from '../code-fetcher';

const root = join(__dirname, '../..');
const data = JSON.parse(readFileSync(join(root, 'public/data/poe2.json'), 'utf8')) as GameData;
const replyText = readFileSync(join(root, 'fixtures/maxroll/poe2-planner-gear.json'), 'utf8');
const planner = () => parsePlanner('poe2', 'gemling01', JSON.parse(replyText));

function deps(gameData?: () => Promise<GameData>) {
  const store = new Map<string, unknown>();
  let loads = 0;
  let now = 0;
  const d: FetcherDeps = {
    fetch: async () => new Response(replyText),
    storage: {
      get: async (k) => (k === null ? Object.fromEntries(store) : store.has(k) ? { [k]: store.get(k) } : {}),
      set: async (items) => { for (const [k, v] of Object.entries(items)) store.set(k, v); },
      remove: async (keys) => { for (const k of keys) store.delete(k); },
    },
    now: () => now,
    client: 'envoy/test',
    gameData: gameData ?? (async () => { loads++; return data; }),
  };
  return { d, loads: () => loads, advance: (ms: number) => { now += ms; } };
}
const LINK = 'https://maxroll.gg/poe2/planner/gemling01';

describe('PoE2 gear and skills from maxroll', () => {
  it('[#30 E1] builds gear and gems per loadout, paired with its tree', () => {
    const { xml } = plannerBuild(planner(), data);
    const read = readBuildXml(xml);
    if (!read.ok) throw new Error(read.reason);
    expect(read.build.loadouts.map((l) => [l.title, l.itemSetId, l.skillSetId])).toEqual([
      ['Campaign · Campaign (1-52)', '1', '1'],
      ['Mapping · Brass Dome', '2', '2'],
      ['Mapping · Loreweave Setup', '3', '3'],
      ['Mapping · Alternate', '4', '4'],
    ]);
    // Brass Dome wears the rare plate and the unique amulet; its gems are the Mapping step's.
    expect(xml).toMatch(/<ItemSet id="2" title="Mapping · Brass Dome \{2\}"[^>]*><Slot name="Body Armour" itemId="1"\/><Slot name="Amulet" itemId="3"\/><\/ItemSet>/);
    expect(xml).toContain("Rarity: RARE\nGuide Plate\nGolden Plate\nItem Level: 80\nQuality: 20\nSockets: S\nRune: Amanamu's Gaze\nImplicits: 1\n+72 to maximum Life\n+35 to maximum Life");
    expect(xml).toContain('+72 to maximum Life');
    expect(xml).toContain('Rarity: UNIQUE\nIgniferis');
    expect(xml).toMatch(/<SkillSet id="2"[^>]*>\s*<Skill [^>]*set1="true" set2="true"[^>]*><Gem nameSpec="Explosive Grenade"/);
    expect(xml).toMatch(/set1="false" set2="true"[^>]*><Gem [^>]*gemId="Metadata\/Items\/Gems\/SupportGemScattershotTwo"/);
  });

  it('[#30 E2] lists what didn\'t match in Notes and counts it, and still builds', async () => {
    const { unmatched, xml } = plannerBuild(planner(), data);
    expect(unmatched).toEqual([
      'Campaign · Campaign (1-52) · Body Armour: mod MadeUpModNobodyHas',
      'Mapping · Brass Dome · Ring 2: base Metadata/Items/NotABase/Unknown',
      'Mapping · Brass Dome: gem NotAGem',
      'Mapping · Loreweave Setup: gem NotAGem',
      'Mapping · Alternate: gem NotAGem',
    ]);
    expect(xml).toContain('Not translated (check the guide):\n- Campaign · Campaign (1-52) · Body Armour: mod MadeUpModNobodyHas');
    const got = await codeBehind(LINK, deps().d);
    expect(got).toMatchObject({ ok: true, unmatched: 5 });
  });

  it('[#30 E3] the data script writes byte-identical data from the same inputs', () => {
    const fx = join(root, 'fixtures/gamedata');
    const out = mkdtempSync(join(tmpdir(), 'envoy-data-'));
    for (const name of ['a.json', 'b.json']) {
      execFileSync('node', [join(root, 'scripts/build-poe2-data.mjs'), join(fx, 'pob2'), join(fx, 'repoe'), join(out, name)], { stdio: 'pipe' });
    }
    const a = readFileSync(join(out, 'a.json'));
    expect(a.equals(readFileSync(join(out, 'b.json')))).toBe(true);
    expect(JSON.parse(a.toString())).toMatchObject({
      patch: '0.5',
      mods: { MadeUpLife: ['+(10-20) to maximum Life'] },
      gems: { 'Metadata/Items/Gems/SkillGemMadeUp': { name: 'Made Up Bolt', skillId: 'MadeUpBoltPlayer' } },
      bases: { 'Metadata/Items/Rings/FourRing1': 'Iron Ring' },
      notables: { 123: 'Made Up Notable' },
    });
  });

  it('[#30 E4] loads the game data only when a PoE2 planner\'s gear is translated', async () => {
    const pob = deps();
    pob.d.fetch = async () => new Response('eN' + 'A'.repeat(400));
    await codeBehind('https://pob.codes/b/abc', pob.d);
    expect(pob.loads()).toBe(0);
    const maxroll = deps();
    await codeBehind(LINK, maxroll.d);
    expect(maxroll.loads()).toBe(1);
  });

  it('[#30 E5] opens as trees only, saying why, when gear fails or the planner is newer than the data', async () => {
    const broken = await codeBehind(LINK, deps(async () => ({ ...data, gems: null as never })).d);
    if (!broken.ok) throw new Error(broken.reason);
    expect(broken.notes![0]).toMatch(/^Gear and skills could not be built \(.*\), so this opens with trees only\.$/);
    expect(await decodeCode(broken.code)).toContain('<SkillSet id="1"/>');

    const newer = await codeBehind(LINK, deps(async () => ({ ...data, patch: '0.3' })).d);
    expect(newer.ok && newer.notes![0]).toBe("Gear and skills: this planner is for patch 0.4, newer than envoy's game data (0.3), so this opens with trees only.");

    const missing = await codeBehind(LINK, deps(async () => { throw new Error('404'); }).d);
    expect(missing.ok && missing.notes![0]).toMatch(/could not load its game data/);
  });

  it('tries the full build again a minute after falling back, not a day', async () => {
    let fail = true;
    const t = deps(async () => { if (fail) throw new Error('blip'); return data; });
    expect((await codeBehind(LINK, t.d)).ok && (await codeBehind(LINK, t.d) as { fellBack?: true }).fellBack).toBe(true);
    fail = false;
    t.advance(61_000);
    const again = await codeBehind(LINK, t.d);
    expect(again.ok && again.notes!.some((n) => n.includes('trees only'))).toBe(false);
  });

  it('compares patches by major, then minor', () => {
    expect(patchNewer('0.10', '0.5')).toBe(true);
    expect(patchNewer('1.0', '0.10')).toBe(true);
    expect(patchNewer('0.4', '0.4')).toBe(false);
    expect(patchNewer('0.9', '1.0')).toBe(false);
  });

  it('[#30 E6] with the setting at Trees only, loads no game data and builds trees', async () => {
    const t = deps();
    const got = await codeBehind(LINK, t.d, 'trees');
    expect(t.loads()).toBe(0);
    expect(got.ok && (await decodeCode(got.code))).toContain('<Skills activeSkillSet="1"><SkillSet id="1"/></Skills>');
  });
});
