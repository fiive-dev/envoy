# Releasing envoy

A release is a GitHub release with two files: a signed Firefox add-on (`.xpi`, unlisted on addons.mozilla.org, so only people with the file can install it) and a Chrome zip.

## One-time setup (fiive)

1. Sign in at https://addons.mozilla.org/developers/ and accept the developer agreement.
2. Open https://addons.mozilla.org/developers/addon/api/key/ and generate credentials. You get a **JWT issuer** and a **JWT secret**.
3. In the envoy repo, Settings → Secrets and variables → Actions, add:
   - `AMO_JWT_ISSUER`: the JWT issuer
   - `AMO_JWT_SECRET`: the JWT secret

The add-on ID `envoy@fiive.dev` (`src/manifest.ts`) is tied to your AMO account by the first signed upload, and can never change after that.

## Each release

1. Bump `version` in `package.json` (and `npm install` to update the lock file), merge to `main`.
2. Tag that commit and push the tag: `git tag v0.1.0 && git push origin v0.1.0`.
3. `.github/workflows/release.yml` checks the tag matches the version, runs the type check, tests and builds, lints the Firefox build with `web-ext lint`, signs it as unlisted (uploading the sources zip for Mozilla's reviewers, since the build is minified), and creates the GitHub release.

Signing usually takes minutes. The workflow waits up to 30 minutes. If Mozilla picks the version for manual review it can take longer and the job fails; the signed file then appears on the add-on's page at addons.mozilla.org once approved, and can be attached to the release by hand.

## Installing

- **Firefox:** download `envoy-<version>-firefox.xpi` from the release, then in Firefox open Add-ons and themes, the cog menu, "Install Add-on From File…". A newer version installs the same way, over the old one: the ID stays the same, so settings and saved upload links are kept.
- **Chrome / Edge:** unzip `envoy-<version>-chrome.zip`, open `chrome://extensions`, turn on Developer mode, "Load unpacked", pick the folder. For an update, unzip the new version over the same folder and click the reload icon on envoy's card.

## Chrome Web Store privacy practices

Answers for the store's Privacy practices tab, if envoy is ever listed there (not needed for Load unpacked).

- **Single purpose:** Finds Path of Building builds on Path of Exile guide pages and opens them in the build viewer the user picks.
- **storage:** Keeps the user's settings (preferred viewers), builds fetched in the last day and links to the user's own pobb.in uploads.
- **activeTab:** Reads the current tab's address and title when the user opens the popup, to show the builds found on that page.
- **Host permissions:** Fetches the build behind a link on the guide sites that host them (pobb.in, api.pob.codes, maxroll.gg, planners.maxroll.gg, poe.ninja, poedb.tw, poe2db.tw), and uploads a build to pobb.in when the user clicks Upload. Content scripts run only on Path of Exile guide sites, to find builds on the page.
- **Remote code:** No. All code ships in the package; fetched builds are data.
- **Data usage:** Website content (the build the user chose to upload) and Web history (the guide page's address, without its query, in the build's credit line, which the user can switch off). Both are sent to pobb.in only when the user clicks Upload, to make the shareable link the user asked for. Not sold, not used for anything else, not used for creditworthiness.
- **Privacy policy URL:** https://github.com/fiive-dev/envoy/blob/main/PRIVACY.md
