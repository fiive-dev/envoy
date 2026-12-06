// Uploads a build to pobb.in from the background, only when the reader clicks,
// so closing the popup mid-upload doesn't lose the result. Mirrors Path of
// Building's own exporter (BuildSiteTools.lua): POST the code, the reply is
// the paste id. Results are cached per uploaded code.

import { decodeCode, encodeCode } from './core/code';
import { withCredit } from './core/credit';

export interface UploadRequest {
  code: string;
  /** The guide page, for the credit line; omitted when the credit is off. */
  creditPage?: string;
}

export type Uploaded =
  | { ok: true; link: string }
  | { ok: false; reason: string; status?: number; reply?: string; sentTo: string };

export interface UploaderDeps {
  fetch: (url: string, init?: RequestInit) => Promise<Response>;
  storage: { get(key: string): Promise<Record<string, unknown>>; set(items: Record<string, unknown>): Promise<void> };
  client: string;
}

export const POBBIN_UPLOAD = 'https://pobb.in/pob/';
const MAX_REPLY = 10_000;

async function sha256(text: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Storage key for an upload, so the popup can find a finished one. */
export const uploadKey = async (req: UploadRequest) => `upload:pobbin:${await sha256(`${req.creditPage ?? ''}\n${req.code}`)}`;

/** A link pobb.in sent back, only if it's on pobb.in itself. */
export function pobbinLink(reply: string): string | null {
  const text = reply.trim();
  if (/^[\w-]{3,40}$/.test(text)) return `https://pobb.in/${text}`;
  try {
    const u = new URL(text);
    return u.protocol === 'https:' && u.hostname === 'pobb.in' && /^\/[\w-]{3,40}$/.test(u.pathname) && !u.search && !u.hash
      ? u.href
      : null;
  } catch {
    return null;
  }
}

const inFlight = new Map<string, Promise<Uploaded>>();

export async function uploadToPobbin(req: UploadRequest, deps: UploaderDeps): Promise<Uploaded> {
  const key = await uploadKey(req);
  const running = inFlight.get(key);
  if (running) return running;
  const job = (async (): Promise<Uploaded> => {
    const cached = (await deps.storage.get(key))[key] as Uploaded | undefined;
    if (cached?.ok) return cached;

    let code = req.code;
    if (req.creditPage) {
      try {
        code = await encodeCode(withCredit(await decodeCode(req.code), req.creditPage));
      } catch {
        return { ok: false, reason: 'the build could not be read to add the credit line', sentTo: POBBIN_UPLOAD };
      }
    }

    let res: Response;
    try {
      res = await deps.fetch(POBBIN_UPLOAD, {
        method: 'POST',
        body: code,
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Client': deps.client },
        credentials: 'omit',
        redirect: 'error',
      });
    } catch {
      return { ok: false, reason: "couldn't reach pobb.in", sentTo: POBBIN_UPLOAD };
    }
    const reply = (await res.text()).slice(0, MAX_REPLY);
    if (!res.ok) {
      let reason = `pobb.in refused the upload (${res.status})`;
      try {
        const j = JSON.parse(reply) as { message?: unknown };
        if (typeof j.message === 'string') reason += `: ${j.message}`;
      } catch {}
      return { ok: false, reason, status: res.status, reply, sentTo: POBBIN_UPLOAD };
    }
    const link = pobbinLink(reply);
    if (!link) return { ok: false, reason: 'pobb.in sent a reply envoy does not understand', status: res.status, reply, sentTo: POBBIN_UPLOAD };
    const done: Uploaded = { ok: true, link };
    await deps.storage.set({ [key]: done });
    return done;
  })().finally(() => inFlight.delete(key));
  inFlight.set(key, job);
  return job;
}
