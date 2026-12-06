import { renderOptions } from '../../src/options-view';
import { loadSettings, saveSettings, type Settings } from '../../src/settings';

const root = document.querySelector<HTMLElement>('#app')!;
const PRIVACY = 'https://github.com/fiive-dev/envoy/blob/main/PRIVACY.md';
let shown = '';

function show(s: Settings) {
  // Rebuild only when something really changed (another window, or the popup),
  // and keep focus where it was.
  const key = JSON.stringify(s);
  if (key === shown) return;
  shown = key;
  const focused = document.activeElement?.id;
  renderOptions(root, s, (change) => { saveSettings(browser.storage.sync, change).catch(() => {}); }, PRIVACY);
  if (focused) document.getElementById(focused)?.focus();
}

loadSettings(browser.storage.sync).then(show);
browser.storage.onChanged.addListener((_changes, area) => {
  if (area === 'sync') loadSettings(browser.storage.sync).then(show);
});
