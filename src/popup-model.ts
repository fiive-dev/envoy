// What the popup shows, worked out without the DOM so it can be tested.

import type { BuildContent, Loadout } from './core/build';
import { existingLink, viewerById, viewersFor, type Viewer } from './viewers';

/** One found build as the popup knows it so far. */
export type PopupBuild =
  | { state: 'loading'; link: string }
  | { state: 'failed'; link?: string; reason: string }
  | { state: 'ready'; build: BuildContent; code: string; codeSource?: string; from: string; uploads?: Record<string, string>; notes?: string[]; unmatched?: number };

export interface Choice {
  build: number;
  loadout: number;
  viewer: string;
}

export interface Action {
  label: string;
  /** Opens this link when clicked; null means the button is disabled. */
  href: string | null;
  /** Needs an upload first (handled by the background). */
  upload: boolean;
  /** The credit choice applies (an upload viewer, not a link the build came from). */
  credit?: boolean;
  note?: string;
}

/** Builds that can be shown: read, with at least one loadout. */
export const ready = (builds: PopupBuild[]) =>
  builds.flatMap((b, i) => (b.state === 'ready' && b.build.loadouts.length ? [{ b, i }] : []));

/** The reader's preferred viewer for a loadout's game and tree kind. */
export type Preferred = (loadout: Loadout) => string | undefined;

/** Picks a valid choice: keeps what it can, else the active loadout and the preferred viewer. */
export function settle(builds: PopupBuild[], choice: Partial<Choice>, preferred?: Preferred): Choice | null {
  const usable = ready(builds);
  if (!usable.length) return null;
  const build = usable.some((u) => u.i === choice.build) ? choice.build! : usable[0]!.i;
  const b = builds[build] as Extract<PopupBuild, { state: 'ready' }>;
  const loadouts = b.build.loadouts;
  const loadout =
    choice.loadout !== undefined && choice.loadout < loadouts.length
      ? choice.loadout
      : Math.max(0, loadouts.findIndex((l) => l.active));
  const offered = viewersFor(b.build, loadouts[loadout]!).map((v) => v.id);
  const viewer = [choice.viewer, preferred?.(loadouts[loadout]!)].find((v) => v && offered.includes(v as never)) ?? offered[0] ?? '';
  return { build, loadout, viewer };
}

export function actionFor(builds: PopupBuild[], choice: Choice): Action {
  const b = builds[choice.build];
  const viewer: Viewer | undefined = viewerById(choice.viewer);
  if (!b || b.state !== 'ready' || !viewer) return { label: 'Nothing to open', href: null, upload: false };
  const loadout = b.build.loadouts[choice.loadout]!;
  if (!viewer.supports(b.build, loadout)) return { label: `${viewer.name} can't open this`, href: null, upload: false };
  if (viewer.upload) {
    const source = existingLink(viewer, b.codeSource);
    if (source) return { label: `Open in ${viewer.name}`, href: source, upload: false };
    const uploaded = b.uploads?.[viewer.id];
    return uploaded
      ? { label: `Open in ${viewer.name}`, href: uploaded, upload: false, credit: true }
      : { label: `Upload to ${viewer.name} & open`, href: null, upload: true, credit: true, note: 'Uploading makes a public page anyone with the link can see.' };
  }
  return { label: `Open ${loadout.title} in ${viewer.name}`, href: viewer.linkFor?.(loadout) ?? null, upload: false };
}
