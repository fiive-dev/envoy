# envoy

A browser extension (Firefox first, Chrome too) that finds Path of Building codes on Path of Exile guide pages and opens their loadouts in the reader's preferred viewer.

- **Plan:** the wayfinder map is issue #1; the build plan is #20, with one sub-issue per ticket. Words follow `GLOSSARY.md` (found build, loadout, stage, viewer, code source, tree kind).
- **Reference only:** `prototype/` and `research/`. Don't port prototype code; read it for what worked.

## Stack

WXT + TypeScript, Manifest V3 in both browsers (`manifestVersion: 3` in `wxt.config.ts`; WXT would build MV2 for Firefox otherwise). Vitest for tests. `web-ext lint` checks the Firefox build.

- `src/core/`: the framework-free core (PoB codes, loadouts). No DOM, no `browser.*`, and it imports only its own files (a test enforces this), so it runs in the service worker too. Tests sit beside it and read `fixtures/`.
- `src/manifest.ts` holds what goes in each browser's manifest. `FIREFOX_ADDON_ID` is permanent once Mozilla signs the add-on.
- The background script must stay stateless: Firefox runs it as an event page and Chrome as a service worker (no DOM, no `DOMParser`, no `localStorage`). Keep state in `browser.storage`.
- Release builds never name `localhost` or `127.0.0.1` (a test enforces this).
- Popup and options pages build DOM nodes; never put page or build data in `innerHTML`.
- Uploads only on the user's click, with the `X-Client: envoy/<version>` header and the credit line (page origin and path, no query).

## Commands

Node 22.

- `npm install`, then `npm run dev` (Firefox) or `npm run dev:chrome`: run with live reload.
- `npm test`: Vitest. `npm run check`: type check. `npm run build` then `npm run lint`: both builds, then `web-ext lint` on Firefox's.
- `npm run zip`: zips for both browsers, plus the sources zip Mozilla's reviewers get. A `v<version>` tag releases (signed unlisted `.xpi` + Chrome zip): see `docs/release.md`.
- `node scripts/build-poe2-data.mjs <PoB2 checkout> <RePoE dir>`: rebuild `public/data/poe2.json` after a PoE2 patch (see README). Same inputs give the same bytes.
- `npm run icons`: render `public/icon/envoy.svg` to PNGs (needs Playwright; `NODE_PATH=$(npm root -g)` in the cloud container).

## Conventions

- Every ticket has numbered examples (`E1`, `E2`, …). Each becomes a test named `[#<ticket> E<n>]`, and review checks none is missing.
- One PR per ticket, opened as a draft and marked ready when done.
