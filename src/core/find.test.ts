import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { findBuilds, type PageSnapshot } from './find';

const code = (name: string) => readFileSync(join(__dirname, '../../fixtures/pob', `${name}.code`), 'utf8').trim();
const CODE_1 = code('poe1-three-loadouts');
const CODE_2 = code('poe2-two-loadouts');

const page = (over: Partial<PageSnapshot>): PageSnapshot => ({
  url: 'https://www.poe-vault.com/poe2/guide',
  title: 'A guide',
  fields: [],
  hrefs: [],
  text: '',
  ...over,
});

describe('findBuilds', () => {
  it('[#23 E1] finds a code in a text field, with the page title', () => {
    const finds = findBuilds(page({ title: 'Arc Witch guide', fields: [CODE_1] }));
    expect(finds).toEqual({ url: 'https://www.poe-vault.com/poe2/guide', title: 'Arc Witch guide', builds: [{ code: CODE_1 }] });
  });

  it('[#23 E2] lists links to two pobb.in pastes and a maxroll PoB page, without fetching', () => {
    const finds = findBuilds(page({
      hrefs: [
        'https://pobb.in/AbCdEf123',
        'https://pobb.in/about',
        'https://www.poe-vault.com/other',
        'https://maxroll.gg/poe/pob/xyz789ab',
        'https://pobb.in/ZyXwVu987',
      ],
    }));
    expect(finds.builds).toEqual([
      { link: 'https://pobb.in/AbCdEf123' },
      { link: 'https://maxroll.gg/poe/pob/xyz789ab' },
      { link: 'https://pobb.in/ZyXwVu987' },
    ]);
  });

  it('[#23 E5] counts the same code twice on a page as one build', () => {
    const finds = findBuilds(page({ fields: [CODE_1], text: `copy this: ${CODE_1} or that ${CODE_2} ${CODE_1}` }));
    expect(finds.builds).toEqual([{ code: CODE_1 }, { code: CODE_2 }]);
  });

  it('treats a paste page and the code it shows as one build', () => {
    const finds = findBuilds(page({
      url: 'https://pobb.in/AbCdEf123?x=1',
      fields: [CODE_1],
      text: `https://pobb.in/AbCdEf123 ${CODE_1}`,
    }));
    expect(finds.builds).toEqual([{ code: CODE_1, link: 'https://pobb.in/AbCdEf123' }]);
  });

  it('keeps at most 50 builds from one page', () => {
    const hrefs = Array.from({ length: 80 }, (_, i) => `https://pobb.in/Paste${i}xyz`);
    expect(findBuilds(page({ hrefs })).builds).toHaveLength(50);
  });

  it('[#29 E1] finds maxroll planner embeds and planner pages as builds', () => {
    const finds = findBuilds(page({
      url: 'https://maxroll.gg/poe2/planner/abc123?x=1',
      planners: ['poe2/gemling01', 'poe/duel0001', 'poe2/gemling01', 'poe2/<bad>'],
    }));
    expect(finds.builds).toEqual([
      { link: 'https://maxroll.gg/poe2/planner/gemling01' },
      { link: 'https://maxroll.gg/poe/planner/duel0001' },
      { link: 'https://maxroll.gg/poe2/planner/abc123' },
    ]);
  });

  it('ignores short base64-looking text and non-https links', () => {
    const finds = findBuilds(page({ text: 'eNotACode', hrefs: ['http://pobb.in/AbCdEf123'] }));
    expect(finds.builds).toEqual([]);
  });
});
