// Renders public/icon/envoy.svg to the PNG sizes both stores need.
// Run with `npm run icons` after changing the SVG; the PNGs are committed.
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

// Uses whichever Playwright is installed (globally is fine: NODE_PATH=$(npm root -g)).
const { chromium } = createRequire(import.meta.url)('playwright');

const svg = await readFile(new URL('../public/icon/envoy.svg', import.meta.url), 'utf8');
const browser = await chromium.launch();
for (const size of [16, 32, 48, 96, 128]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(
    `<style>html,body{margin:0;background:transparent}svg{width:${size}px;height:${size}px;display:block}</style>${svg}`,
  );
  await page.screenshot({
    path: new URL(`../public/icon/${size}.png`, import.meta.url).pathname,
    omitBackground: true,
  });
  await page.close();
}
await browser.close();
