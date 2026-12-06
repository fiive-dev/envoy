import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { CODE_TTL, codeBehind, pruneCodes, type FetcherDeps } from './code-fetcher';
import { codeFromPobbinPage, sourceFor } from './core/sources';
import { readCode } from './core/build';

const CODE = readFileSync(join(__dirname, '../fixtures/pob/poe1-three-loadouts.code'), 'utf8').trim();

function deps(replies: Record<string, () => Response | Promise<Response>>) {
  const store = new Map<string, unknown>();
  let now = 1_000_000;
  const calls: { url: string; init?: RequestInit }[] = [];
  const d: FetcherDeps & { advance(ms: number): void } = {
    fetch: async (url, init) => {
      calls.push({ url, init });
      const reply = replies[url];
      if (!reply) throw new TypeError('network error');
      return reply();
    },
    storage: {
      get: async (key) => (key === null ? Object.fromEntries(store) : store.has(key) ? { [key]: store.get(key) } : {}),
      set: async (items) => { for (const [k, v] of Object.entries(items)) store.set(k, v); },
      remove: async (keys) => { for (const k of keys) store.delete(k); },
    },
    now: () => now,
    client: 'envoy/0.1.0',
    advance: (ms) => { now += ms; },
  };
  return { d, calls, store };
}

const page = (code: string) =>
  `<html><body><div><textarea readonly data-marker-content="">${code}</textarea></div></body></html>`;

describe('codeBehind', () => {
  it('[#24 E1] reads a pobb.in paste page\'s code and keeps the link as its code source', async () => {
    const { d, calls } = deps({ 'https://pobb.in/AbCdEf123': () => new Response(page(CODE)) });
    expect(await codeBehind('https://pobb.in/AbCdEf123', d)).toEqual({ ok: true, code: CODE, codeSource: 'https://pobb.in/AbCdEf123' });
    expect(calls[0]!.init).toMatchObject({ headers: { 'X-Client': 'envoy/0.1.0' }, credentials: 'omit', redirect: 'error' });
  });

  it('[#24 E2] fetches each link once while its cached code is fresh', async () => {
    const { d, calls } = deps({ 'https://api.pob.codes/xyz/raw': () => new Response(CODE + '\n') });
    await codeBehind('https://pob.codes/b/xyz', d);
    await codeBehind('https://pob.codes/b/xyz', d);
    await Promise.all([codeBehind('https://pob.codes/b/xyz', d), codeBehind('https://pob.codes/b/xyz', d)]);
    expect(calls).toHaveLength(1);
    d.advance(CODE_TTL);
    await codeBehind('https://pob.codes/b/xyz', d);
    expect(calls).toHaveLength(2);
  });

  it('[#24 E3] gives a reason when a link fails, per link', async () => {
    const { d } = deps({
      'https://maxroll.gg/poe/api/pob/gone': () => new Response('', { status: 404 }),
      'https://poe.ninja/poe1/pob/raw/html': () => new Response('<html>not a code</html>'),
      'https://pobb.in/NoCodeHere': () => new Response('<html></html>'),
      'https://maxroll.gg/poe/api/pob/fine': () => new Response(CODE),
    });
    const results = await Promise.all([
      codeBehind('https://maxroll.gg/poe/pob/gone', d),
      codeBehind('https://poe.ninja/poe1/pob/html', d),
      codeBehind('https://pobb.in/NoCodeHere', d),
      codeBehind('https://poedb.tw/pob/offline', d),
      codeBehind('https://maxroll.gg/poe/pob/fine', d),
    ]);
    expect(results).toEqual([
      { ok: false, reason: 'maxroll.gg answered 404' },
      { ok: false, reason: 'no PoB code there' },
      { ok: false, reason: 'no PoB code there' },
      { ok: false, reason: "couldn't reach poedb.tw" },
      { ok: true, code: CODE, codeSource: 'https://maxroll.gg/poe/pob/fine' },
    ]);
  });

  it('[#24 E4] fetches nothing for a link off the list', async () => {
    const { d, calls } = deps({});
    for (const link of ['https://pastebin.com/abc', 'https://evil.example/pob/abc', 'http://pobb.in/AbCdEf123', 'https://pobb.in.evil.example/x']) {
      expect(await codeBehind(link, d)).toEqual({ ok: false, reason: 'envoy does not read this site' });
    }
    expect(calls).toEqual([]);
  });

  it('refuses a reply that came from another site, or over http', async () => {
    const moved = (url: string) => () => { const r = new Response(CODE); Object.defineProperty(r, 'url', { value: url }); return r; };
    const { d } = deps({
      'https://api.pob.codes/a/raw': moved('https://evil.example/a'),
      'https://api.pob.codes/b/raw': moved('http://api.pob.codes/b/raw'),
    });
    expect(await codeBehind('https://pob.codes/b/a', d)).toEqual({ ok: false, reason: 'api.pob.codes sent envoy to another site' });
    expect(await codeBehind('https://pob.codes/b/b', d)).toEqual({ ok: false, reason: 'api.pob.codes sent envoy to another site' });
  });

  it('stops reading a reply that is too large', async () => {
    const { d } = deps({ 'https://api.pob.codes/big/raw': () => new Response('e'.repeat(8_000_001)) });
    expect(await codeBehind('https://pob.codes/b/big', d)).toEqual({ ok: false, reason: 'the reply was too large' });
  });

  it('keeps at most 100 cached codes, newest first', async () => {
    const replies: Record<string, () => Response> = {};
    for (let i = 0; i < 105; i++) replies[`https://api.pob.codes/c${i}/raw`] = () => new Response(CODE);
    const { d, store } = deps(replies);
    for (let i = 0; i < 105; i++) { d.advance(1); await codeBehind(`https://pob.codes/b/c${i}`, d); }
    expect(store.size).toBe(100);
    expect(store.has('code:https://pob.codes/b/c0')).toBe(false);
    expect(store.has('code:https://pob.codes/b/c104')).toBe(true);
  });

  it('[#24 E5] keeps a finished fetch for a popup that closed and opened again', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const { d, calls, store } = deps({ 'https://pobb.in/Slow12345': async () => { await gate; return new Response(page(CODE)); } });
    const first = codeBehind('https://pobb.in/Slow12345', d); // the popup that closed never reads this
    release();
    await first;
    expect(store.size).toBe(1);
    expect(await codeBehind('https://pobb.in/Slow12345', d)).toMatchObject({ ok: true, code: CODE });
    expect(calls).toHaveLength(1);
  });

  it('retries a failure after a minute, not a day', async () => {
    let up = false;
    const { d, calls } = deps({ 'https://api.pob.codes/flaky/raw': () => (up ? new Response(CODE) : new Response('', { status: 503 })) });
    await codeBehind('https://pob.codes/b/flaky', d);
    up = true;
    expect((await codeBehind('https://pob.codes/b/flaky', d)).ok).toBe(false);
    d.advance(60_000);
    expect(await codeBehind('https://pob.codes/b/flaky', d)).toMatchObject({ ok: true, code: CODE });
    expect(calls).toHaveLength(2);
  });
});

