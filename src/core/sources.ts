// Where to read the PoB code behind a paste link: the same routes Path of
// Building's own importer uses (BuildSiteTools.lua), except pobb.in, which
// asks tools not to use /raw, so envoy reads the paste page like a person.

export type SourceKind = 'text' | 'pobbin-page' | 'maxroll-planner';

export interface CodeSource {
  /** The address envoy fetches. */
  url: string;
  kind: SourceKind;
}

/** Hosts envoy may fetch codes from. Everything else is refused. */
export const CODE_HOSTS = ['pobb.in', 'api.pob.codes', 'maxroll.gg', 'planners.maxroll.gg', 'poe.ninja', 'poedb.tw', 'poe2db.tw'];

const ROUTES: [RegExp, (m: RegExpMatchArray) => CodeSource][] = [
  [/^https:\/\/pob\.codes\/b\/([\w-]+)$/, (m) => ({ url: `https://api.pob.codes/${m[1]}/raw`, kind: 'text' })],
  [/^https:\/\/maxroll\.gg\/(poe2?)\/pob\/([\w-]+)$/, (m) => ({ url: `https://maxroll.gg/${m[1]}/api/pob/${m[2]}`, kind: 'text' })],
  [/^https:\/\/poe\.ninja\/(poe[12])\/pob\/([\w-]+)$/, (m) => ({ url: `https://poe.ninja/${m[1]}/pob/raw/${m[2]}`, kind: 'text' })],
  [/^https:\/\/(poe2?db\.tw)\/pob\/([\w-]+)$/, (m) => ({ url: `https://${m[1]}/pob/${m[2]}/raw`, kind: 'text' })],
  // A maxroll planner build: its JSON, turned into a PoB build by envoy (#29).
  [/^https:\/\/maxroll\.gg\/(poe2?)\/planner\/(\w+)$/, (m) => ({ url: `https://planners.maxroll.gg/profiles/load/${m[1]}/${m[2]}`, kind: 'maxroll-planner' })],
  [/^https:\/\/pobb\.in\/([\w-]+)$/, (m) => ({ url: `https://pobb.in/${m[1]}`, kind: 'pobbin-page' })],
];

/** The place to fetch a link's code, or null when envoy doesn't read that link. */
export function sourceFor(link: string): CodeSource | null {
  const clean = link.replace(/^https:\/\/www\./, 'https://');
  for (const [pattern, to] of ROUTES) {
    const m = clean.match(pattern);
    if (m) {
      const source = to(m);
      return CODE_HOSTS.includes(new URL(source.url).hostname) ? source : null;
    }
  }
  return null;
}

/** Reads the code out of a pobb.in paste page (`data-marker-content`). */
export function codeFromPobbinPage(html: string): string | null {
  const m = html.match(/<textarea\b[^>]*\bdata-marker-content\b[^>]*>([^<]*)<\/textarea>/);
  const code = m?.[1]?.trim();
  return code && /^[\w-]+=*$/.test(code) ? code : null;
}

/** Whether a link is a maxroll planner build (affected by the planner setting). */
export const isPlannerLink = (link: string) => sourceFor(link)?.kind === 'maxroll-planner';
