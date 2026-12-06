# envoy

Finds Path of Building codes on Path of Exile guide pages and opens their loadouts in your preferred viewer (the official tree, pobb.in, poeplanner, …). Firefox and Chrome.

Work in progress: see the build plan in issue #20.

## Try it

```sh
npm install
npm run build
```

- **Firefox:** `about:debugging#/runtime/this-firefox` → Load Temporary Add-on… → pick `.output/firefox-mv3/manifest.json`. It stays until Firefox restarts.
- **Chrome / Edge:** `chrome://extensions` → Developer mode → Load unpacked → pick `.output/chrome-mv3`.
