// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { readCode, readBuildXml, type BuildContent } from './core/build';
import { actionFor, settle, type PopupBuild } from './popup-model';
import { render, type ViewState } from './popup-view';
import { createPopup, type PopupDeps } from './popup-controller';
import { loadSettings, saveSettings, type SettingsStorage } from './settings';
import type { Fetched } from './code-fetcher';
import { cachedUpload, uploadToPobbin } from './uploader';

const fixture = (name: string) => readFileSync(join(__dirname, '../fixtures/pob', name), 'utf8');
let poe1: BuildContent;
let poe2: BuildContent;
beforeAll(async () => {
  const a = await readCode(fixture('poe1-three-loadouts.code'));
  const b = await readCode(fixture('poe2-two-loadouts.code'));
  if (!a.ok || !b.ok) throw new Error('fixtures');
  poe1 = a.build;
  poe2 = b.build;
});

const ready = (build: BuildContent, codeSource?: string): PopupBuild => ({ state: 'ready', build, code: 'eN…', codeSource, from: 'on this page' });

function shown(s: Partial<ViewState>) {
  const root = document.createElement('main');
  const builds = s.builds ?? [];
  const choice = settle(builds, {}, undefined);
  render(root, { pageTitle: '', pageUrl: '', credit: true, builds, choice, action: choice && actionFor(builds, choice), ...s }, { choose: vi.fn(), go: vi.fn(), setCredit: vi.fn(), copy: vi.fn() });
  return root;
}

describe('popup', () => {
  it('[#25 E1] lists loadouts by title and opens the chosen one\'s official link', () => {
    const builds = [ready(poe1)];
    const root = shown({ builds });
    expect([...root.querySelectorAll('#pick-loadout option')].map((o) => o.textContent)).toEqual([
      'Leveling · Act 1-5',
      'Leveling · Act 6-10',
      'Mapping & Bossing (active in PoB)',
    ]);
    const choice = settle(builds, { loadout: 1, viewer: 'official' }, undefined)!;
    expect(actionFor(builds, choice)).toMatchObject({
      label: 'Open Leveling · Act 6-10 in Official tree',
      href: 'https://www.pathofexile.com/fullscreen-passive-skill-tree/3.30.0/AAAABgMCAAAEZYxL1LdTuw==',
    });
  });

  it('[#25 E2] opens poeplanner with the chosen loadout\'s tree code', () => {
    const builds = [ready(poe1)];
    const choice = settle(builds, { loadout: 0, viewer: 'poeplanner' }, undefined)!;
    expect(actionFor(builds, choice).href).toBe('https://poeplanner.com/AAAABgMCAAAEZYxL1Lc=');
  });

  it('[#25 E3] offers a PoE2 build only upload viewers', () => {
    const root = shown({ builds: [ready(poe2)] });
    expect([...root.querySelectorAll('#pick-viewer option')].map((o) => o.getAttribute('value'))).toEqual(['pobbin']);
  });

  it('[#25 E4] shows a title with HTML in it as plain text', () => {
    const r = readBuildXml('<PathOfBuilding><Tree><Spec title="&lt;img src=x onerror=alert(1)&gt;"/></Tree></PathOfBuilding>');
    if (!r.ok) throw new Error(r.reason);
    const root = shown({ builds: [ready(r.build)] });
    expect(root.querySelector('img')).toBeNull();
    expect(root.querySelector('#pick-loadout option')!.textContent).toBe('<img src=x onerror=alert(1)> (active in PoB)');
  });

  it('[#25 E5] says when no builds were found, and where envoy works', () => {
    const text = shown({ builds: [] }).textContent!;
    expect(text).toContain('No builds found on this page.');
    expect(text).toContain('pobb.in');
    expect(text).toContain('maxroll');
  });

  it('[#25 E6] preselects the viewer picked last time, when it fits', () => {
    expect(settle([ready(poe1)], {}, () => 'poeplanner')!.viewer).toBe('poeplanner');
    expect(settle([ready(poe2)], {}, () => 'poeplanner')!.viewer).toBe('pobbin');
  });

  it('[#25 E7] lists builds that couldn\'t be read, with the reason, beside the ones that work', () => {
    const builds: PopupBuild[] = [
      { state: 'failed', link: 'https://pobb.in/Gone12345', reason: 'pobb.in answered 404' },
      ready(poe1),
    ];
    const root = shown({ builds });
    expect(root.querySelector('details.failed')!.textContent).toContain('https://pobb.in/Gone12345: pobb.in answered 404');
    expect(root.querySelector('#go')!.hasAttribute('disabled')).toBe(false);
  });

  it('[#30 E2] shows how many things weren\'t matched, and why a planner fell back to trees, before upload', () => {
    const b: PopupBuild = { ...(ready(poe2) as Extract<PopupBuild, { state: 'ready' }>), unmatched: 3, notes: ['Gear and skills: this planner is for patch 0.6, newer than envoy\'s game data (0.5), so this opens with trees only.'] };
    const text = shown({ builds: [b] }).textContent!;
    expect(text).toContain("3 things not matched to envoy's game data, listed in the build's notes.");
    expect(text).toContain('so this opens with trees only.');
  });

  it('starts on the build\'s active loadout', () => {
    expect(settle([ready(poe1)], {}, undefined)!.loadout).toBe(2);
  });

  it('reuses a pobb.in code source instead of uploading', () => {
    const builds = [ready(poe2, 'https://pobb.in/AbCdEf123')];
    expect(actionFor(builds, settle(builds, {}, undefined)!)).toEqual({ label: 'Open in pobb.in', href: 'https://pobb.in/AbCdEf123', upload: false });
    const fresh = [ready(poe2, 'https://maxroll.gg/poe2/pob/x')];
    expect(actionFor(fresh, settle(fresh, {}, undefined)!)).toMatchObject({ upload: true, href: null });
  });
});

