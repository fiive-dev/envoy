// PROTOTYPE: decoding PoB codes, fetching codes behind paste links, building viewer links.
const api = globalThis.browser ?? globalThis.chrome;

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
  const stages = [...doc.querySelectorAll('Tree > Spec')].map((s, i) => {
    const official = (s.querySelector('URL')?.textContent || '').trim();
    const nodes = (s.getAttribute('nodes') || '').split(',').filter(Boolean).length;
    return {
      title: s.getAttribute('title') || `Tree ${i + 1}`,
      game,
      kind: 'passive',
      treeVersion: s.getAttribute('treeVersion') || '',
      classId: s.getAttribute('classId'),
      ascendClassId: s.getAttribute('ascendClassId'),
      nodes,
      official: game === 'PoE1' && /pathofexile\.com\/.*passive-skill-tree\//.test(official) ? official : null,
      active: i + 1 === active,
    };
  });
  return {
    game,
    className: build?.getAttribute('className') || '',
    ascendancy: build?.getAttribute('ascendClassName') || '',
    level: build?.getAttribute('level') || '',
    stages,
  };
}

// Where to read the code behind a paste link.
export function rawUrlFor(link) {
  let m;
  if ((m = link.match(/pob\.codes\/b\/([\w-]+)/))) return { url: `https://api.pob.codes/${m[1]}/raw`, kind: 'text' };
  if ((m = link.match(/maxroll\.gg\/(poe2?)\/pob\/([\w-]+)/))) return { url: `https://maxroll.gg/${m[1]}/api/pob/${m[2]}`, kind: 'text' };
  if ((m = link.match(/poe\.ninja\/(poe[12])\/pob\/([\w-]+)/))) return { url: `https://poe.ninja/${m[1]}/pob/raw/${m[2]}`, kind: 'text' };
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

// Viewers. Each says which stages it can open and how.
export const VIEWERS = {
  pobbin: { name: 'pobb.in', wholeBuild: true, supports: () => true },
  poeplanner: { name: 'poeplanner', wholeBuild: false, supports: (s) => !!s.official },
  official: { name: 'Official tree', wholeBuild: false, supports: (s) => !!s.official },
};

export function stageLink(viewer, stage) {
  if (viewer === 'official') return stage.official;
  // poeplanner opens the official tree code directly at poeplanner.com/<code> (checked 2026-12-06).
  if (viewer === 'poeplanner') return 'https://poeplanner.com/' + stage.official.split('/').pop();
  return null;
}

export async function uploadToPobbin(code) {
  const res = await fetch('https://pobb.in/pob/', { method: 'POST', body: code, headers: { 'Content-Type': 'text/plain' } });
  const text = (await res.text()).trim();
  if (!res.ok) throw new Error(`pobb.in said ${res.status}: ${text.slice(0, 80)}`);
  return /^https?:/.test(text) ? text : `https://pobb.in/${text.replace(/^\//, '')}`;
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
