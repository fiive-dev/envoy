// The guide sites envoy reads (content script matches). They show in the
// install prompt in both browsers. Keep paths as narrow as each site allows.
export const GUIDE_SITES = [
  'https://pobb.in/*',
  'https://pob.codes/*',
  'https://poe.ninja/*',
  'https://poedb.tw/*',
  'https://poe2db.tw/*',
  'https://maxroll.gg/poe/*',
  'https://maxroll.gg/poe2/*',
  'https://mobalytics.gg/poe/*',
  'https://mobalytics.gg/poe-2/*',
  'https://mobalytics.gg/poe2/*',
  'https://www.poe-vault.com/*',
  'https://poe-vault.com/*',
];

/** The same sites as people call them, for the popup's "works on" line. */
export const GUIDE_SITE_NAMES = ['pobb.in', 'pob.codes', 'poe.ninja', 'poedb', 'maxroll', 'mobalytics', 'poe-vault'];
