// PROTOTYPE: sets the toolbar badge to the number of builds the content script found.
const api = globalThis.browser ?? globalThis.chrome;
api.runtime.onMessage.addListener((msg, sender) => {
  if (msg?.type !== 'found' || !sender.tab) return;
  const n = msg.count;
  api.action.setBadgeText({ tabId: sender.tab.id, text: n ? String(n) : '' });
  api.action.setBadgeBackgroundColor?.({ tabId: sender.tab.id, color: '#b5651d' });
});
