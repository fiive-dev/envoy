# One extension, Firefox first and Chrome too (as of 2026-12-05)

## Recommendation

Use **plain MV3 with the `browser` namespace and no framework, no polyfill**. Add one small build step (e.g. Vite or esbuild, for TypeScript) and use Mozilla's `web-ext` to run, lint and sign. Ship **one `manifest.json`**:

- `background: { "scripts": [...], "service_worker": "..." }` gives Firefox an event page and Chrome a service worker.
- Firefox gets `browser_specific_settings.gecko.id` and `data_collection_permissions: { required: ["none"] }`.
- The guide-site list goes in `content_scripts.matches`, so it shows in the install prompt in both browsers.
- "All sites" goes in `optional_host_permissions`. Request it from a popup click with `permissions.request`, then turn it on with `scripting.registerContentScripts`.
- `action` handles the badge and popup. Show the badge per tab, using `tabId`.
- `bookmarks` creates real bookmarks.

`browser.*` with promises now works in both browsers natively: Firefox has always supported it, and Chrome does from version 148. That removes the main reason for webextension-polyfill, and most of the reason for WXT. WXT is still at 0.21.x (pre-1.0) and builds **MV2** for Firefox by default. For this small an extension, it adds more than it saves.

Personal use on Firefox release needs a free AMO account, API keys, and `web-ext sign --channel unlisted`. Mozilla says signing takes up to 24 hours. Developer Edition, Nightly and ESR can run unsigned builds instead. On Chrome, "Load unpacked" is free. The Web Store costs a one-time $5 and isn't needed for personal use.

---

## 1. Background: event page (Firefox) vs service worker (Chrome)

- Firefox **does not support** `background.service_worker`. In MV3 it uses `background.scripts` or `background.page` as a non-persistent event page. https://developer.mozilla.org/docs/Mozilla/Add-ons/WebExtensions/manifest.json/background
- In MV3, Chrome supports only `service_worker`. From Chrome 121 it **ignores** `scripts`/`page` in an MV3 manifest; before that, it refused to load such a manifest. (same URL)
- MDN's recommended cross-browser form is to set both keys: Chrome starts the service worker and Firefox (and Safari) start an event page. From Firefox 121, the event page starts even when `service_worker` is also present. (same URL)
- `persistent: true` is an error in MV3. Both kinds of background can unload when idle, so keep state in `storage`, not in globals. (same URL)
- What this means for the code: write the background as a stateless event handler. That runs correctly in both an event page and a service worker. Avoid DOM APIs in it, since the service worker has none (inference from the above).

## 2. Host permissions, the site list, and optional "all sites"

- **Firefox ≥127:** MV3 `host_permissions` and `content_scripts` hosts are shown in the install prompt and granted at install. The user can still revoke them at any time in about:addons. https://blog.mozilla.org/addons/2024/05/14/manifest-v3-updates/ and https://developer.mozilla.org/docs/Mozilla/Add-ons/WebExtensions/manifest.json/host_permissions
- New host permissions requested by an **update** are not shown to the user in Firefox (bug 1893232). MDN advises checking with `permissions.contains` and asking with `permissions.request`. (host_permissions URL above)
- **Chrome** shows host permissions in the install prompt (host_permissions URL above). Users can also narrow site access to "When you select the extension", "On specific sites" or "On all sites". https://support.google.com/chrome_webstore/answer/2664769?hl=en
- `optional_host_permissions` (MV3) lists hosts to request after install. Users can toggle them in Firefox's Add-ons Manager Permissions tab. Watch for changes with `permissions.onAdded`/`onRemoved`. https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/optional_host_permissions
- `permissions.request` must be called **in a user-action handler**, such as a click in the popup. Firefox: https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/permissions. Chrome: https://developer.chrome.com/docs/extensions/develop/security-privacy/user-privacy
- After "all sites" is granted, register the content script at runtime with `scripting.registerContentScripts`. This needs the `scripting` permission plus host permission. It works in MV3 on Chrome and on Firefox 101+. Registrations persist across restarts by default (`persistAcrossSessions: true`) but are **cleared on extension update**, so re-register in `runtime.onInstalled` when the reason is `"update"`. https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/scripting/registerContentScripts and https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/scripting/RegisteredContentScript
- **Not verified:** whether `"<all_urls>"` and `"*://*/*"` show different prompt wording in each browser when placed in `optional_host_permissions`.

