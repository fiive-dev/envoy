// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { renderOptions } from './options-view';
import { createPopup } from './popup-controller';
import { clean, DEFAULTS, loadSettings, saveSettings, VIEWER_KEYS, viewersForKind, type Settings, type SettingsStorage } from './settings';

function fakeSync() {
  const map = new Map<string, unknown>();
  const sync: SettingsStorage = {
    get: async (keys) => Object.fromEntries(keys.filter((k) => map.has(k)).map((k) => [k, structuredClone(map.get(k))])),
    set: async (items) => { for (const [k, v] of Object.entries(items)) map.set(k, structuredClone(v)); },
  };
  return { sync, map };
}

function options(s: Settings, onSave: (next: Settings) => void = () => {}) {
  const root = document.createElement('main');
  renderOptions(root, s, (change) => onSave(change(s)), 'https://example.com/privacy');
  return root;
}

describe('settings', () => {
  it('[#27 E1] start with pobb.in for passive trees and poeplanner for atlas trees', async () => {
    const { sync } = fakeSync();
    expect(await loadSettings(sync)).toEqual({
      viewers: { 'PoE1.passive': 'pobbin', 'PoE2.passive': 'pobbin', 'PoE1.atlas': 'poeplanner', 'PoE2.atlas': 'poeplanner' },
      credit: true,
      planners: 'on',
    });
  });

  it('[#27 E2] a viewer changed in the options page is preselected in the popup', async () => {
    const { sync } = fakeSync();
    let saved: Settings | undefined;
    const root = options(await loadSettings(sync), (next) => { saved = next; });
    const pick = root.querySelector<HTMLSelectElement>('#viewer-PoE1\\.passive')!;
    pick.value = 'poeplanner';
    pick.dispatchEvent(new Event('change'));
    await saveSettings(sync, () => saved!);

    const code = readFileSync(join(__dirname, '../fixtures/pob/poe1-three-loadouts.code'), 'utf8').trim();
    const popup = createPopup({
      finds: async () => ({ url: 'u', title: 't', builds: [{ code }] }),
      codeBehind: async () => null,
      upload: async () => null,
      uploadedLink: async () => null,
      settings: () => loadSettings(sync),
      saveSettings: async (c) => { await saveSettings(sync, c); },
      openTab: async () => {},
      close: () => {},
    }, () => {});
    await popup.start();
    expect(popup.state.choice!.viewer).toBe('poeplanner');
  });

  it('[#27 E3] are kept in storage.sync, so they follow the reader across browsers', () => {
    for (const file of ['entrypoints/popup/main.ts', 'entrypoints/options/main.ts']) {
      const source = readFileSync(join(__dirname, '..', file), 'utf8');
      expect(source).toMatch(/loadSettings\(browser\.storage\.sync\)/);
      expect(source).not.toMatch(/Settings\(browser\.storage\.local/);
    }
  });

  it('[#27 E4] fall back to the defaults for unknown or out-of-date values', () => {
    expect(clean(undefined)).toEqual(DEFAULTS);
    expect(clean('garbage')).toEqual(DEFAULTS);
    expect(clean({ viewers: { 'PoE2.passive': 'official', 'PoE1.passive': 'retired-site', 'PoE1.atlas': 'poeplanner' }, credit: 'yes', planners: 'sometimes' })).toEqual(DEFAULTS);
    expect(clean({ viewers: { 'PoE1.passive': 'official' }, credit: false, planners: 'trees' })).toEqual({
      ...DEFAULTS, viewers: { ...DEFAULTS.viewers, 'PoE1.passive': 'official' }, credit: false, planners: 'trees',
    });
  });

  it('[#27 E5] the options page offers only viewers that can read that game and tree kind', () => {
    const root = options(DEFAULTS);
    const offered = (key: string) => [...root.querySelectorAll(`#viewer-${key.replace('.', '\\.')} option`)].map((o) => o.getAttribute('value'));
    expect(offered('PoE1.passive')).toEqual(['pobbin', 'official', 'poeplanner', 'poedb']);
    expect(offered('PoE2.passive')).toEqual(['pobbin']);
    expect(offered('PoE1.atlas')).toEqual(['poeplanner']);
    for (const key of VIEWER_KEYS) expect(offered(key)).toEqual(viewersForKind(key).map((v) => v.id));
  });

  it('[#27 E6] offers On, Trees only and Off for planner builds, On by default', () => {
    let saved: Settings | undefined;
    const root = options(DEFAULTS, (next) => { saved = next; });
    const radios = [...root.querySelectorAll<HTMLInputElement>('input[name=planners]')];
    expect(radios.map((r) => [r.value, r.checked])).toEqual([['on', true], ['trees', false], ['off', false]]);
    radios[2]!.checked = true;
    radios[2]!.dispatchEvent(new Event('change'));
    expect(saved!.planners).toBe('off');
  });

  it('saves only what changed, so pages saving different settings don\'t undo each other', async () => {
    const { sync, map } = fakeSync();
    await Promise.all([
      saveSettings(sync, (s) => ({ ...s, credit: false })),
      saveSettings(sync, (s) => ({ ...s, planners: 'trees' })),
    ]);
    expect(await loadSettings(sync)).toMatchObject({ credit: false, planners: 'trees' });
    const writes = map.size;
    await saveSettings(sync, (s) => s);
    expect(map.size).toBe(writes);
  });

  it('the credit line switch saves', () => {
    let saved: Settings | undefined;
    const root = options(DEFAULTS, (next) => { saved = next; });
    const box = root.querySelector<HTMLInputElement>('#credit')!;
    box.checked = false;
    box.dispatchEvent(new Event('change'));
    expect(saved!.credit).toBe(false);
  });
});
