import { defineConfig } from 'wxt';
import { DEV_HOSTS, manifestFor } from './src/manifest';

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
  // The sources zip goes to Mozilla's reviewers with each signed release (the build is minified).
  zip: { excludeSources: ['prototype/**', 'research/**', '.claude/**', '.github/**'] },
  hooks: {
    // Dev builds also read the local test page.
    'build:manifestGenerated': (wxt, manifest) => {
      if (wxt.config.mode === 'production') return;
      for (const script of manifest.content_scripts ?? []) script.matches?.push(...DEV_HOSTS);
    },
  },
});
