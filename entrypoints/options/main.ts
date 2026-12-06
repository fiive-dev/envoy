import { renderOptions } from '../../src/options-view';
import { loadSettings, saveSettings, type Settings } from '../../src/settings';

const root = document.querySelector<HTMLElement>('#app')!;
const PRIVACY = 'https://github.com/fiive-dev/envoy/blob/main/PRIVACY.md';

const show = (s: Settings) =>
  renderOptions(root, s, (change) => { saveSettings(browser.storage.sync, change).then(show); }, PRIVACY);

loadSettings(browser.storage.sync).then(show);
// Another window (or the popup) changed them: show the new values.
browser.storage.onChanged.addListener((_changes, area) => { if (area === 'sync') loadSettings(browser.storage.sync).then(show); });
