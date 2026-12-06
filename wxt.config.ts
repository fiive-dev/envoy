import { defineConfig } from 'wxt';
import { manifestFor } from './src/manifest';

export default defineConfig({
  // WXT builds MV2 for Firefox by default; envoy is MV3 in both browsers.
  manifestVersion: 3,
  // Tests build into a temp folder so they never touch .output.
  outDir: process.env.ENVOY_OUT_DIR || '.output',
  manifest: ({ browser, mode }) =>
    manifestFor(
      browser === 'firefox' ? 'firefox' : 'chrome',
      mode === 'production' ? 'production' : 'development',
    ),
});
