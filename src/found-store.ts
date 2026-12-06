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
  await api.storage.session.set({ [keyFor(tabId)]: finds });
  await api.action.setBadgeText({ tabId, text: badgeText(finds.builds.length) });
  await api.action.setBadgeBackgroundColor({ tabId, color: '#8a6d2f' });
}

export async function findsFor(api: FoundStoreApi, tabId: number): Promise<PageFinds | null> {
  const got = await api.storage.session.get(keyFor(tabId));
  return (got[keyFor(tabId)] as PageFinds | undefined) ?? null;
}

export const forgetTab = (api: FoundStoreApi, tabId: number) => api.storage.session.remove(keyFor(tabId));
