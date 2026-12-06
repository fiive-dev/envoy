// Fetches the PoB code behind a found build's link, in the background, and
// caches it so reopening the popup doesn't fetch again. Results land in
// storage, so a popup closed mid-fetch finds them when it opens again.

import { CODE_HOSTS, codeFromPobbinPage, sourceFor, type CodeSource } from './core/sources';
import { encodeCode } from './core/code';
import { parsePlanner, PlannerError, patchNewer, plannerBuild, plannerPatch, plannerTrees, type Planner, type PlannerGame } from './core/maxroll';
import type { GameData } from './core/gear';

/** `fellBack` marks a planner build that dropped to trees only; it is cached briefly, like a failure,
 * so an update with new game data or a network blip doesn't stick for a day. */
/** On success, `codeSource` is the link the code came from, so a viewer on
 * that same site can reuse it instead of uploading again. */
export type Fetched =
  | { ok: true; code: string; codeSource: string; notes?: string[]; unmatched?: number; fellBack?: true }
  | { ok: false; reason: string };

/** How planner builds are made (the reader's setting; "off" never reaches here). */
export type PlannerMode = 'on' | 'trees';

interface Cached { result: Fetched; at: number }

export interface FetcherDeps {
  fetch: (url: string, init?: RequestInit) => Promise<Response>;
  storage: {
    get(key: string | null): Promise<Record<string, unknown>>;
    set(items: Record<string, unknown>): Promise<void>;
    remove(keys: string[]): Promise<void>;
  };
  now: () => number;
  /** Sent as X-Client so sites can tell envoy's requests apart. */
  client: string;
  /** The bundled PoE2 game data; loaded only when a planner's gear is translated. */
  gameData?: () => Promise<GameData>;
}

/** How long a fetched code is reused. Pastes don't change; failures retry sooner. */
export const CODE_TTL = 24 * 60 * 60 * 1000;
export const FAILURE_TTL = 60 * 1000;
const MAX_CODE = 2_000_000;
/** Most codes kept at once; the oldest go first. */
export const MAX_CACHED = 100;
const REFUSED = 'envoy does not read this site';

const keyFor = (link: string, mode: PlannerMode) => (sourceFor(link)?.kind === 'maxroll-planner' ? `code:${mode}:${link}` : `code:${link}`);
const inFlight = new Map<string, Promise<Fetched>>();

async function fetchFresh(link: string, deps: FetcherDeps, mode: PlannerMode): Promise<Fetched> {
  const source = sourceFor(link);
  if (!source) return { ok: false, reason: REFUSED };
  let res: Response;
  try {
    res = await deps.fetch(source.url, { headers: { 'X-Client': deps.client }, credentials: 'omit', redirect: 'error' });
  } catch {
    return { ok: false, reason: `couldn't reach ${new URL(source.url).hostname}` };
  }
  // No route should redirect (fetch refuses to follow); check anyway.
  if (res.url && (!res.url.startsWith('https://') || !CODE_HOSTS.includes(new URL(res.url).hostname))) {
    return { ok: false, reason: `${new URL(source.url).hostname} sent envoy to another site` };
  }
  if (!res.ok) return { ok: false, reason: `${new URL(source.url).hostname} answered ${res.status}` };
  const body = await readCapped(res, MAX_CODE * 4);
  if (body === null) return { ok: false, reason: 'the reply was too large' };
  if (source.kind === 'maxroll-planner') return fromPlanner(link, source, body, mode, deps);
  const code = source.kind === 'pobbin-page' ? codeFromPobbinPage(body) : body.trim();
  if (!code || code.length > MAX_CODE || !/^[\w-]+=*$/.test(code)) {
    return { ok: false, reason: 'no PoB code there' };
  }
  return { ok: true, code, codeSource: link };
}

/** A maxroll planner's JSON as a PoB build: trees, gear and skills for PoE2 when
 * the reader wants them and the data can (#30), else trees only (#29). */
