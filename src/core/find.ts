// Finds Path of Building codes and links to PoB paste sites in what a page
// shows. Pure: the content script hands it a snapshot of the page.

/** What a content script reads off a page, once per scan. */
export interface PageSnapshot {
  url: string;
  title: string;
  /** Values of text fields (textarea, input): pobb.in, maxroll, poe.ninja. */
  fields: string[];
  /** Every link's resolved href. */
  hrefs: string[];
  /** The page's text, including inline scripts' page state (mobalytics). */
  text: string;
  /** maxroll planner embeds on the page, as "poe/<id>" or "poe2/<id>". */
  planners?: string[];
}

/** One build found on a page: a code read off it, or a link to one, or both. */
export interface FoundRef {
  /** The PoB code, when it was on the page. */
  code?: string;
  /** The paste link, when the build is behind one (or the page is one). */
  link?: string;
}

export interface PageFinds {
  url: string;
  title: string;
  builds: FoundRef[];
}

// zlib output in base64 starts "eN" (level 9, what PoB writes) or "eJ"/"eF"/"eA"/"eD"
// for other levels. Real codes run to thousands of characters.
const CODE = /(?<![\w-])e[NJFAD][A-Za-z0-9_-]{300,2000000}={0,2}/g;

// Paste sites PoB itself knows (BuildSiteTools.lua), page URLs only.
const LINK =
  /https:\/\/(?:www\.)?(?:pobb\.in\/(?!pob\/|api\/|u\/|about|privacy|login|oauth)[\w-]{6,}|pob\.codes\/b\/[\w-]+|maxroll\.gg\/poe2?\/pob\/[\w-]+|poe\.ninja\/poe[12]\/pob\/(?!raw\/|api\/)[\w-]+|poe2?db\.tw\/pob\/(?!api\/)[\w-]+)(?![\w-])/g;

const MAX_FIELD = 5_000_000;
/** Most builds kept from one page; more than this is not a guide. */
export const MAX_BUILDS = 50;

/** A page URL without query or fragment, for comparing pages. */
export const pageKey = (url: string) => url.split(/[?#]/)[0]!;

export function findBuilds(page: PageSnapshot): PageFinds {
  const codes = new Set<string>();
  for (const field of page.fields) {
    for (const m of field.slice(0, MAX_FIELD).matchAll(CODE)) codes.add(m[0]);
  }
  for (const m of page.text.matchAll(CODE)) codes.add(m[0]);

  const links = new Set<string>();
  for (const href of page.hrefs) for (const m of href.matchAll(LINK)) links.add(m[0]);
  for (const m of page.text.matchAll(LINK)) links.add(m[0]);

  // On a paste page, the code shown is that link's code: one build, not two.
  const self = [...pageKey(page.url).matchAll(LINK)][0]?.[0];
  const builds: FoundRef[] = [];
  if (self) {
    links.delete(self);
    const [first, ...rest] = codes;
    builds.push(first ? { code: first, link: self } : { link: self });
    for (const code of rest) builds.push({ code });
  } else {
    for (const code of codes) builds.push({ code });
  }
  for (const link of links) builds.push({ link });

  // maxroll guide embeds and planner pages point at a planner build.
  const planners = new Set<string>();
  for (const ref of page.planners ?? []) if (/^poe2?\/\w{3,40}$/.test(ref)) planners.add(`https://maxroll.gg/${ref.replace('/', '/planner/')}`);
  const here = pageKey(page.url).match(/^https:\/\/maxroll\.gg\/(poe2?)\/planner\/(\w{3,40})$/);
  if (here && here[2] !== 'community') planners.add(here[0]);
  for (const link of planners) builds.push({ link });

  return { url: page.url, title: page.title.slice(0, 300), builds: builds.slice(0, MAX_BUILDS) };
}
