import { forgetTab, recordFinds } from '../src/found-store';
import { codeBehind, pruneCodes } from '../src/code-fetcher';
import { isCodeBehindMessage, isFoundMessage, isUploadMessage } from '../src/messages';
import { uploadToPobbin } from '../src/uploader';
import type { GameData } from '../src/core/gear';

// The bundled PoE2 game data (1.4 MB), read only when a planner's gear is translated.
let gameData: Promise<GameData> | undefined;
const loadGameData = () => {
  gameData ??= fetch(browser.runtime.getURL('/data/poe2.json')).then((r) => { if (!r.ok) throw new Error(`game data: ${r.status}`); return r.json() as Promise<GameData>; });
  gameData.catch(() => { gameData = undefined; });
  return gameData;
};

/** A message from one of the extension's own pages (the popup), not a content script. */
const fromOwnPage = (sender: { id?: string; url?: string }) =>
  sender.id === browser.runtime.id && !!sender.url?.startsWith(browser.runtime.getURL('/'));

export default defineBackground(() => {
  // Stateless on purpose: Firefox runs this as an event page and Chrome as a
  // service worker, and both unload it when idle. Keep state in storage.
  browser.runtime.onMessage.addListener((message, sender) => {
    const tabId = sender.tab?.id;
    if (isFoundMessage(message) && tabId !== undefined && sender.id === browser.runtime.id) {
      // Returning the promise keeps the event page or worker alive until it
      // settles; older Chrome ignores it, which is harmless here.
      return recordFinds(browser, tabId, message.finds);
    }
  });
  browser.runtime.onMessage.addListener((message, sender) => {
    // Only the extension's own pages (the popup) ask for codes.
    if (isCodeBehindMessage(message) && fromOwnPage(sender)) {
      return codeBehind(message.link, {
        fetch: (url, init) => fetch(url, init),
        storage: browser.storage.local,
        now: Date.now,
        client: `envoy/${browser.runtime.getManifest().version}`,
        gameData: loadGameData,
      }, message.planners === 'trees' ? 'trees' : 'on');
    }
  });
  const prune = () => { pruneCodes(browser.storage.local, Date.now()).catch(() => {}); };
  browser.runtime.onMessage.addListener((message, sender) => {
    // Uploads come only from the extension's own pages, after a click there.
    if (isUploadMessage(message) && fromOwnPage(sender)) {
      return uploadToPobbin(
        { code: message.code, creditPage: message.creditPage },
        { fetch: (url, init) => fetch(url, init), storage: browser.storage.local, client: `envoy/${browser.runtime.getManifest().version}` },
      );
    }
  });
  browser.runtime.onStartup.addListener(prune);
  browser.runtime.onInstalled.addListener(prune);
  browser.tabs.onRemoved.addListener((tabId) => { forgetTab(browser, tabId).catch(() => {}); });
});
