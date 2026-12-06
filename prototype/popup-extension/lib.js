// PROTOTYPE: decoding PoB codes, fetching codes behind paste links, building viewer links.
const api = globalThis.browser ?? globalThis.chrome;

async function inflate(code) {
  const bytes = Uint8Array.from(atob(code.trim().replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  const ds = new DecompressionStream('deflate');
  const w = ds.writable.getWriter(); w.write(bytes); w.close();
  return new Response(ds.readable).text();
}

// For viewers that show only the active loadout (poe.ninja, poedb): the same build with loadout i
// (0-based) active, plus the item and skill sets that share its {n} tag.
// Identifies the extension's uploads so a site can spot or rate-limit them (fiive-dev/envoy#11).
export const CLIENT = `envoy/${(globalThis.browser ?? globalThis.chrome)?.runtime?.getManifest?.().version || 'dev'}`;

const escXml = (t) => String(t).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);

// Adds a credit line naming the page the build came from to the build's Notes, once (fiive-dev/envoy#11).
export async function withCredit(code, source, encode) {
  let xml = await inflate(code);
  // Only origin and path go into a public paste: no query string or fragment (fiive-dev/envoy review).
  try { const u = new URL(source); source = u.origin + u.pathname; } catch { return code; }
  const line = `Shared via envoy from ${source}`;
  if (!source || xml.includes(escXml(line))) return code;
  if (/<Notes\s*\/>/.test(xml)) xml = xml.replace(/<Notes\s*\/>/, `<Notes>${escXml(line)}</Notes>`);
  else if (/<\/Notes>/.test(xml)) xml = xml.replace(/<\/Notes>/, `\n\n${escXml(line)}</Notes>`);
  else xml = xml.replace(/<\/(PathOfBuilding2?)>\s*$/, `<Notes>${escXml(line)}</Notes>\n</$1>`);
  return encode(xml);
}

export async function withActiveLoadout(code, i, encode) {
  let xml = await inflate(code);
  const doc = new DOMParser().parseFromString(xml, 'text/xml');
  const spec = doc.querySelectorAll('Tree > Spec')[i];
  if (!spec) return code;
  const tag = (spec.getAttribute('title') || '').match(/\{(\d+)\}\s*$/)?.[1];
  const setId = (sel) => [...doc.querySelectorAll(sel)].find((x) => tag && (x.getAttribute('title') || '').match(/\{(\d+)\}\s*$/)?.[1] === tag)?.getAttribute('id');
  xml = xml.replace(/(<Tree\b[^>]*\bactiveSpec=")\d+"/, `$1${i + 1}"`);
  const items = setId('Items > ItemSet'), skills = setId('Skills > SkillSet');
  if (items) xml = xml.replace(/(<Items\b[^>]*\bactiveItemSet=")\d+"/, `$1${items}"`);
  if (skills) xml = xml.replace(/(<Skills\b[^>]*\bactiveSkillSet=")\d+"/, `$1${skills}"`);
  return encode(xml);
}

// A build code is untrusted input: only an https link on pathofexile.com's own tree page counts.
export function isOfficialTreeLink(link) {
  try {
    const u = new URL(link);
    return u.protocol === 'https:' && /^(www\.)?pathofexile\.com$/.test(u.hostname)
      && /^\/(fullscreen-)?passive-skill-tree\/([\w.-]+\/)?[\w-]+=*$/.test(u.pathname);
  } catch { return false; }
}

export async function decodePob(code) {
  const b64 = code.trim().replace(/-/g, '+').replace(/_/g, '/');
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const ds = new DecompressionStream('deflate');
  const writer = ds.writable.getWriter();
  writer.write(bytes);
  writer.close();
  const xml = await new Response(ds.readable).text();
  const doc = new DOMParser().parseFromString(xml, 'text/xml');
  const root = doc.documentElement;
  const build = doc.querySelector('Build');
  const game = root.tagName === 'PathOfBuilding2' ? 'PoE2' : 'PoE1';
  const tree = doc.querySelector('Tree');
  const active = Number(tree?.getAttribute('activeSpec') || 1);
  const loadouts = [...doc.querySelectorAll('Tree > Spec')].map((s, i) => {
    const official = (s.querySelector('URL')?.textContent || '').trim();
    const nodes = (s.getAttribute('nodes') || '').split(',').filter(Boolean).length;
    return {
      // PoB pairs loadouts by a {n} tag in titles; hide it in the popup.
      title: (s.getAttribute('title') || `Tree ${i + 1}`).replace(/\s*\{[\d,\s]+\}\s*$/, ''),
      game,
      kind: 'passive',
      treeVersion: s.getAttribute('treeVersion') || '',
      classId: s.getAttribute('classId'),
      ascendClassId: s.getAttribute('ascendClassId'),
      nodes,
      official: game === 'PoE1' && isOfficialTreeLink(official) ? official : null,
      active: i + 1 === active,
    };
  });
  return {
    game,
    className: build?.getAttribute('className') || '',
    ascendancy: build?.getAttribute('ascendClassName') || '',
    level: build?.getAttribute('level') || '',
    loadouts,
  };
}

// Where to read the code behind a paste link.
export function rawUrlFor(link) {
  let m;
  if ((m = link.match(/pob\.codes\/b\/([\w-]+)/))) return { url: `https://api.pob.codes/${m[1]}/raw`, kind: 'text' };
  if ((m = link.match(/maxroll\.gg\/(poe2?)\/pob\/([\w-]+)/))) return { url: `https://maxroll.gg/${m[1]}/api/pob/${m[2]}`, kind: 'text' };
  if ((m = link.match(/poe\.ninja\/(poe[12])\/pob\/([\w-]+)/))) return { url: `https://poe.ninja/${m[1]}/pob/raw/${m[2]}`, kind: 'text' };
  if ((m = link.match(/poedb\.tw\/pob\/([\w-]+)/))) return { url: `https://poedb.tw/pob/${m[1]}/raw`, kind: 'text' };
  // pobb.in asks crawlers not to use /raw, so read the code off the paste page like a person would.
  if ((m = link.match(/pobb\.in\/([\w-]+)/))) return { url: `https://pobb.in/${m[1]}`, kind: 'pobbin-page' };
  return null;
}

export async function fetchCode(link) {
  const where = rawUrlFor(link);
  if (!where) throw new Error('unknown link');
  const res = await fetch(where.url);
  if (!res.ok) throw new Error(`${res.status} from ${new URL(where.url).host}`);
  const text = await res.text();
  if (where.kind === 'text') return text.trim();
  const doc = new DOMParser().parseFromString(text, 'text/html');
  const code = doc.querySelector('textarea[data-marker-content]')?.textContent?.trim();
  if (!code) throw new Error('no code on the pobb.in page');
  return code;
}

// Viewers. Upload sites take the whole build (every loadout); link viewers open one loadout.
// Upload details mirror Path of Building's own exporter (src/Modules/BuildSiteTools.lua):
// POST postFields + code, and the link is linkPrefix + the response body.
const poe1 = (s) => s.game === 'PoE1';
export const VIEWERS = {
  pobbin:     { name: 'pobb.in', upload: true, domain: 'pobb.in', supports: () => true, host: /pobb\.in/,
                post: () => ({ url: 'https://pobb.in/pob/', field: '', prefix: 'https://pobb.in/' }) },
  pobcodes:   { name: 'pob.codes', upload: true, domain: 'pob.codes', supports: poe1, host: /pob\.codes/,
                post: () => ({ url: 'https://api.pob.codes/pob/plain', field: '', prefix: 'https://pob.codes/b/' }) },
  poeninja:   { name: 'poe.ninja', upload: true, domain: 'poe.ninja', oneLoadout: true, supports: () => true, host: /poe\.ninja/,
                post: (g) => ({ url: `https://poe.ninja/${g === 'PoE2' ? 'poe2' : 'poe1'}/pob/api/upload`, field: 'code=', prefix: '' }) },
  maxroll:    { name: 'maxroll', upload: true, domain: 'maxroll.gg', supports: () => true, host: /maxroll\.gg/,
                post: (g) => ({ url: `https://maxroll.gg/${g === 'PoE2' ? 'poe2' : 'poe'}/api/pob`, field: 'pobCode=', prefix: `https://maxroll.gg/${g === 'PoE2' ? 'poe2' : 'poe'}/pob/` }) },
  poedbbuild: { name: 'poedb (build page)', upload: true, domain: 'poedb.tw', oneLoadout: true, supports: poe1, host: /poedb\.tw\/pob/,
                post: () => ({ url: 'https://poedb.tw/pob/api/gen', field: '', prefix: '' }) },
  poeplanner: { name: 'poeplanner', upload: false, supports: (s) => !!s.official },
  poedb:      { name: 'poedb (tree)', upload: false, supports: (s) => !!s.official },
  official:   { name: 'Official tree', upload: false, supports: (s) => !!s.official },
};

export function loadoutLink(viewer, loadout) {
  const code = loadout.official.split('/').pop();
  if (viewer === 'official') return loadout.official;
  // Both open the official tree code directly (checked 2026-12-06).
  if (viewer === 'poeplanner') return 'https://poeplanner.com/' + code;
  if (viewer === 'poedb') return 'https://poedb.tw/us/passive-skill-tree/' + code;
  return null;
}

// Which upload viewer a paste link already belongs to, so we reuse it instead of uploading again.
export function viewerForLink(link) {
  return Object.keys(VIEWERS).find((k) => VIEWERS[k].host?.test(link)) || null;
}

// An upload that failed, with everything needed to see why: the viewer's full reply, not a cut-off line.
export class UploadError extends Error {
  constructor(viewer, step, { status, url, reply }) {
    let message = reply || '(empty reply)';
    try { const j = JSON.parse(reply); if (j && typeof j.message === 'string') message = j.message; } catch {}
    super(`${VIEWERS[viewer].name} ${step}: ${message}`);
    Object.assign(this, { viewer, step, status, url, reply, reason: message });
  }
}

export async function upload(viewer, code, game) {
  const p = VIEWERS[viewer].post(game);
  let res;
  try {
    res = await fetch(p.url, { method: 'POST', body: p.field + code, headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Client': CLIENT } });
  } catch (e) {
    throw new UploadError(viewer, 'could not be reached', { url: p.url, reply: e.message });
  }
  const text = (await res.text()).trim();
  if (!res.ok) throw new UploadError(viewer, `refused the upload (${res.status})`, { status: res.status, url: p.url, reply: text });
  if (/^https?:\/\//.test(text)) {
    // A full link in the reply must point back at the viewer's own site before we open it.
    let ok = false;
    try { const u = new URL(text), d = VIEWERS[viewer].domain; ok = u.protocol === 'https:' && (u.hostname === d || u.hostname.endsWith('.' + d)); } catch {}
    if (!ok) throw new UploadError(viewer, 'sent a link to another site', { status: res.status, url: p.url, reply: text });
    return text;
  }
  if (!p.prefix || !/^[\w-]{3,40}$/.test(text)) throw new UploadError(viewer, 'sent a reply envoy does not understand', { status: res.status, url: p.url, reply: text });
  return p.prefix + text;
}

export function openTab(url) {
  return api.tabs.create({ url });
}

export async function scanActiveTab(tabId) {
  // ?tab=<id> lets a test open the popup as a page and point it at another tab.
  const tab = tabId ? await api.tabs.get(tabId) : (await api.tabs.query({ active: true, currentWindow: true }))[0];
  try {
    return await api.tabs.sendMessage(tab.id, { type: 'scan' });
  } catch {
    return { pageUrl: tab.url, pageTitle: tab.title, codes: [], links: [], self: null, unsupported: true };
  }
}
