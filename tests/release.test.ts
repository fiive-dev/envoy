import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CODE_HOSTS } from '../src/core/sources';
import { GUIDE_SITES } from '../src/sites';

const root = join(__dirname, '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

describe('release', () => {
  const workflow = read('.github/workflows/release.yml');
  const pkg = JSON.parse(read('package.json'));

  it('[#28 E1] on a version tag, signs the Firefox build as unlisted and releases it with the Chrome zip', () => {
    expect(workflow).toMatch(/tags: \['v\*'\]/);
    expect(workflow).toContain('does not match package.json version');
    expect(workflow).toMatch(/web-ext sign --channel unlisted/);
    expect(workflow).toContain('--upload-source-code ".output/envoy-$VERSION-sources.zip"');
    expect(workflow).toContain('secrets.AMO_JWT_ISSUER');
    expect(workflow).toContain('secrets.AMO_JWT_SECRET');
    expect(workflow).toContain('git merge-base --is-ancestor "$GITHUB_SHA" origin/main');
    // The Chrome zip is released before signing, so a held Firefox review doesn't hold it too.
    expect(workflow.indexOf('gh release create')).toBeLessThan(workflow.indexOf('web-ext sign'));
    expect(workflow).toMatch(/gh release create[^]*envoy-\$VERSION-chrome\.zip/);
    expect(workflow).toMatch(/gh release upload "\$GITHUB_REF_NAME" "\.output\/envoy-\$VERSION-firefox\.xpi"/);
  });

  it('keeps the prototype and research notes out of the sources zip sent to Mozilla', () => {
    expect(read('wxt.config.ts')).toMatch(/excludeSources: \['prototype\/\*\*', 'research\/\*\*'/);
  });

  it('[#28 E3] the privacy policy names every site envoy reads or sends to, and what an upload sends', () => {
    const policy = read('PRIVACY.md');
    const guideHosts = GUIDE_SITES.map((m) => new URL(m.replace('/*', '/')).hostname.replace(/^www\./, ''));
    for (const host of new Set([...CODE_HOSTS, ...guideHosts])) expect(policy, host).toContain(host);
    expect(policy).toContain('X-Client: envoy/<version>');
    expect(policy).toMatch(/\*\*without\*\* its query/);
    expect(read('entrypoints/options/main.ts') + read('src/options-view.ts')).toContain('https://github.com/fiive-dev/envoy/blob/main/PRIVACY.md');
  });

  it('[#28 E4] lints the release build with web-ext, warnings as errors, before signing', () => {
    expect(pkg.scripts.lint).toBe('web-ext lint --source-dir .output/firefox-mv3 --self-hosted --warnings-as-errors');
    expect(workflow.indexOf('npm run lint')).toBeLessThan(workflow.indexOf('web-ext sign'));
  });
});
