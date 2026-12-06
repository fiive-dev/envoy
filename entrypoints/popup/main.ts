import { findsFor } from '../../src/found-store';
import type { Fetched } from '../../src/code-fetcher';
import type { CodeBehindMessage } from '../../src/messages';
import { createPopup } from '../../src/popup-controller';
import { render } from '../../src/popup-view';

const root = document.querySelector<HTMLElement>('#app')!;

const popup = createPopup(
  {
    async finds() {
      // Dev builds can point the popup, opened as a page, at another tab (?tab=<id>) for testing.
      const testTab = import.meta.env.DEV ? Number(new URLSearchParams(location.search).get('tab')) : 0;
      const [tab] = testTab ? [await browser.tabs.get(testTab)] : await browser.tabs.query({ active: true, currentWindow: true });
      return tab?.id !== undefined && tab.url ? findsFor(browser, tab.id, tab.url) : null;
    },
    codeBehind: (link) => browser.runtime.sendMessage({ type: 'code-behind', link } satisfies CodeBehindMessage) as Promise<Fetched | null>,
    getLocal: async (key) => (await browser.storage.local.get(key))[key],
    setLocal: (key, value) => browser.storage.local.set({ [key]: value }),
    openTab: async (url) => { await browser.tabs.create({ url }); },
    close: () => window.close(),
  },
  (state) => render(root, state, { choose: (c) => popup.choose(c), go: () => void popup.go() }),
);

popup.start().catch((e) => {
  popup.state.error = `Something went wrong: ${e instanceof Error ? e.message : String(e)}`;
  render(root, popup.state, { choose: (c) => popup.choose(c), go: () => void popup.go() });
});
