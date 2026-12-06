import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readBuildXml, readCode, type BuildContent } from './build';
import { decodeCode, encodeCode, MAX_CODE_LENGTH } from './code';

const fixture = (name: string) => readFileSync(join(__dirname, '../../fixtures/pob', name), 'utf8');

async function read(code: string): Promise<BuildContent> {
  const result = await readCode(code);
  if (!result.ok) throw new Error(result.reason);
  return result.build;
}

describe('readCode', () => {
  it('[#22 E1] reads a PoE1 code with three trees as three loadouts, in order', async () => {
    const build = await read(fixture('poe1-three-loadouts.code'));
    expect(build.game).toBe('PoE1');
    expect(build.level).toBe(92);
    expect(build.loadouts.map((l) => [l.title, l.stage, l.active])).toEqual([
      ['Leveling · Act 1-5', 'Leveling', false],
      ['Leveling · Act 6-10', 'Leveling', false],
      ['Mapping & Bossing', '', true],
    ]);
    for (const l of build.loadouts) {
      expect(l).toMatchObject({ className: 'Witch', ascendancy: 'Elementalist', treeVersion: '3_30', kind: 'passive' });
    }
    expect(build.loadouts.map((l) => l.officialLink)).toEqual([
      'https://www.pathofexile.com/passive-skill-tree/3.30.0/AAAABgMCAAAEZYxL1Lc=',
      'https://www.pathofexile.com/fullscreen-passive-skill-tree/3.30.0/AAAABgMCAAAEZYxL1LdTuw==',
      'https://www.pathofexile.com/passive-skill-tree/3.30.0/AAAABgMCAAAEZYxL1LdTuxhW',
    ]);
    // Item sets pair by {n} tag; the only skill set goes with every tree.
    expect(build.loadouts.map((l) => [l.itemSetId, l.skillSetId])).toEqual([
      ['1', '1'],
      ['1', '1'],
      ['2', '1'],
    ]);
  });

  it('[#22 E2] marks PoE2 loadouts as PoE2, with no official link', async () => {
    const build = await read(fixture('poe2-two-loadouts.code'));
    expect(build.game).toBe('PoE2');
    expect(build.loadouts.map((l) => [l.title, l.game, l.officialLink, l.treeVersion])).toEqual([
      ['Act 1', 'PoE2', null, '0_5'],
      ['Act 2', 'PoE2', null, '0_5'],
    ]);
    expect(build.loadouts[0]).toMatchObject({ className: 'Mercenary', ascendancy: 'Witchhunter', active: true });
  });

  it('[#22 E3] gives no official link unless it is an https link to pathofexile.com\'s tree page', async () => {
    const build = await read(fixture('poe1-untrusted-links.code'));
    expect(Object.fromEntries(build.loadouts.map((l) => [l.title, l.officialLink]))).toEqual({
      'Plain http': null,
      'Look-alike host': null,
      Script: null,
      'Other page': null,
      'With login': null,
      'With query': null,
      Good: 'https://www.pathofexile.com/passive-skill-tree/AAAABgIA',
    });
  });

  it('[#22 E4] says "not a PoB code" for garbage, truncated or oversized input, without throwing', async () => {
    const good = fixture('poe1-three-loadouts.code').trim();
    const notXml = await encodeCode('just some text');
    const otherXml = await encodeCode('<html><body/></html>');
    const huge = await encodeCode(`<PathOfBuilding><Notes>${'x'.repeat(21_000_000)}</Notes></PathOfBuilding>`);
    const cases = {
      empty: '',
      words: 'hello there, not a code',
      badLength: 'AAAAA',
      truncated: good.slice(0, good.length / 2),
      tooLong: 'A'.repeat(MAX_CODE_LENGTH + 1),
      inflatesTooFar: huge,
      notXml,
      otherXml,
    };
    for (const [name, input] of Object.entries(cases)) {
      const result = await readCode(input);
      expect(result.ok, name).toBe(false);
      if (!result.ok) expect(result.reason, name).toMatch(/^not a PoB (code|build)/);
    }
  });

  it('[#22 E5] round-trips: decode then encode gives a code with the same loadouts', async () => {
    for (const name of ['poe1-three-loadouts.code', 'poe2-two-loadouts.code']) {
      const code = fixture(name);
      const again = await encodeCode(await decodeCode(code));
      expect(again).toMatch(/^[\w-]+=*$/);
      expect(await read(again)).toEqual(await read(code));
    }
  });

  it('[#22 E6] uses no DOM and imports nothing outside the core', () => {
    expect(typeof (globalThis as { DOMParser?: unknown }).DOMParser).toBe('undefined');
    const dir = __dirname;
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))) {
      const source = readFileSync(join(dir, file), 'utf8');
      const imports = [...source.matchAll(/(?:\bfrom\s+|\bimport\s*\(?\s*)['"]([^'"]+)['"]/g)].map((m) => m[1]);
      for (const spec of imports) expect(spec, `${file} imports ${spec}`).toMatch(/^\.\/[\w-]+$/);
      const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      expect(code, file).not.toMatch(/\b(document|window|DOMParser|browser|chrome)\./);
    }
  });
});