async function fromPlanner(link: string, source: CodeSource, body: string, mode: PlannerMode, deps: FetcherDeps): Promise<Fetched> {
  const [, game, id] = new URL(source.url).pathname.match(/\/(poe2?)\/(\w+)$/) ?? [];
  let planner: Planner;
  try {
    planner = parsePlanner(game as PlannerGame, id!, JSON.parse(body));
  } catch (e) {
    return { ok: false, reason: e instanceof PlannerError ? `maxroll planner: ${e.message}` : 'maxroll sent something that is not a planner' };
  }
  try {
    const full = mode === 'on' && planner.game === 'poe2' && deps.gameData ? await fullBuild(planner, deps.gameData) : null;
    const built = full && 'xml' in full ? full : plannerTrees(planner);
    const fallback = full && 'why' in full ? [full.why] : [];
    const code = await encodeCode(built.xml);
    if (code.length > MAX_CODE) return { ok: false, reason: 'the reply was too large' };
    const unmatched = 'unmatched' in built ? (built.unmatched as string[]).length : undefined;
    return { ok: true, code, codeSource: link, notes: [...fallback, ...built.notes], unmatched, ...(fallback.length ? { fellBack: true as const } : {}) };
  } catch (e) {
    return { ok: false, reason: e instanceof PlannerError ? `maxroll planner: ${e.message}` : 'maxroll planner could not be read' };
  }
}

/** Gear and skills, or why it fell back to trees only (the reader keeps basic use, fiive 2026-12-06). */
async function fullBuild(planner: Planner, gameData: () => Promise<GameData>) {
  let data: GameData;
  try {
    data = await gameData();
  } catch {
    return { why: 'Gear and skills: envoy could not load its game data, so this opens with trees only.' };
  }
  const patch = plannerPatch(planner);
  if (patch && patchNewer(patch, data.patch)) {
    return { why: `Gear and skills: this planner is for patch ${patch}, newer than envoy's game data (${data.patch}), so this opens with trees only.` };
  }
  try {
    return plannerBuild(planner, data);
  } catch (e) {
    return { why: `Gear and skills could not be built (${e instanceof Error ? e.message : 'unknown error'}), so this opens with trees only.` };
  }
}

/** The reply's text, or null once it passes `limit` bytes (stops reading there). */
async function readCapped(res: Response, limit: number): Promise<string | null> {
  if (Number(res.headers.get('content-length') ?? 0) > limit) return null;
  if (!res.body) return '';
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) { all.set(c, at); at += c.length; }
  return new TextDecoder().decode(all);
}

/** The code behind a link: from the cache when fresh, else fetched once. */
export function codeBehind(link: string, deps: FetcherDeps, mode: PlannerMode = 'on'): Promise<Fetched> {
  const key = keyFor(link, mode);
  const running = inFlight.get(key);
  if (running) return running;
  const job = (async () => {
    const got = (await deps.storage.get(key))[key] as Cached | undefined;
    if (got && deps.now() - got.at < (got.result.ok && !got.result.fellBack ? CODE_TTL : FAILURE_TTL)) return got.result;
    const result = await fetchFresh(link, deps, mode);
    if (!result.ok && result.reason === REFUSED) return result;
    await deps.storage.set({ [key]: { result, at: deps.now() } satisfies Cached });
    await pruneCodes(deps.storage, deps.now());
    return result;
  })().finally(() => inFlight.delete(key));
  inFlight.set(key, job);
  return job;
}

/** Drops cached codes past their time, and the oldest past MAX_CACHED;
 * keeps the newest MAX_CACHED upload links (they don't expire). */
export async function pruneCodes(storage: Pick<FetcherDeps['storage'], 'get' | 'remove'>, now: number) {
  const all = Object.entries(await storage.get(null));
  const newest = (prefix: string) =>
    all
      .filter(([k]) => k.startsWith(prefix))
      .map(([k, v]) => [k, (v as { at?: number })?.at ?? 0] as const)
      .sort((a, b) => b[1] - a[1]);
  const old = [
    ...newest('code:').filter(([, at], i) => i >= MAX_CACHED || now - at >= CODE_TTL),
    ...newest('upload:').filter((_, i) => i >= MAX_CACHED),
  ].map(([k]) => k);
  if (old.length) await storage.remove(old);
}
