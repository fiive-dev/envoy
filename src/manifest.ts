// What goes into each browser's manifest. Kept out of wxt.config.ts so tests
// can check it without running a build.

import { CODE_HOSTS } from './core/sources';

/** Permanent once Mozilla signs the add-on: changing it makes a new add-on. */
export const FIREFOX_ADDON_ID = 'envoy@fiive.dev';

/** Hosts only a dev build may touch (the local test page). */
export const DEV_HOSTS = ['http://localhost/*', 'http://127.0.0.1/*'];

export type Browser = 'firefox' | 'chrome';
export type Mode = 'development' | 'production';

export function manifestFor(browser: Browser, mode: Mode) {
  // Where the background fetches the code behind a paste link.
  const hosts: string[] = CODE_HOSTS.map((h) => `https://${h}/*`);
  if (mode === 'development') hosts.push(...DEV_HOSTS);

  return {
    name: 'envoy',
    description:
      'Finds Path of Building codes on PoE guide pages and opens their loadouts in your preferred viewer.',
    permissions: ['storage', 'activeTab'],
    host_permissions: hosts,
    action: { default_title: 'envoy' },
    // Chrome returns a listener's promise to the sender from 148 on.
    ...(browser === 'chrome' ? { minimum_chrome_version: '148' } : {}),
    ...(browser === 'firefox'
      ? {
          browser_specific_settings: {
            gecko: {
              id: FIREFOX_ADDON_ID,
              strict_min_version: '140.0',
              // Uploads (only on a click) send the build and the guide page's
              // address to the chosen viewer.
              data_collection_permissions: {
                required: ['websiteContent', 'browsingActivity'],
              },
            },
            gecko_android: { strict_min_version: '142.0' },
          },
        }
      : {}),
  };
}
