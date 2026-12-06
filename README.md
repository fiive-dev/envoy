# envoy

Finds Path of Building codes on Path of Exile guide pages and opens their loadouts in your preferred viewer (the official tree, pobb.in, poeplanner, …). Firefox and Chrome.

Work in progress: see the build plan in issue #20.

## Install

Download the newest [release](https://github.com/fiive-dev/envoy/releases): the `.xpi` for Firefox (Add-ons and themes → cog menu → Install Add-on From File…), the Chrome zip for `chrome://extensions` → Developer mode → Load unpacked. Making a release: [docs/release.md](docs/release.md).

## Try it from source

```sh
npm install
npm run build
```

- **Firefox:** `about:debugging#/runtime/this-firefox` → Load Temporary Add-on… → pick `.output/firefox-mv3/manifest.json`. It stays until Firefox restarts.
- **Chrome / Edge:** `chrome://extensions` → Developer mode → Load unpacked → pick `.output/chrome-mv3`.

## Game data

`public/data/poe2.json` lets envoy turn maxroll PoE2 planners into full builds (gear and skills). It is built from Path of Building PoE2 (MIT) and RePoE's PoE2 data by `scripts/build-poe2-data.mjs`. Rebuild it after a game patch:

```sh
git clone --depth 1 https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2 /tmp/pob2
mkdir -p /tmp/repoe && for f in base_items uniques; do curl -sSo /tmp/repoe/$f.json https://raw.githubusercontent.com/repoe-fork/poe2/master/data/$f.json; done
node scripts/build-poe2-data.mjs /tmp/pob2 /tmp/repoe
```

If the data is old, planners from a newer patch still open, with trees only. Item and game data © Grinding Gear Games.
