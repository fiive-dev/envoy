// Keeps what each tab's content script found, for the popup, and shows the
// count on that tab's toolbar badge. storage.session survives the background
// unloading but not a browser restart, which is what a tab's finds need.

import type { PageFinds } from './core/find';

export interface FoundStoreApi {
  storage: { session: { set(items: Record<string, unknown>): Promise<void>; get(key: string): Promise<Record<string, unknown>>; remove(key: string): Promise<void> } };
  action: {
    setBadgeText(details: { tabId: number; text: string }): Promise<void>;
    setBadgeBackgroundColor(details: { tabId: number; color: string }): Promise<void>;
  };
}

const keyFor = (tabId: number) => `found:${tabId}`;

export const badgeText = (count: number) => (count <= 0 ? '' : count > 99 ? '99+' : String(count));

export async function recordFinds(api: FoundStoreApi, tabId: number, finds: PageFinds) {
  // Badge first: it's what the reader sees, and must not wait on storage.
  await api.action.setBadgeText({ tabId, text: badgeText(finds.builds.length) });
  await api.action.setBadgeBackgroundColor({ tabId, color: '#8a6d2f' });
  await api.storage.session.set({ [keyFor(tabId)]: finds });
}

/** The finds for a tab, if they belong to the page it shows now (a tab that
 * left the guide sites keeps its old entry until it closes). */
export async function findsFor(api: FoundStoreApi, tabId: number, tabUrl: string): Promise<PageFinds | null> {
  const got = await api.storage.session.get(keyFor(tabId));
  const finds = got[keyFor(tabId)] as PageFinds | undefined;
  return finds && finds.url === tabUrl ? finds : null;
}

export const forgetTab = (api: FoundStoreApi, tabId: number) => api.storage.session.remove(keyFor(tabId));
