import { forgetTab, recordFinds } from '../src/found-store';
import { isFoundMessage } from '../src/messages';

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
  browser.tabs.onRemoved.addListener((tabId) => { forgetTab(browser, tabId).catch(() => {}); });
});
