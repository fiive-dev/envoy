# envoy privacy policy

envoy is a browser extension that finds Path of Building builds on Path of Exile guide pages and opens them in the viewer you choose. This page says what it reads, what it sends, and where. Last updated 2026-12-06.

## What envoy reads

- **On guide sites only:** pobb.in, pob.codes, poe.ninja, poedb.tw, poe2db.tw, maxroll.gg (Path of Exile pages), mobalytics.gg (Path of Exile pages) and poe-vault.com. On these pages envoy looks for Path of Building codes and links to them. It reads nothing on other sites.
- When you open the popup, envoy reads the current tab's address and title to show what it found there.
- What it finds stays in your browser, in the extension's own storage, until you close the tab.

## What envoy sends, and to whom

envoy has no server of its own, no account, no analytics and no tracking. It contacts these sites only:

- **To read a build behind a link** (pobb.in, api.pob.codes, maxroll.gg, poe.ninja, poedb.tw, poe2db.tw): a request for that build (the same address Path of Building uses, except pobb.in, where envoy reads the paste page itself), with an `X-Client: envoy/<version>` header and no cookies.
- **To read a maxroll planner** on a maxroll guide (planners.maxroll.gg): envoy fetches the planner's public data, the same way the guide page does, and turns it into a build inside your browser. Nothing is sent back.
- **When you click "Upload to pobb.in & open"**, and only then: the build is sent to pobb.in, which makes a public page anyone with the link can see. Unless you switch it off, the build's notes get a line "Shared via envoy from <page>", where <page> is the guide page's address **without** its query or fragment. The request carries the same `X-Client` header and no cookies. pobb.in's own terms and privacy policy apply to what it stores.
- **When you open a viewer by link** (official tree, poeplanner, poedb), your browser opens that site in a new tab, as any link would. The settings page's "Privacy policy" link opens this page on github.com.

## What envoy stores

- **Your settings** (preferred viewers, the credit line switch, planner builds), in your browser's sync storage. If you sign in to Firefox or Chrome sync, your browser syncs them to your other browsers.
- **Builds it fetched**: kept for a day, at most 100. **Links to your uploads**: the newest 100, so envoy can reopen them instead of uploading again.
- Removing the extension removes all of it.

## Contact

Questions or problems: open an issue at https://github.com/fiive-dev/envoy/issues.
