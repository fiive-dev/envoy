// Fetches the PoB code behind a found build's link, in the background, and
// caches it so reopening the popup doesn't fetch again. Results land in
// storage, so a popup closed mid-fetch finds them when it opens again.

import { CODE_HOSTS, codeFromPobbinPage, sourceFor } from './core/sources';

export type Fetched = { ok: true; code: string } | { ok: false; reason: string };

interface Cached { result: Fetched; at: number }

export interface FetcherDeps {
  fetch: (url: string, init?: RequestInit) => Promise<Response>;
  storage: { get(key: string): Promise<Record<string, unknown>>; set(items: Record<string, unknown>): Promise<void> };
  now: () => number;
  /** Sent as X-Client so sites can tell envoy's requests apart. */
  client: string;
}

/** How long a fetched code is reused. Pastes don't change; failures retry sooner. */
export const CODE_TTL = 24 * 60 * 60 * 1000;
export const FAILURE_TTL = 60 * 1000;
const MAX_CODE = 2_000_000;

const keyFor = (link: string) => `code:${link}`;
const inFlight = new Map<string, Promise<Fetched>>();

async function fetchFresh(link: string, deps: FetcherDeps): Promise<Fetched> {
  const source = sourceFor(link);
  if (!source) return { ok: false, reason: 'envoy does not read this site' };
  let res: Response;
  try {
    res = await deps.fetch(source.url, { headers: { 'X-Client': deps.client }, credentials: 'omit' });
  } catch {
    return { ok: false, reason: `couldn't reach ${new URL(source.url).hostname}` };
  }
  // A redirect may only land on another paste site.
  if (res.url && !CODE_HOSTS.includes(new URL(res.url).hostname)) {
    return { ok: false, reason: `${new URL(source.url).hostname} sent envoy to another site` };
  }
  if (!res.ok) return { ok: false, reason: `${new URL(source.url).hostname} answered ${res.status}` };
  const body = await res.text();
  if (body.length > MAX_CODE * 4) return { ok: false, reason: 'the reply was too large' };
  const code = source.kind === 'pobbin-page' ? codeFromPobbinPage(body) : body.trim();
  if (!code || code.length > MAX_CODE || !/^[\w-]+=*$/.test(code)) {
    return { ok: false, reason: 'no PoB code there' };
  }
  return { ok: true, code };
}

/** The code behind a link: from the cache when fresh, else fetched once. */
export function codeBehind(link: string, deps: FetcherDeps): Promise<Fetched> {
  const running = inFlight.get(link);
  if (running) return running;
  const job = (async () => {
    const got = (await deps.storage.get(keyFor(link)))[keyFor(link)] as Cached | undefined;
    if (got && deps.now() - got.at < (got.result.ok ? CODE_TTL : FAILURE_TTL)) return got.result;
    const result = await fetchFresh(link, deps);
    await deps.storage.set({ [keyFor(link)]: { result, at: deps.now() } satisfies Cached });
    return result;
  })().finally(() => inFlight.delete(link));
  inFlight.set(link, job);
  return job;
}

/** Drops cached codes past their time, so storage doesn't grow forever. */
export async function pruneCodes(storage: { get(key: null): Promise<Record<string, unknown>>; remove(keys: string[]): Promise<void> }, now: number) {
  const all = await storage.get(null);
  const old = Object.entries(all)
    .filter(([k, v]) => k.startsWith('code:') && now - ((v as Cached)?.at ?? 0) >= CODE_TTL)
    .map(([k]) => k);
  if (old.length) await storage.remove(old);
}
