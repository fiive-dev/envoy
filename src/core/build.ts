// Reads a Path of Building document into what envoy lists: a build's loadouts.
// See GLOSSARY.md for the words, and research/pob-build-format.md §7 for how
// PoB pairs tree, item and skill sets into loadouts by `{n}` tags in titles.

import { CodeError, decodeCode } from './code';
import { child, childrenNamed, parseXml, XmlError, type XmlElement } from './xml';

export type Game = 'PoE1' | 'PoE2';
export type TreeKind = 'passive' | 'atlas';

export interface Loadout {
  /** The title without its `{n}` tag, e.g. "Mapping · Loreweave Setup". */
  title: string;
  /** The guide step before the "·", e.g. "Mapping"; empty when the title has none. */
  stage: string;
  game: Game;
  kind: TreeKind;
  treeVersion: string;
  /** The build's class and ascendancy names (PoB stores names only build-wide). */
  className: string;
  ascendancy: string;
  /** The official passive tree link, PoE1 only, and only a link on pathofexile.com. */
  officialLink: string | null;
  /** Whether this is the build's active tree. */
  active: boolean;
  /** 1-based position among the build's trees (PoB's spec index). */
  specIndex: number;
  /** The item set and skill set that go with this tree, by id, if any. */
  itemSetId: string | null;
  skillSetId: string | null;
}

export interface BuildContent {
  game: Game;
  level: number | null;
  className: string;
  ascendancy: string;
  loadouts: Loadout[];
}

export type ReadResult =
  | { ok: true; build: BuildContent }
  | { ok: false; reason: string };

/** A build code is untrusted: only an https link on pathofexile.com's tree page counts. */
export function isOfficialTreeLink(link: string): boolean {
  let u: URL;
  try {
    u = new URL(link);
  } catch {
    return false;
  }
  return (
    u.protocol === 'https:' &&
    (u.hostname === 'www.pathofexile.com' || u.hostname === 'pathofexile.com') &&
    u.username === '' &&
    u.password === '' &&
    u.port === '' &&
    u.search === '' &&
    u.hash === '' &&
    /^\/(fullscreen-)?passive-skill-tree\/([\w.-]+\/)?[\w-]+=*$/.test(u.pathname)
  );
}

// PoB's own pattern, `%{([%w,]+)%}`: letters, digits and commas. No leading
// `\s*`, so a crafted title can't make the match slow.
const TAG = /\{([A-Za-z0-9,]+)\}/;
/** Longer titles are cut: a title is shown in a popup, never needs more. */
export const MAX_TITLE_LENGTH = 500;

function tagsOf(title: string): string[] {
  return title.match(TAG)?.[1]!.split(',').filter(Boolean) ?? [];
}

const withoutTag = (title: string) => title.replace(TAG, '').replace(/\s+/g, ' ').trim();

/**
 * Finds the item or skill set that goes with a tree, the way PoB pairs them:
 * a kind with only one set goes with every tree; otherwise the set whose
 * `{ids}` share one of the tree's ids; untagged, the set with the same title.
 */
function pairedSet(sets: XmlElement[], treeTitle: string, treeIds: string[]): string | null {
  if (sets.length === 1) return sets[0]!.attrs.id ?? null;
  const match = treeIds.length
    ? sets.find((s) => tagsOf(s.attrs.title ?? '').some((id) => treeIds.includes(id)))
    : sets.find((s) => (s.attrs.title ?? '') === treeTitle);
  return match?.attrs.id ?? null;
}

/** The link as the URL parser reads it, if it is an official tree link. */
function officialLinkOf(link: string): string | null {
  return isOfficialTreeLink(link) ? new URL(link).href : null;
}

/** Reads a PoB XML document. Never throws. */
export function readBuildXml(xml: string): ReadResult {
  let root: XmlElement;
  try {
    root = parseXml(xml);
  } catch (e) {
    return { ok: false, reason: e instanceof XmlError ? `not a PoB build: ${e.message}` : 'not a PoB build' };
  }
  if (root.name !== 'PathOfBuilding' && root.name !== 'PathOfBuilding2') {
    return { ok: false, reason: 'not a PoB build' };
  }
  const game: Game = root.name === 'PathOfBuilding2' ? 'PoE2' : 'PoE1';
  const build = child(root, 'Build');
  const tree = child(root, 'Tree');
  const specs = childrenNamed(tree, 'Spec');
  const itemSets = childrenNamed(child(root, 'Items'), 'ItemSet');
  const skillSets = childrenNamed(child(root, 'Skills'), 'SkillSet');
  const active = Number(tree?.attrs.activeSpec ?? 1) || 1;
  const className = build?.attrs.className ?? '';
  const ascendancy = build?.attrs.ascendClassName ?? '';
  const level = Number(build?.attrs.level);

  const loadouts = specs.map((spec, i): Loadout => {
    const rawTitle = (spec.attrs.title ?? '').slice(0, MAX_TITLE_LENGTH);
    const title = withoutTag(rawTitle) || `Tree ${i + 1}`;
    const dot = title.indexOf('·');
    const link = child(spec, 'URL')?.text.trim() ?? '';
    const ids = tagsOf(rawTitle);
    return {
      title,
      stage: dot > 0 ? title.slice(0, dot).trim() : '',
      game,
      kind: 'passive',
      treeVersion: spec.attrs.treeVersion ?? '',
      className,
      ascendancy,
      officialLink: game === 'PoE1' ? officialLinkOf(link) : null,
      active: i + 1 === active,
      specIndex: i + 1,
      itemSetId: pairedSet(itemSets, rawTitle, ids),
      skillSetId: pairedSet(skillSets, rawTitle, ids),
    };
  });

  return {
    ok: true,
    build: {
      game,
      level: Number.isInteger(level) && level > 0 ? level : null,
      className,
      ascendancy,
      loadouts,
    },
  };
}

/** Reads a PoB code. Never throws: anything that isn't a code is `ok: false`. */
export async function readCode(code: string): Promise<ReadResult> {
  let xml: string;
  try {
    xml = await decodeCode(code);
  } catch (e) {
    return { ok: false, reason: e instanceof CodeError ? `not a PoB code: ${e.message}` : 'not a PoB code' };
  }
  return readBuildXml(xml);
}