describe('popup controller', () => {
  const CODE1 = fixture('poe1-three-loadouts.code').trim();
  const CODE2 = fixture('poe2-two-loadouts.code').trim();

  function fakeDeps(over: Partial<PopupDeps> = {}) {
    const { sync, local } = fakeSync();
    const opened: string[] = [];
    const deps: PopupDeps = {
      finds: async () => ({ url: 'https://example.com/g', title: 'Guide', builds: [{ code: CODE1 }] }),
      codeBehind: async () => null,
      upload: async () => null,
      uploadedLink: async () => null,
      settings: () => loadSettings(sync),
      saveSettings: async (change) => { await saveSettings(sync, change); },
      openTab: async (url) => { opened.push(url); },
      close: () => {},
      ...over,
    };
    return { deps, local: sync, opened };
  }

  it('[#25 E6] remembers the viewer used, and preselects it next time', async () => {
    const { deps, local: sync, opened } = fakeDeps();
    const first = createPopup(deps, () => {});
    await first.start();
    expect(first.state.choice!.viewer).toBe('pobbin');
    first.choose({ viewer: 'poeplanner' });
    await first.go();
    expect((await loadSettings(sync)).viewers['PoE1.passive']).toBe('poeplanner');
    expect(opened).toEqual(['https://poeplanner.com/AAAABgMCAAAEZYxL1LdTuxhW']);

    const second = createPopup(deps, () => {});
    await second.start();
    expect(second.state.choice!.viewer).toBe('poeplanner');
  });

  it('[#25 E7] a popup reopened while a link is still fetching shows the finished result', async () => {
    // The background shares one fetch per link and caches it (#24); here, both popups wait on it.
    let finish!: (f: Fetched) => void;
    const fetching = new Promise<Fetched>((r) => { finish = r; });
    const { deps } = fakeDeps({
      finds: async () => ({ url: 'https://example.com/g', title: 'Guide', builds: [{ link: 'https://pobb.in/Slow12345' }] }),
      codeBehind: () => fetching,
    });
    const closed = createPopup(deps, () => {});
    void closed.start(); // closed before the fetch finished
    const reopened = createPopup(deps, () => {});
    const started = reopened.start();
    await vi.waitFor(() => expect(reopened.state.builds[0]?.state).toBe('loading'));
    finish({ ok: true, code: CODE2, codeSource: 'https://pobb.in/Slow12345' });
    await started;
    expect(reopened.state.builds[0]).toMatchObject({ state: 'ready', codeSource: 'https://pobb.in/Slow12345' });
    expect(reopened.state.action).toMatchObject({ href: 'https://pobb.in/Slow12345' });
  });

  it('keeps the build on screen while an earlier one finishes loading', async () => {
    let finish!: (f: Fetched) => void;
    const { deps } = fakeDeps({
      finds: async () => ({ url: 'https://example.com/g', title: 'Guide', builds: [{ link: 'https://pobb.in/Later1234' }, { code: CODE1 }] }),
      codeBehind: () => new Promise((r) => { finish = r; }),
    });
    const popup = createPopup(deps, () => {});
    const started = popup.start();
    await vi.waitFor(() => expect(popup.state.choice?.build).toBe(1));
    finish({ ok: true, code: CODE2, codeSource: 'https://pobb.in/Later1234' });
    await started;
    expect(popup.state.choice!.build).toBe(1);
  });

  it('keeps the viewer the user picked when a loadout can\'t use it for a moment', async () => {
    const { deps } = fakeDeps({ finds: async () => ({ url: 'u', title: '', builds: [{ code: CODE1 }, { code: CODE2 }] }) });
    const popup = createPopup(deps, () => {});
    await popup.start();
    popup.choose({ viewer: 'official' });
    popup.choose({ build: 1 });
    expect(popup.state.choice!.viewer).toBe('pobbin');
    popup.choose({ build: 0 });
    expect(popup.state.choice!.viewer).toBe('official');
  });

  it('opens one tab on a double click', async () => {
    const { deps, opened } = fakeDeps();
    const popup = createPopup(deps, () => {});
    await popup.start();
    popup.choose({ viewer: 'official' });
    await Promise.all([popup.go(), popup.go()]);
    expect(opened).toHaveLength(1);
  });
});

