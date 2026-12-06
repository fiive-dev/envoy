// A Path of Building code is base64url(zlib(xml)). These run anywhere the
// Compression Streams API does: pages, content scripts, Firefox's event page,
// Chrome's service worker and Node.

/** Longest code we try to read; real builds are well under this. */
export const MAX_CODE_LENGTH = 2_000_000;
/** Largest XML we inflate a code to, so a crafted code can't fill memory. */
export const MAX_XML_BYTES = 20_000_000;

export class CodeError extends Error {}

function fromBase64Url(code: string): Uint8Array {
  // PoB's own decoder ignores padding, whitespace and anything outside the
  // alphabet; we're stricter about stray characters, looser about padding.
  const b64 = code.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
  if (!/^[A-Za-z0-9+/]+$/.test(b64) || b64.length % 4 === 1) throw new CodeError('not base64');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_');
}

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream, limit: number) {
  const writer = stream.writable.getWriter();
  writer.write(bytes as Uint8Array<ArrayBuffer>).catch(() => {});
  writer.close().catch(() => {});
  const reader = stream.readable.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      reader.cancel().catch(() => {});
      throw new CodeError('too large');
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}

/** Code → XML text. Throws CodeError when the input isn't a PoB code. */
export async function decodeCode(code: string): Promise<string> {
  const trimmed = code.trim();
  if (!trimmed) throw new CodeError('empty');
  if (trimmed.length > MAX_CODE_LENGTH) throw new CodeError('too large');
  const bytes = fromBase64Url(trimmed);
  // zlib streams start with 0x78; PoB also inflates gzip (0x1f 0x8b).
  const format = bytes[0] === 0x1f && bytes[1] === 0x8b ? 'gzip' : 'deflate';
  let xml: Uint8Array;
  try {
    xml = await pipe(bytes, new DecompressionStream(format), MAX_XML_BYTES);
  } catch (e) {
    throw e instanceof CodeError ? e : new CodeError('not compressed data');
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(xml);
  } catch {
    throw new CodeError('not text');
  }
}

/** XML text → code, zlib-compressed like PoB's own export. */
export async function encodeCode(xml: string): Promise<string> {
  const bytes = new TextEncoder().encode(xml);
  return toBase64Url(await pipe(bytes, new CompressionStream('deflate'), Infinity));
}
