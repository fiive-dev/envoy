// The options page: preferred viewers, the credit line, planner builds.
// Saves each change at once; built from text only.

import { h } from './popup-view';
import { VIEWER_KEYS, viewersForKind, type PlannerMode, type Settings, type ViewerKey } from './settings';

const KIND_NAMES: Record<ViewerKey, string> = {
  'PoE1.passive': 'PoE1 passive trees',
  'PoE2.passive': 'PoE2 passive trees',
  'PoE1.atlas': 'PoE1 atlas trees',
  'PoE2.atlas': 'PoE2 atlas trees',
};

const PLANNER_MODES: [PlannerMode, string, string][] = [
  ['on', 'On', 'Trees, gear and skills. If gear can\'t be built (for example after a game patch), the build opens with trees only.'],
  ['trees', 'Trees only', 'Never builds gear or skills.'],
  ['off', 'Off', 'Ignores planners. PoB codes and links still work.'],
];

export function renderOptions(root: HTMLElement, s: Settings, save: (change: (s: Settings) => Settings) => void, privacyUrl: string) {
  const viewerRows = VIEWER_KEYS.map((key) => {
    const pick = h('select', { id: `viewer-${key}` }, ...viewersForKind(key).map((v) =>
      h('option', { value: v.id, selected: v.id === s.viewers[key] }, v.name)));
    pick.addEventListener('change', () => save((x) => ({ ...x, viewers: { ...x.viewers, [key]: pick.value } })));
    return h('div', { class: 'field' }, h('label', { for: `viewer-${key}` }, KIND_NAMES[key]), pick);
  });

  const credit = h('input', { type: 'checkbox', id: 'credit', checked: s.credit });
  credit.addEventListener('change', () => save((x) => ({ ...x, credit: credit.checked })));

  const planners = PLANNER_MODES.map(([mode, label, note]) => {
    const radio = h('input', { type: 'radio', name: 'planners', id: `planners-${mode}`, value: mode, checked: s.planners === mode });
    radio.addEventListener('change', () => { if (radio.checked) save((x) => ({ ...x, planners: mode })); });
    return h('div', { class: 'choice' }, radio, h('label', { for: `planners-${mode}` }, h('strong', {}, label), ` ${note}`));
  });

  root.replaceChildren(
    h('h1', {}, 'envoy settings'),
    h('section', {}, h('h2', {}, 'Preferred viewer'), h('p', { class: 'muted' }, 'The popup starts on this viewer. Picking another one there changes it here too.'), ...viewerRows),
    h('section', {}, h('h2', {}, 'Uploads'),
      h('div', { class: 'choice' }, credit, h('label', { for: 'credit' }, 'Credit the guide page (address only, no query) in the uploaded build\'s notes')),
      h('p', { class: 'muted' }, 'Uploads happen only when you click, and make a public page anyone with the link can see.')),
    h('section', {}, h('h2', {}, 'Build gear and skills from planners'), ...planners),
    h('p', { class: 'muted' }, h('a', { href: privacyUrl, target: '_blank', rel: 'noopener' }, 'Privacy policy')),
  );
}
