// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PageFinds } from './core/find';
import { watchPage } from './page-watch';

const CODE = readFileSync(join(__dirname, '../fixtures/pob/poe1-three-loadouts.code'), 'utf8').trim();

describe('watchPage', () => {
  let stop = () => {};
  afterEach(() => {
    stop();
    vi.useRealTimers();
    document.body.replaceChildren();
  });

  function watch() {
    const reports: PageFinds[] = [];
    stop = watchPage({ doc: document, win: window, report: (f) => reports.push(f), delay: 50 });
    return reports;
  }

  it('[#23 E3] finds a code rendered after load, and reports again', async () => {
    vi.useFakeTimers();
    const reports = watch();
    expect(reports.at(-1)!.builds).toEqual([]);

    const box = document.createElement('textarea');
    box.value = CODE;
    document.body.append(box);
    await vi.advanceTimersByTimeAsync(60);

    expect(reports.at(-1)!.builds).toEqual([{ code: CODE }]);
  });

  it('[#23 E4] clears the old builds and finds the new ones after in-page navigation', async () => {
    vi.useFakeTimers();
    const a = document.createElement('a');
    a.href = 'https://pobb.in/FirstGuide1';
    document.body.append(a);
    const reports = watch();
    expect(reports.at(-1)!.builds).toEqual([{ link: 'https://pobb.in/FirstGuide1' }]);

    history.pushState({}, '', '/second-guide');
    const b = document.createElement('a');
    b.href = 'https://pobb.in/SecondGuide2';
    document.body.replaceChildren(b);
    await vi.advanceTimersByTimeAsync(60);

    expect(reports.at(-1)!.url).toMatch(/\/second-guide$/);
    expect(reports.at(-1)!.builds).toEqual([{ link: 'https://pobb.in/SecondGuide2' }]);
  });

  it('still reads a page that never stops changing', async () => {
    vi.useFakeTimers();
    const reports: PageFinds[] = [];
    stop = watchPage({ doc: document, win: window, report: (f) => reports.push(f), delay: 400, maxWait: 2000 });
    const ticker = document.createElement('span');
    document.body.append(ticker);
    const box = document.createElement('textarea');
    box.value = CODE;
    document.body.append(box);
    for (let i = 0; i < 30; i++) {
      ticker.textContent = String(i);
      await vi.advanceTimersByTimeAsync(100);
    }
    expect(reports.at(-1)!.builds).toEqual([{ code: CODE }]);
  });

  it('[#29 E1] reads maxroll planner embeds off the page', () => {
    const embed = document.createElement('div');
    embed.dataset.poe2Profile = 'gemling01';
    const old = document.createElement('div');
    old.dataset.poeProfile = 'duel0001';
    document.body.append(embed, old);
    const reports = watch();
    expect(reports.at(-1)!.builds).toEqual([
      { link: 'https://maxroll.gg/poe2/planner/gemling01' },
      { link: 'https://maxroll.gg/poe/planner/duel0001' },
    ]);
  });

  it('reads the page once per burst of changes', async () => {
    vi.useFakeTimers();
    const reports = watch();
    for (let i = 0; i < 20; i++) {
      const a = document.createElement('a');
      a.href = `https://pobb.in/Burst${i}abc`;
      document.body.append(a);
      await vi.advanceTimersByTimeAsync(10);
    }
    await vi.advanceTimersByTimeAsync(60);
    expect(reports).toHaveLength(2);
    expect(reports[1]!.builds).toHaveLength(20);
  });
});
