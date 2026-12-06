import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEV_HOSTS, FIREFOX_ADDON_ID, manifestFor } from '../src/manifest';
import { GUIDE_SITES } from '../src/sites';
import { CODE_HOSTS } from '../src/core/sources';

// Builds the real extension once per browser and mode, into a temp folder.
function built(browser: 'firefox' | 'chrome', mode: 'production' | 'development') {
  const outDir = mkdtempSync(join(tmpdir(), 'envoy-build-'));
  execFileSync('npx', ['wxt', 'build', '-b', browser, '--mode', mode], {
    env: { ...process.env, ENVOY_OUT_DIR: outDir },
    stdio: 'pipe',
  });
  const dir = join(outDir, `${browser}-mv3${mode === 'development' ? '-dev' : ''}`);
  return JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
}

describe('manifests', () => {
  const firefox = built('firefox', 'production');
  const chrome = built('chrome', 'production');

  it('[#21 E1] builds Manifest V3 for Firefox and Chrome', () => {
    expect(firefox.manifest_version).toBe(3);
    expect(chrome.manifest_version).toBe(3);
    expect(firefox.background).toEqual({ scripts: ['background.js'] });
    expect(chrome.background).toEqual({ service_worker: 'background.js' });
  });

  it('[#21 E2] gives Firefox its add-on ID, data declaration and minimum versions, and Chrome none', () => {
    expect(firefox.browser_specific_settings).toEqual({
      gecko: {
        id: FIREFOX_ADDON_ID,
        strict_min_version: '140.0',
        data_collection_permissions: { required: ['websiteContent', 'browsingActivity'] },
      },
      gecko_android: { strict_min_version: '142.0' },
    });
    expect(chrome.browser_specific_settings).toBeUndefined();
    expect(chrome.minimum_chrome_version).toBe('148');
    expect(firefox.minimum_chrome_version).toBeUndefined();
  });

  it('[#21 E3] keeps localhost out of release builds, and lets dev builds use it', () => {
    for (const manifest of [firefox, chrome]) {
      expect(JSON.stringify(manifest)).not.toMatch(/localhost|127\.0\.0\.1/);
    }
    expect(manifestFor('firefox', 'development').host_permissions).toEqual([...CODE_HOSTS.map((h) => `https://${h}/*`), ...DEV_HOSTS]);
  });

  it('asks only for storage and activeTab', () => {
    expect(firefox.permissions).toEqual(['storage', 'activeTab']);
    expect(chrome.permissions).toEqual(['storage', 'activeTab']);
  });

  it('[#23 E6] runs the content script only on the guide sites', () => {
    for (const manifest of [firefox, chrome]) {
      expect(manifest.content_scripts).toHaveLength(1);
      expect([...manifest.content_scripts[0].matches].sort()).toEqual([...GUIDE_SITES].sort());
    }
    expect(JSON.stringify(firefox)).not.toMatch(/<all_urls>|\*:\/\/\*\//);
  });

  it('[#24 E4] may fetch only from the paste sites', () => {
    for (const manifest of [firefox, chrome]) {
      expect(manifest.host_permissions).toEqual(CODE_HOSTS.map((h) => `https://${h}/*`));
    }
  });

  it('[#28 E2] carries package.json\'s version and the permanent add-on ID, so a new version installs over the old one', () => {
    const { version } = JSON.parse(readFileSync(join(__dirname, '../package.json'), 'utf8'));
    expect(firefox.version).toBe(version);
    expect(chrome.version).toBe(version);
    expect(firefox.browser_specific_settings.gecko.id).toBe('envoy@fiive.dev');
  });
});