## 3. Content scripts on a site list

- Declare the guide sites in `content_scripts[].matches`. As of Firefox 127, those hosts appear in the install prompt (host_permissions URL in §2).
- Differences worth knowing, from https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Chrome_incompatibilities:
  - In Firefox, a content script's `fetch` needs **absolute URLs**. Chrome resolves relative URLs against the page.
  - In Firefox, a content script stays injected after the user navigates away (page cache). In Chrome it is destroyed. Use `pageshow`/`pagehide` to handle this.
  - Use `addEventListener`, not `onclick =`, which overwrites the page's own handler in Firefox.
- Guide sites that change content without a page load (SPAs) would need a MutationObserver. That is general practice, not a browser difference, and isn't sourced here.

## 4. Toolbar badge and popup (`action`)

- `action.default_popup` sets the popup, and `action.setPopup` changes it. `action.openPopup` is available from Chrome 127. https://developer.chrome.com/docs/extensions/reference/api/action
- `setBadgeText({ text, tabId })` sets a per-tab badge. Firefox resets it **when the tab navigates to a new page**: https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/action/setBadgeText. Chrome resets it **when the tab is closed**; its page doesn't say whether navigation resets it (unverified). So set the badge again from the content script on each page load in both browsers.
- Keep badge text to about 4 characters. From Chrome 152, text over 100 bytes is rejected. (both URLs above)
- Firefox also accepts `windowId`. Passing both `tabId` and `windowId` fails. (MDN URL above)

## 5. Bookmarks API and sync

- Needs the `"bookmarks"` permission. `create`, `search`, `getTree` and the rest are the same API in both browsers, since Firefox's is based on Chromium's. Neither allows writing to the root node. https://developer.mozilla.org/docs/Mozilla/Add-ons/WebExtensions/API/bookmarks
- If `parentId` is omitted, the bookmark goes in "Other Bookmarks" in both browsers. Create bookmarks one after another if order matters, because concurrent creates can land in any order. https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/bookmarks/create
- **Firefox sync:** bookmarks made through the API are ordinary bookmarks. Firefox Sync syncs bookmarks when the user has that type ticked. https://support.mozilla.org/en-US/kb/how-do-i-choose-what-types-information-sync-firefox. **Not verified** from a primary source that API-created bookmarks sync with no extra step, but nothing suggests they are treated differently.
- **Chrome sync changed in 2025:** signed-in users who haven't turned on full sync can have **two** bookmark subtrees, with two "Bookmarks bar" and two "Other bookmarks" folders: one synced to the account and one local. Extensions should identify folders by `folderType` (`bookmarks-bar`, `other`, `mobile`, `managed`) and `syncing`, **not by id or name**, and should not assume there is only one of each. https://developer.chrome.com/blog/bookmarks-sync-changes and https://developer.chrome.com/docs/extensions/reference/api/bookmarks
- Chrome no longer limits bookmark writes; the quota constants are deprecated. (Chrome bookmarks URL above)
- Suggestion: create a named "PoE trees" folder once under the `other` folder with `syncing: true`, falling back to any `other` folder, and keep its id in `storage.local`. Firefox has no `folderType`/`syncing` fields per MDN (unverified that it lacks them entirely), so feature-detect them.

## 6. `browser` namespace, webextension-polyfill, or WXT?