describe('readBuildXml', () => {
  const tree = (title: string) => `<Spec title="${title}" treeVersion="3_30"/>`;
  const sets = (kind: 'Item' | 'Skill', titles: string[]) =>
    titles.map((t, i) => `<${kind}Set id="${i + 1}" title="${t}"/>`).join('');
  const pairs = (trees: string[], items: string[], skills: string[]) => {
    const result = readBuildXml(
      `<PathOfBuilding><Tree>${trees.map(tree).join('')}</Tree><Items>${sets('Item', items)}</Items><Skills>${sets('Skill', skills)}</Skills></PathOfBuilding>`,
    );
    if (!result.ok) throw new Error(result.reason);
    return result.build.loadouts.map((l) => [l.title, l.itemSetId, l.skillSetId]);
  };

  it('pairs sets the way PoB does: letter ids, id lists, and equal titles without ids', () => {
    expect(pairs(['A {a}', 'B {b}'], ['Gear {b}', 'Gear {a}'], ['Gems {a,b}', 'Other {c}'])).toEqual([
      ['A', '2', '1'],
      ['B', '1', '1'],
    ]);
    expect(pairs(['Both {1,2}'], ['One {3}', 'Two {2}'], ['Solo'])).toEqual([['Both', '2', '1']]);
    expect(pairs(['Leveling', 'Endgame'], ['Endgame', 'Leveling'], ['Leveling', 'Other'])).toEqual([
      ['Leveling', '2', '1'],
      ['Endgame', '1', null],
    ]);
  });

  it('reads a crafted, very long title quickly and cuts it short', () => {
    const title = ' '.repeat(1_000_000) + 'x';
    const started = performance.now();
    const result = readBuildXml(`<PathOfBuilding><Tree>${tree(title)}</Tree></PathOfBuilding>`);
    expect(performance.now() - started).toBeLessThan(1000);
    expect(result.ok && result.build.loadouts[0]!.title).toBe('Tree 1');
  });

  it('leaves unknown entities, even ones named like object properties, as written', () => {
    const result = readBuildXml('<PathOfBuilding><Tree>' + tree('&constructor; &bogus;') + '</Tree></PathOfBuilding>');
    expect(result.ok && result.build.loadouts[0]!.title).toBe('&constructor; &bogus;');
  });

  it('keeps XML entities in titles as text', () => {
    const result = readBuildXml(
      '<PathOfBuilding><Tree><Spec title="&lt;b&gt;Boss&lt;/b&gt; {1}" treeVersion="3_30"/></Tree></PathOfBuilding>',
    );
    expect(result.ok && result.build.loadouts[0]!.title).toBe('<b>Boss</b>');
  });

  it('names untitled trees by position', () => {
    const result = readBuildXml('<PathOfBuilding><Tree><Spec/><Spec/></Tree></PathOfBuilding>');
    expect(result.ok && result.build.loadouts.map((l) => l.title)).toEqual(['Tree 1', 'Tree 2']);
  });
});

describe('decodeCode', () => {
  it('throws only CodeError for input that is not base64', async () => {
    const { CodeError } = await import('./code');
    await expect(decodeCode('AAAAA')).rejects.toBeInstanceOf(CodeError);
  });
});