describe('maxroll planners', () => {
  const reply = readFileSync(join(__dirname, '../fixtures/maxroll/poe2-planner.json'), 'utf8');

  it('[#29 E1] reads a planner build behind its page link as a PoB code with its loadouts', async () => {
    const { d, calls } = deps({ 'https://planners.maxroll.gg/profiles/load/poe2/gemling01': () => new Response(reply) });
    const got = await codeBehind('https://maxroll.gg/poe2/planner/gemling01', d);
    expect(calls[0]!.url).toBe('https://planners.maxroll.gg/profiles/load/poe2/gemling01');
    if (!got.ok) throw new Error(got.reason);
    expect(got.codeSource).toBe('https://maxroll.gg/poe2/planner/gemling01');
    const read = await readCode(got.code);
    expect(read.ok && read.build.loadouts.map((l) => l.title)).toEqual([
      'Campaign · Campaign (1-52)', 'Mapping · Brass Dome', 'Mapping · Loreweave Setup', 'Mapping · Alternate',
    ]);
  });

  it('[#29 E4] gives the reason when a planner fails to load', async () => {
    const { d } = deps({
      'https://planners.maxroll.gg/profiles/load/poe2/gone': () => new Response('', { status: 404 }),
      'https://planners.maxroll.gg/profiles/load/poe2/html': () => new Response('<html>'),
      'https://planners.maxroll.gg/profiles/load/poe2/empty': () => new Response('{"data":"{\\"profiles\\":[]}"}'),
    });
    expect(await codeBehind('https://maxroll.gg/poe2/planner/gone', d)).toEqual({ ok: false, reason: 'planners.maxroll.gg answered 404' });
    expect(await codeBehind('https://maxroll.gg/poe2/planner/html', d)).toEqual({ ok: false, reason: 'maxroll sent something that is not a planner' });
    expect(await codeBehind('https://maxroll.gg/poe2/planner/empty', d)).toEqual({ ok: false, reason: 'maxroll planner: no passive trees in this maxroll planner' });
  });
});

describe('sources', () => {
  it('maps each paste site to the route PoB uses', () => {
    expect(sourceFor('https://www.pobb.in/AbCdEf123')).toEqual({ url: 'https://pobb.in/AbCdEf123', kind: 'pobbin-page' });
    expect(sourceFor('https://maxroll.gg/poe2/pob/abc')).toEqual({ url: 'https://maxroll.gg/poe2/api/pob/abc', kind: 'text' });
    expect(sourceFor('https://poe2db.tw/pob/abc')).toEqual({ url: 'https://poe2db.tw/pob/abc/raw', kind: 'text' });
  });

  it('reads only a well-formed code off a pobb.in page', () => {
    expect(codeFromPobbinPage(page('eNabc-_'))).toBe('eNabc-_');
    expect(codeFromPobbinPage(page('<script>'))).toBeNull();
  });

  it('prunes cached codes past their time', async () => {
    const remove = vi.fn(async (_keys: string[]) => {});
    await pruneCodes({ get: async () => ({ 'code:a': { at: 0 }, 'code:b': { at: CODE_TTL }, other: 1 }), remove }, CODE_TTL + 1);
    expect(remove).toHaveBeenCalledWith(['code:a']);
  });

  it('keeps only the newest 100 upload links', async () => {
    const remove = vi.fn(async (_keys: string[]) => {});
    const uploads = Object.fromEntries(Array.from({ length: 102 }, (_, i) => [`upload:pobbin:${i}`, { at: i }]));
    await pruneCodes({ get: async () => uploads, remove }, 0);
    expect(remove).toHaveBeenCalledWith(['upload:pobbin:1', 'upload:pobbin:0']);
  });
});
