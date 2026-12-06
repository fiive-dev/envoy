// Builds the popup's DOM. Page and build data only ever go in as text
// (textContent, option labels), never as HTML.

import { GUIDE_SITE_NAMES } from './sites';
import type { Choice, PopupBuild } from './popup-model';
import { viewersFor, viewerById } from './viewers';

type Attrs = Record<string, string | boolean | undefined>;

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Attrs = {},
  ...children: (Node | string | null | false | undefined)[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === true) el.setAttribute(k, '');
    else if (typeof v === 'string') el.setAttribute(k, v);
  }
  for (const c of children) if (c) el.append(c);
  return el;
}

export type { PopupState as ViewState } from './popup-controller';
import type { PopupState as ViewState } from './popup-controller';

export interface Handlers {
  choose(change: Partial<Choice>): void;
  go(): void;
  setCredit(on: boolean): void;
  copy(text: string): Promise<void>;
}

const buildLabel = (b: PopupBuild) => {
  if (b.state === 'loading') return `Reading ${b.link}…`;
  if (b.state === 'failed') return `Couldn't read ${b.link ?? 'a build'}`;
  const d = b.build;
  return `${d.ascendancy && d.ascendancy !== 'None' ? d.ascendancy : d.className || 'Build'}${d.level ? ` lvl ${d.level}` : ''} · ${d.game}`;
};

export function render(root: HTMLElement, s: ViewState, on: Handlers) {
  const out: Node[] = [];
  const loading = s.builds.filter((b) => b.state === 'loading').length;
  const failed = s.builds.filter((b): b is Extract<PopupBuild, { state: 'failed' }> => b.state === 'failed');

  if (!s.builds.length) {
    out.push(
      h('p', {}, 'No builds found on this page.'),
      h('p', { class: 'muted' }, `envoy looks for Path of Building codes and links on ${GUIDE_SITE_NAMES.join(', ')}.`),
    );
  } else if (!s.choice) {
    out.push(h('p', {}, loading ? 'Reading the builds on this page…' : 'No readable builds on this page.'));
  } else {
    const b = s.builds[s.choice.build] as Extract<PopupBuild, { state: 'ready' }>;
    const loadout = b.build.loadouts[s.choice.loadout]!;
    const readyBuilds = s.builds.map((x, i) => ({ x, i })).filter(({ x }) => x.state === 'ready');

    if (readyBuilds.length > 1) {
      const pick = h('select', { id: 'pick-build' }, ...readyBuilds.map(({ x, i }) =>
        h('option', { value: String(i), selected: i === s.choice!.build }, buildLabel(x))));
      pick.addEventListener('change', () => on.choose({ build: Number(pick.value), loadout: undefined }));
      out.push(h('div', { class: 'field' }, h('label', { for: 'pick-build' }, 'Build'), pick));
    } else {
      out.push(h('h1', {}, buildLabel(b)), h('div', { class: 'muted' }, `${b.build.loadouts.length} loadouts · ${b.from}`));
    }

    const loadoutPick = h('select', { id: 'pick-loadout' }, ...b.build.loadouts.map((l, i) =>
      h('option', { value: String(i), selected: i === s.choice!.loadout }, l.active ? `${l.title} (active in PoB)` : l.title)));
    loadoutPick.addEventListener('change', () => on.choose({ loadout: Number(loadoutPick.value) }));
    out.push(h('div', { class: 'field' }, h('label', { for: 'pick-loadout' }, 'Loadout'), loadoutPick));

    const viewers = viewersFor(b.build, loadout);
    const viewerPick = h('select', { id: 'pick-viewer' }, ...viewers.map((v) =>
      h('option', { value: v.id, selected: v.id === s.choice!.viewer }, v.upload ? `${v.name} (whole build)` : v.name)));
    viewerPick.addEventListener('change', () => on.choose({ viewer: viewerPick.value }));
    out.push(h('div', { class: 'field' }, h('label', { for: 'pick-viewer' }, 'Viewer'), viewerPick));

    if (b.unmatched) out.push(h('p', { class: 'muted unmatched' }, `${b.unmatched} thing${b.unmatched > 1 ? 's' : ''} not matched to envoy's game data, listed in the build's notes.`));
    for (const note of b.notes ?? []) out.push(h('p', { class: 'muted note' }, note));

    const a = s.action!;
    const go = h('button', { class: 'primary', id: 'go', disabled: (!a.href && !a.upload) || !!s.busy }, s.busy ?? a.label);
    go.addEventListener('click', () => on.go());
    out.push(go);
    if (a.note) out.push(h('p', { class: 'muted' }, a.note));
    if (a.credit) {
      const box = h('input', { type: 'checkbox', id: 'credit', checked: s.credit });
      box.addEventListener('change', () => on.setCredit(box.checked));
      out.push(h('label', { class: 'muted credit', for: 'credit' }, box, 'Credit this page (address only) in the build\'s notes'));
    }
    if (viewerById(s.choice.viewer)?.upload && !a.upload && a.href) out.push(h('p', { class: 'muted' }, 'This build is already there; nothing is uploaded.'));
  }

  if (s.failure) {
    const f = s.failure;
    const copied = h('span', { class: 'muted' });
    const copyButton = (label: string, text: string) => {
      const b = h('button', { type: 'button' }, label);
      b.addEventListener('click', () => { on.copy(text).then(() => { copied.textContent = 'Copied'; }, () => { copied.textContent = 'Copy failed'; }); });
      return b;
    };
    out.push(h('div', { class: 'failure', role: 'alert' },
      h('strong', {}, f.reason),
      h('details', {}, h('summary', {}, 'Details'), h('pre', {}, f.details)),
      h('div', { class: 'failure-actions' }, copyButton('Copy details', f.details), copyButton('Copy PoB code', f.code), copied)));
  }
  if (s.error) out.push(h('p', { class: 'error', role: 'alert' }, s.error));
  if (loading && s.choice) out.push(h('p', { class: 'muted' }, `Reading ${loading} more…`));
  if (failed.length) {
    out.push(h('details', { class: 'failed' },
      h('summary', {}, `${failed.length} build${failed.length > 1 ? 's' : ''} couldn't be read`),
      h('ul', {}, ...failed.map((f) => h('li', {}, `${f.link ?? 'Code on this page'}: ${f.reason}`)))));
  }
  root.replaceChildren(...out);
}
