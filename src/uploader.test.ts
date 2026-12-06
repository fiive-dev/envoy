import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodeCode } from './core/code';
import { creditAddress, CreditError, withCredit } from './core/credit';
import { readBuildXml } from './core/build';
import { POBBIN_UPLOAD, uploadKey, uploadToPobbin, type UploaderDeps } from './uploader';

const CODE = readFileSync(join(__dirname, '../fixtures/pob/poe1-three-loadouts.code'), 'utf8').trim();

function deps(reply: () => Response | Promise<Response>) {
  const store = new Map<string, unknown>();
  const sent: { url: string; init: RequestInit }[] = [];
  const d: UploaderDeps = {
    fetch: async (url, init) => { sent.push({ url, init: init! }); return reply(); },
    storage: {
      get: async (k) => (store.has(k) ? { [k]: store.get(k) } : {}),
      set: async (items) => { for (const [k, v] of Object.entries(items)) store.set(k, v); },
    },
    client: 'envoy/0.1.0',
  };
  return { d, sent, store };
}

const notesOf = async (code: string) => (await decodeCode(code)).match(/<Notes>([\s\S]*?)<\/Notes>/)?.[1];

describe('uploadToPobbin', () => {
  it('[#26 E1] uploads once and returns the pobb.in link', async () => {
    const { d, sent } = deps(() => new Response('AbCdEf123'));
    const req = { code: CODE, creditPage: 'https://www.poe-vault.com/poe1/arc-witch' };
    expect(await uploadToPobbin(req, d)).toEqual({ ok: true, link: 'https://pobb.in/AbCdEf123' });
    expect(await uploadToPobbin(req, d)).toEqual({ ok: true, link: 'https://pobb.in/AbCdEf123' });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ url: POBBIN_UPLOAD, init: { method: 'POST', credentials: 'omit' } });
  });

  it('[#26 E2] identifies itself and credits the page by origin and path only', async () => {
    const { d, sent } = deps(() => new Response('AbCdEf123'));
    await uploadToPobbin({ code: CODE, creditPage: 'https://example.com/guide?ref=x#gear' }, d);
    expect(sent[0]!.init.headers).toMatchObject({ 'X-Client': 'envoy/0.1.0' });
    const notes = await notesOf(sent[0]!.init.body as string);
    expect(notes).toBe('Made-up test build.\n\nShared via envoy from https://example.com/guide');
    // The uploaded build still reads the same.
    const before = readBuildXml(await decodeCode(CODE));
    const after = readBuildXml(await decodeCode(sent[0]!.init.body as string));
    expect(after).toEqual(before);
  });

  it('[#26 E3] leaves the notes alone with the credit line off', async () => {
    const { d, sent } = deps(() => new Response('AbCdEf123'));
    await uploadToPobbin({ code: CODE }, d);
    expect(sent[0]!.init.body).toBe(CODE);
  });

  it('[#26 E6] refuses a reply that links elsewhere, and reports error replies in full', async () => {
    const elsewhere = deps(() => new Response('https://evil.example/AbCdEf123'));
    expect(await uploadToPobbin({ code: CODE }, elsewhere.d)).toEqual({
      ok: false,
      reason: 'pobb.in sent a reply envoy does not understand',
      status: 200,
      reply: 'https://evil.example/AbCdEf123',
      sentTo: POBBIN_UPLOAD,
    });
    const refused = deps(() => new Response('{"message":"build too large"}', { status: 413 }));
    expect(await uploadToPobbin({ code: CODE }, refused.d)).toMatchObject({
      ok: false,
      reason: 'pobb.in refused the upload (413): build too large',
      reply: '{"message":"build too large"}',
    });
    expect(elsewhere.store.size + refused.store.size).toBe(0);
  });

  it('accepts a full pobb.in link as a reply', async () => {
    const { d } = deps(() => new Response('https://pobb.in/AbCdEf123\n'));
    expect(await uploadToPobbin({ code: CODE }, d)).toEqual({ ok: true, link: 'https://pobb.in/AbCdEf123' });
  });

  it('keeps one upload per build and credited address', async () => {
    expect(await uploadKey({ code: CODE })).not.toBe(await uploadKey({ code: CODE, creditPage: 'https://a.example/' }));
    expect(await uploadKey({ code: CODE, creditPage: 'https://a.example/g?ref=1' })).toBe(await uploadKey({ code: CODE, creditPage: 'https://a.example/g#gear' }));
  });

  it('fails rather than upload without the credit the reader expects', async () => {
    const { d, sent } = deps(() => new Response('AbCdEf123'));
    expect(await uploadToPobbin({ code: CODE, creditPage: 'about:blank' }, d)).toMatchObject({ ok: false, reason: expect.stringMatching(/^the credit line could not be added/) });
    expect(sent).toEqual([]);
  });
});

describe('credit line', () => {
  it('adds to empty, existing or missing notes, once', () => {
    const page = 'https://example.com/g?x=1';
    expect(withCredit('<PathOfBuilding><Notes/></PathOfBuilding>', page)).toBe('<PathOfBuilding><Notes>Shared via envoy from https://example.com/g</Notes></PathOfBuilding>');
    expect(withCredit('<PathOfBuilding></PathOfBuilding>', page)).toBe('<PathOfBuilding><Notes>Shared via envoy from https://example.com/g</Notes>\n</PathOfBuilding>');
    const once = withCredit('<PathOfBuilding><Notes>hi</Notes></PathOfBuilding>', page);
    expect(withCredit(once, page)).toBe(once);
  });

  it('adds the line inside CDATA notes as plain text', () => {
    const xml = withCredit('<PathOfBuilding><Notes><![CDATA[a & b]]></Notes></PathOfBuilding>', 'https://e.example/g');
    expect(xml).toBe('<PathOfBuilding><Notes><![CDATA[a & b\n\nShared via envoy from https://e.example/g]]></Notes></PathOfBuilding>');
    expect(readBuildXml(xml).ok).toBe(true);
  });

  it('refuses a build with nowhere to put notes', () => {
    expect(() => withCredit('<Other/>', 'https://e.example/g')).toThrow(CreditError);
  });

  it('escapes the address and refuses odd schemes', () => {
    expect(withCredit('<PathOfBuilding><Notes/></PathOfBuilding>', 'https://e.example/a&b<c')).toContain('https://e.example/a&amp;b%3Cc');
    expect(creditAddress('javascript:alert(1)')).toBeNull();
  });
});
