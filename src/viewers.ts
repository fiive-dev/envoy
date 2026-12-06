// The viewers a loadout or build can open in. Link viewers open one loadout
// from its official tree link; upload viewers take the whole build.

import type { BuildContent, Loadout } from './core/build';

export type ViewerId = 'pobbin' | 'official' | 'poeplanner' | 'poedb';

export interface Viewer {
  id: ViewerId;
  name: string;
  /** Takes the whole build by upload (or its existing link on that site). */
  upload: boolean;
  /** Host of the viewer's own links, for reusing a code source on it. */
  host?: string;
  /** Whether it can show this loadout of this build. */
  supports(build: BuildContent, loadout: Loadout): boolean;
  /** Link viewers: where the loadout opens. */
  linkFor?(loadout: Loadout): string | null;
}

const treeCode = (l: Loadout) => (l.officialLink ? new URL(l.officialLink).pathname.split('/').pop()! : null);
const poe1Passive = (_b: BuildContent, l: Loadout) => l.game === 'PoE1' && l.kind === 'passive' && !!l.officialLink;

export const VIEWERS: Viewer[] = [
  { id: 'pobbin', name: 'pobb.in', upload: true, host: 'pobb.in', supports: (_b, l) => l.kind === 'passive' },
  { id: 'official', name: 'Official tree', upload: false, supports: poe1Passive, linkFor: (l) => l.officialLink },
  {
    id: 'poeplanner', name: 'poeplanner', upload: false, supports: poe1Passive,
    // Opens an official tree code directly (checked 2026-12-06).
    linkFor: (l) => (treeCode(l) ? `https://poeplanner.com/${treeCode(l)}` : null),
  },
  {
    id: 'poedb', name: 'poedb (tree)', upload: false, supports: poe1Passive,
    linkFor: (l) => (treeCode(l) ? `https://poedb.tw/us/passive-skill-tree/${treeCode(l)}` : null),
  },
];

export const viewerById = (id: string) => VIEWERS.find((v) => v.id === id);

/** The viewers that can open this loadout, in display order. */
export const viewersFor = (build: BuildContent, loadout: Loadout) => VIEWERS.filter((v) => v.supports(build, loadout));

/** A link on the viewer's own site that already holds this build, if any. */
export function existingLink(viewer: Viewer, codeSource: string | undefined): string | null {
  if (!viewer.host || !codeSource) return null;
  try {
    const u = new URL(codeSource);
    return u.protocol === 'https:' && (u.hostname === viewer.host || u.hostname === `www.${viewer.host}`) ? codeSource : null;
  } catch {
    return null;
  }
}