describe('popup and planners', () => {
  const CODE1 = fixture('poe1-three-loadouts.code').trim();
  const finds = { url: 'https://maxroll.gg/poe2/build-guides/x', title: 'Guide', builds: [{ code: CODE1 }, { link: 'https://maxroll.gg/poe2/planner/gemling01' }] };

  async function open(planners: 'on' | 'off') {
    const { sync } = fakeSync();
    await saveSettings(sync, (s) => ({ ...s, planners }));
    const asked: string[] = [];
    const popup = createPopup({
      finds: async () => finds,
      codeBehind: async (link) => { asked.push(link); return { ok: false, reason: 'planners.maxroll.gg answered 404' }; },
      upload: async () => null,
      uploadedLink: async () => null,
      settings: () => loadSettings(sync),
      saveSettings: async (c) => { await saveSettings(sync, c); },
      openTab: async () => {},
      close: () => {},
    }, () => {});
    await popup.start();
    return { popup, asked };
  }

  it('[#29 E4] shows why a planner failed while the page\'s other builds still work', async () => {
    const { popup } = await open('on');
    expect(popup.state.builds.map((b) => b.state)).toEqual(['ready', 'failed']);
    expect(popup.state.builds[1]).toMatchObject({ reason: 'planners.maxroll.gg answered 404' });
    expect(popup.state.choice).not.toBeNull();
  });

  it('[#29 E5] with planners Off, leaves planner builds out and still lists PoB codes', async () => {
    const { popup, asked } = await open('off');
    expect(asked).toEqual([]);
    expect(popup.state.builds.map((b) => b.state)).toEqual(['ready']);
  });
});

