import { describe, expect, it } from 'vitest';
import { badgeText, findsFor, forgetTab, recordFinds, type FoundStoreApi } from './found-store';

function fakeApi() {
  const session = new Map<string, unknown>();
  const badges = new Map<number, string>();
  const api: FoundStoreApi = {
    storage: {
      session: {
        set: async (items) => { for (const [k, v] of Object.entries(items)) session.set(k, v); },
        get: async (key) => (session.has(key) ? { [key]: session.get(key) } : {}),
        remove: async (key) => { session.delete(key); },
      },
    },
    action: {
      setBadgeText: async ({ tabId, text }) => { badges.set(tabId, text); },
      setBadgeBackgroundColor: async () => {},
    },
  };
  return { api, badges };
}

describe('found store', () => {
  it('[#23 E1] shows the count on that tab\'s badge and keeps the finds for the popup', async () => {
    const { api, badges } = fakeApi();
    const finds = { url: 'https://example.com/g', title: 'Guide', builds: [{ code: 'eN...' }] };
    await recordFinds(api, 7, finds);
    expect(badges.get(7)).toBe('1');
    expect(badges.has(8)).toBe(false);
    expect(await findsFor(api, 7, 'https://example.com/g')).toEqual(finds);
    expect(await findsFor(api, 7, 'https://elsewhere.example/')).toBeNull();

    await recordFinds(api, 7, { ...finds, builds: [] });
    expect(badges.get(7)).toBe('');
    await forgetTab(api, 7);
    expect(await findsFor(api, 7, 'https://example.com/g')).toBeNull();
  });

  it('keeps badge text short', () => {
    expect([0, 3, 99, 120].map(badgeText)).toEqual(['', '3', '99', '99+']);
  });
});
