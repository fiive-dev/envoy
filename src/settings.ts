// The reader's settings, kept in storage.sync so they follow them across
// browsers signed into the same account. Read and written only through here.

import type { Game, TreeKind } from './core/build';
import { VIEWERS, type ViewerId } from './viewers';

export type PlannerMode = 'on' | 'trees' | 'off';
export type ViewerKey = `${Game}.${TreeKind}`;

export interface Settings {
  /** Preferred viewer per game and tree kind. */
  viewers: Record<ViewerKey, ViewerId>;
  /** Uploads credit the guide page (address only) in the build's notes. */
  credit: boolean;
  /** Build gear and skills from planners (fiive, 2026-12-06): basic use never needs it. */
  planners: PlannerMode;
}

export const VIEWER_KEYS: ViewerKey[] = ['PoE1.passive', 'PoE2.passive', 'PoE1.atlas', 'PoE2.atlas'];

/** fiive's defaults: pobb.in for build trees, poeplanner for atlas trees. */
export const DEFAULTS: Settings = {
  viewers: { 'PoE1.passive': 'pobbin', 'PoE2.passive': 'pobbin', 'PoE1.atlas': 'poeplanner', 'PoE2.atlas': 'poeplanner' },
  credit: true,
  planners: 'on',
};

const KEY = 'settings';

export const viewersForKind = (key: ViewerKey) => {
  const [game, kind] = key.split('.') as [Game, TreeKind];
  return VIEWERS.filter((v) => v.kinds.some((k) => k.game === game && k.kind === kind));
};

/** Any stored value, made valid: unknown or out-of-date parts fall back to the defaults. */
export function clean(stored: unknown): Settings {
  const s = (typeof stored === 'object' && stored !== null ? stored : {}) as Partial<Record<keyof Settings, unknown>>;
  const viewers = { ...DEFAULTS.viewers };
  const storedViewers = (typeof s.viewers === 'object' && s.viewers !== null ? s.viewers : {}) as Record<string, unknown>;
  for (const key of VIEWER_KEYS) {
    const v = storedViewers[key];
    if (viewersForKind(key).some((x) => x.id === v)) viewers[key] = v as ViewerId;
  }
  return {
    viewers,
    credit: typeof s.credit === 'boolean' ? s.credit : DEFAULTS.credit,
    planners: s.planners === 'on' || s.planners === 'trees' || s.planners === 'off' ? s.planners : DEFAULTS.planners,
  };
}

export interface SettingsStorage {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}

export async function loadSettings(sync: SettingsStorage): Promise<Settings> {
  return clean((await sync.get(KEY))[KEY]);
}

export async function saveSettings(sync: SettingsStorage, change: (s: Settings) => Settings): Promise<Settings> {
  const next = clean(change(await loadSettings(sync)));
  await sync.set({ [KEY]: next });
  return next;
}