describe('popup uploads', () => {
  const CODE1 = fixture('poe1-three-loadouts.code').trim();
  const page = { url: 'https://www.poe-vault.com/poe1/arc', title: 'Guide' };

  function setup(over: Partial<PopupDeps> = {}) {
    const { sync, local } = fakeSync();
    const opened: string[] = [];
    const uploads: unknown[] = [];
    const deps: PopupDeps = {
      finds: async () => ({ ...page, builds: [{ code: CODE1 }] }),
      codeBehind: async () => null,
      upload: async (req) => { uploads.push(req); return { ok: true, link: 'https://pobb.in/New123456' }; },
      uploadedLink: async () => null,
      settings: () => loadSettings(sync),
      saveSettings: async (change) => { await saveSettings(sync, change); },
      openTab: async (url) => { opened.push(url); },
      close: () => {},
      ...over,
    };
    return { deps, opened, uploads, local: sync };
  }

  it('[#26 E1] uploads a build read off the page and opens the returned link', async () => {
    const { deps, opened, uploads } = setup();
    const popup = createPopup(deps, () => {});
    await popup.start();
    expect(popup.state.action).toMatchObject({ upload: true, label: 'Upload to pobb.in & open' });
    await popup.go();
    expect(uploads).toEqual([{ code: CODE1, creditPage: page.url }]);
    expect(opened).toEqual(['https://pobb.in/New123456']);
  });

  it('[#26 E3] sends no credit page once the credit is switched off, and remembers that', async () => {
    const { deps, uploads, local } = setup();
    const popup = createPopup(deps, () => {});
    await popup.start();
    await popup.setCredit(false);
    await popup.go();
    expect(uploads).toEqual([{ code: CODE1, creditPage: undefined }]);
    expect((await loadSettings(local)).credit).toBe(false);
  });

  it('[#26 E4] opens a build that came from pobb.in without uploading', async () => {
    const { deps, opened, uploads } = setup({
      finds: async () => ({ ...page, builds: [{ link: 'https://pobb.in/Old123456' }] }),
      codeBehind: async () => ({ ok: true, code: CODE1, codeSource: 'https://pobb.in/Old123456' }),
    });
    const popup = createPopup(deps, () => {});
    await popup.start();
    await popup.go();
    expect(uploads).toEqual([]);
    expect(opened).toEqual(['https://pobb.in/Old123456']);
  });

  it('[#26 E5] a reopened popup shows the link from an upload that finished after it closed', async () => {
    // The background's upload saves its result; the next popup reads it back the same way main.ts does.
    const store = new Map<string, unknown>();
    const storage = {
      get: async (k: string) => (store.has(k) ? { [k]: store.get(k) } : {}),
      set: async (items: Record<string, unknown>) => { for (const [k, v] of Object.entries(items)) store.set(k, v); },
    };
    const background = { fetch: async () => new Response('Done12345'), storage, client: 'envoy/test' };
    let closedPopupsUpload!: Promise<unknown>;
    const first = setup({ upload: (req) => (closedPopupsUpload = uploadToPobbin(req, background)) as never });
    const closed = createPopup(first.deps, () => {});
    await closed.start();
    void closed.go(); // the popup closes before the reply comes back
    await closedPopupsUpload;

    const { deps } = setup({ uploadedLink: (req) => cachedUpload(req, storage) });
    const reopened = createPopup(deps, () => {});
    await reopened.start();
    expect(reopened.state.action).toMatchObject({ label: 'Open in pobb.in', href: 'https://pobb.in/Done12345', upload: false });
  });

  it('[#26 E6] shows a failed upload in full, with copy buttons, and opens nothing', async () => {
    const { deps, opened } = setup({
      upload: async () => ({ ok: false, reason: 'pobb.in refused the upload (413)', status: 413, reply: 'too big', sentTo: 'https://pobb.in/pob/' }),
    });
    const popup = createPopup(deps, () => {});
    await popup.start();
    await popup.go();
    expect(opened).toEqual([]);
    const copy = vi.fn(async () => {});
    const root = document.createElement('main');
    render(root, popup.state, { choose: vi.fn(), go: vi.fn(), setCredit: vi.fn(), copy });
    const panel = root.querySelector('.failure')!;
    expect(panel.textContent).toContain('pobb.in refused the upload (413)');
    expect(panel.querySelector('pre')!.textContent).toContain('Reply: too big');
    const [details, code] = panel.querySelectorAll('button');
    details!.click();
    code!.click();
    expect(copy.mock.calls.map((c) => (c as unknown[])[0])).toEqual([popup.state.failure!.details, CODE1]);
  });
});

function fakeSync() {
  const map = new Map<string, unknown>();
  const sync: SettingsStorage = {
    get: async (keys) => Object.fromEntries(keys.filter((k) => map.has(k)).map((k) => [k, map.get(k)])),
    set: async (items) => { for (const [k, v] of Object.entries(items)) map.set(k, structuredClone(v)); },
  };
  return { sync, local: sync };
}