- **Chrome 148+** exposes all extension APIs under `browser` as the same objects as `chrome`, with promises. From the same version, `runtime.onMessage` listeners can return a Promise. On Chrome 148+ the polyfill does nothing. https://developer.chrome.com/docs/extensions/develop/concepts/browser-namespace. Announced at I/O 2026: https://developer.chrome.com/blog/extensions-io-2026?hl=en
- MDN: "Support for the `browser` namespace and promises are no longer a source of incompatibility." It recommends the polyfill only for older Chrome. https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Chrome_incompatibilities
- For a personal tool running on current browsers, use `browser.*` directly. A one-line fallback, `globalThis.browser ??= chrome`, covers Chrome older than 148, which Chrome's guide suggests. (browser-namespace URL above)
- **WXT:** "Next-gen framework… like Nuxt, but for Web Extensions", with about 10.8k GitHub stars (https://github.com/wxt-dev/wxt). The latest release is **v0.21.5 (26 Oct 2026)**, with no 1.0 yet (https://www.github.com/wxt-dev/wxt/releases). It **targets MV2 for Firefox by default**, so `--mv3` must be passed (https://wxt.dev/knowledge/docs.txt). It ships its own unified `browser` export, and the polyfill is optional (https://wxt.dev/guide/key-concepts/web-extension-polyfill.html). It is a reasonable choice for a larger extension with a UI framework. For a popup, one content script and one background script, it adds a pre-1.0 dependency and a second set of conventions beside SvelteKit. Plain is the boring choice.
- `web-ext` covers the dev loop for both browsers: `web-ext run -t firefox-desktop -t chromium` runs in both at once, and `web-ext sign` signs for Firefox. https://extensionworkshop.com/documentation/develop/web-ext-command-reference

## 7. Firefox signing for a personal (unlisted) add-on

- Release and Beta Firefox only install **signed** extensions. **Developer Edition, Nightly and ESR** can install unsigned ones after setting `xpinstall.signatures.required` to `false` in about:config, and the extension must have an add-on ID. https://extensionworkshop.com/documentation/publish/signing-and-distribution-overview/
- Steps:
  1. Create an AMO account and confirm the email (same URL).
  2. Generate JWT API credentials on AMO's developer key page.
  3. Run `web-ext sign --channel unlisted` with `WEB_EXT_API_KEY` and `WEB_EXT_API_SECRET` set. It waits up to 15 minutes by default (`--approval-timeout`) and downloads the signed copy. https://extensionworkshop.com/documentation/develop/web-ext-command-reference
- web-ext 8+ supports first submissions and updates for both channels. https://extensionworkshop.com/documentation/publish/signing-and-distribution-overview/
- **Wait time:** every submission goes through automated validation, and Mozilla says signing "can take up to 24 hours, or longer" if picked for manual review. Any add-on can be reviewed manually later. (same URL) **Not verified:** the typical real-world time for unlisted builds. Anecdotally it is minutes, which matches the 15-minute default timeout, but no primary source states a number.
- An MV3 extension **must have an ID** in `browser_specific_settings.gecko.id` before submission. An ID is also needed for `storage.sync` and for installing an unsigned XPI. https://extensionworkshop.com/documentation/develop/extensions-and-the-add-on-id/
- **Data-collection declaration:** from 3 Nov 2025, new extensions must declare `browser_specific_settings.gecko.data_collection_permissions`. `{"required": ["none"]}` declares that the extension collects nothing. Firefox desktop supports this from 140 and Android from 142. https://blog.mozilla.org/addons/2025/10/23/data-collection-consent-changes-for-new-firefox-extensions/ and https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent/. **Not verified** whether this applies to unlisted submissions, though the submission gate suggests it covers all signing.
- Installing the signed `.xpi`: in Add-ons and themes, open the cog menu and choose "Install Add-on From File". This also works on Firefox for Android through a hidden menu. https://extensionworkshop.com/documentation/publish/install-self-distributed/ (Automatic updates for self-hosted builds via `update_url` aren't covered on that page; unverified here.)
- Temporary loading via about:debugging → This Firefox → Load Temporary Add-on lasts **until restart**. https://extensionworkshop.com/documentation/develop/temporary-installation-in-firefox/
- Mozilla has no current plans to drop MV2 (https://blog.mozilla.org/addons/2024/05/14/manifest-v3-updates/). MV3 is still the choice here because the codebase is shared with Chrome.

## 8. Chrome for personal use

- Load unpacked: open `chrome://extensions`, turn on Developer mode, click "Load unpacked" and choose the build folder. https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world. **Not verified** from that page: whether Chrome shows a developer-mode warning at startup, or how long an unpacked install persists. It is generally understood to persist across restarts.
- The Chrome Web Store needs a developer account with a **one-time registration fee** (https://developer.chrome.com/webstore/register). The amount, **$5**, comes from https://blog.chromium.org/2010/08/security-improvements-and-registration.html; the current docs page doesn't state it. It isn't needed for personal use.
