// PROTOTYPE: three popup layouts over the same state, switchable with ?variant= and the bottom bar.
import { decodePob, fetchCode, VIEWERS, stageLink, uploadToPobbin, openTab, scanActiveTab } from './lib.js';

const VARIANTS = { A: 'List of stages', B: 'One default viewer', C: 'Stage timeline' };
const keys = Object.keys(VARIANTS);
const params = new URLSearchParams(location.search);
let variant = params.get('variant') || localStorage.getItem('variant') || 'A';

const state = {
  scan: null,
  builds: [], // { code, from, pobbinLink, decoded, error }
  errors: [],
  prefs: { buildViewer: 'pobbin', stageViewer: 'poeplanner' }, // fiive's defaults
  selected: { build: 0, stage: null },
  busy: null,
  toast: null,
};

const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content; };
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

async function load() {
  state.scan = await scanActiveTab(params.get('tab') ? +params.get('tab') : undefined);
  const byCode = new Map();
  const add = (code, from, pobbinLink) => {
    const b = byCode.get(code) || { code, from, pobbinLink: null };
    if (pobbinLink) b.pobbinLink = pobbinLink;
    byCode.set(code, b);
  };
  const selfPobbin = state.scan.self && /pobb\.in/.test(state.scan.self) ? state.scan.self : null;
  for (const code of state.scan.codes) add(code, 'on this page', selfPobbin);
  await Promise.all(state.scan.links.map(async (link) => {
    try { add(await fetchCode(link), link, /pobb\.in/.test(link) ? link : null); }
    catch (e) { state.errors.push(`${link}: ${e.message}`); }
  }));
  state.builds = [...byCode.values()];
  for (const b of state.builds) {
    try { b.decoded = await decodePob(b.code); }
    catch (e) { b.error = 'Not a readable PoB code: ' + e.message; }
  }
  state.builds = state.builds.filter((b) => b.decoded && b.decoded.stages.length);
  const first = state.builds[0]?.decoded.stages;
  state.selected.stage = first ? Math.max(0, first.findIndex((s) => s.active)) : null;
  render();
}

async function openBuildIn(b, viewer, stage) {
  try {
    if (viewer === 'pobbin') {
      if (!b.pobbinLink) {
        state.busy = 'Uploading to pobb.in…'; render();
        b.pobbinLink = await uploadToPobbin(b.code);
        state.toast = `Uploaded: ${b.pobbinLink}`;
      }
      await openTab(b.pobbinLink);
    } else {
      await openTab(stageLink(viewer, stage));
    }
  } catch (e) { state.toast = 'Failed: ' + e.message; }
  state.busy = null; render();
}

function buildLabel(b) {
  const d = b.decoded;
  return `${d.ascendancy || d.className} ${d.level ? 'lvl ' + d.level : ''} · ${d.game}`;
}
function fromLabel(b) { return b.from === 'on this page' ? 'on this page' : new URL(b.from).host; }
function pobbinLabel(b) { return b.pobbinLink ? 'Open in pobb.in' : 'Upload to pobb.in & open'; }

// Variant A: every build, every stage, every viewer as small buttons.
function VariantA() {
  return state.builds.map((b, bi) => `
    <div class="build">
      <div class="build-head">
        <div><h1>${esc(buildLabel(b))}</h1><div class="muted">${b.decoded.stages.length} stages · ${esc(fromLabel(b))}</div></div>
        <button data-act="pobbin" data-b="${bi}">${pobbinLabel(b)}</button>
      </div>
      ${b.decoded.stages.map((s, si) => `
        <div class="row ${s.active ? 'active' : ''}">
          <span class="title">${esc(s.title)} <span class="muted">${esc(s.treeVersion)} · ${s.nodes} nodes</span></span>
          ${['poeplanner', 'official'].map((v) => `<button data-act="stage" data-v="${v}" data-b="${bi}" data-s="${si}" ${VIEWERS[v].supports(s) ? '' : 'disabled'}>${VIEWERS[v].name}</button>`).join('')}
        </div>`).join('')}
    </div>`).join('');
}

// Variant B: one default viewer, pick the stage, one big button.
function VariantB() {
  const b = state.builds[state.selected.build];
  const v = state.prefs.stageViewerB || state.prefs.buildViewer;
  const s = b.decoded.stages[state.selected.stage];
  const whole = VIEWERS[v].wholeBuild;
  return `
    ${state.builds.length > 1 ? `<div class="field"><label>Build</label><select id="pick-build">${state.builds.map((x, i) => `<option value="${i}" ${i === state.selected.build ? 'selected' : ''}>${esc(buildLabel(x))}</option>`).join('')}</select></div>` : `<h1>${esc(buildLabel(b))}</h1><div class="muted">${esc(fromLabel(b))}</div>`}
    <div class="field"><label>Viewer</label><select id="pick-viewer">${Object.entries(VIEWERS).map(([k, x]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${x.name}${x.wholeBuild ? ' (all stages in one link)' : ''}</option>`).join('')}</select></div>
    <div class="field"><label>Stage</label><select id="pick-stage" ${whole ? 'disabled' : ''}>${b.decoded.stages.map((x, i) => `<option value="${i}" ${i === state.selected.stage ? 'selected' : ''}>${esc(x.title)}${x.active ? ' (active in PoB)' : ''}</option>`).join('')}</select>
      ${whole ? '<div class="muted">pobb.in has a "Select tree" menu with every stage.</div>' : ''}</div>
    <button class="primary" data-act="${whole ? 'pobbin' : 'stage'}" data-v="${v}" data-b="${state.selected.build}" data-s="${state.selected.stage}" ${!whole && !VIEWERS[v].supports(s) ? 'disabled' : ''}>
      ${whole ? pobbinLabel(b) : `Open ${esc(s.title)} in ${VIEWERS[v].name}`}</button>`;
}

// Variant C: stages as a timeline of chips; the selected stage shows every viewer.
function VariantC() {
  return state.builds.map((b, bi) => {
    const sel = bi === state.selected.build ? state.selected.stage : null;
    const s = sel != null ? b.decoded.stages[sel] : null;
    return `
    <div class="build">
      <h1>${esc(buildLabel(b))}</h1><div class="muted">${esc(fromLabel(b))}</div>
      <div class="chips">${b.decoded.stages.map((x, i) => `<button class="chip ${i === sel ? 'sel' : ''}" data-act="pick" data-b="${bi}" data-s="${i}">${esc(x.title)}</button>`).join('')}</div>
      ${s ? `<div class="card">
        <strong>${esc(s.title)}</strong> <span class="muted">${esc(s.treeVersion)} · ${s.nodes} nodes</span>
        <div class="stack">
          <button class="primary" data-act="stage" data-v="poeplanner" data-b="${bi}" data-s="${sel}" ${VIEWERS.poeplanner.supports(s) ? '' : 'disabled'}>Open in poeplanner</button>
          <button data-act="stage" data-v="official" data-b="${bi}" data-s="${sel}" ${VIEWERS.official.supports(s) ? '' : 'disabled'}>Official tree</button>
          <button data-act="pobbin" data-b="${bi}">${pobbinLabel(b)} (all stages)</button>
        </div></div>` : '<div class="muted">Pick a stage.</div>'}
    </div>`;
  }).join('');
}

function render() {
  const app = document.getElementById('app');
  let body;
  if (!state.scan) body = 'Looking for trees…';
  else if (state.scan.unsupported) body = `<div class="muted">This page isn't on the prototype's site list.</div>`;
  else if (!state.builds.length) body = `<div class="muted">No Path of Building code found on this page.</div>`;
  else body = { A: VariantA, B: VariantB, C: VariantC }[variant]();
  app.replaceChildren(el(`${body}
    ${state.busy ? `<div class="toast">${esc(state.busy)}</div>` : ''}
    ${state.toast ? `<div class="toast">${esc(state.toast)}</div>` : ''}
    ${state.errors.map((e) => `<div class="err muted">${esc(e)}</div>`).join('')}`));
  document.getElementById('variant-label').textContent = `${variant} (${VARIANTS[variant]})`;
  document.getElementById('state-json').textContent = JSON.stringify({
    variant, prefs: state.prefs, selected: state.selected, errors: state.errors,
    page: state.scan && { url: state.scan.pageUrl, codes: state.scan.codes.length, links: state.scan.links },
    builds: state.builds.map((b) => ({ from: b.from, pobbinLink: b.pobbinLink, codeLength: b.code.length, ...b.decoded, stages: b.decoded.stages.map((s) => `${s.title} ${s.treeVersion} ${s.nodes}n ${s.official ? 'official✓' : 'no official'}`) })),
  }, null, 2);
}

document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-act]');
  if (!t || t.disabled) return;
  const b = state.builds[+t.dataset.b];
  if (t.dataset.act === 'pobbin') openBuildIn(b, 'pobbin');
  if (t.dataset.act === 'stage') openBuildIn(b, t.dataset.v, b.decoded.stages[+t.dataset.s]);
  if (t.dataset.act === 'pick') { state.selected = { build: +t.dataset.b, stage: +t.dataset.s }; render(); }
});
document.addEventListener('change', (e) => {
  if (e.target.id === 'pick-viewer') state.prefs.stageViewerB = e.target.value;
  if (e.target.id === 'pick-stage') state.selected.stage = +e.target.value;
  if (e.target.id === 'pick-build') state.selected = { build: +e.target.value, stage: 0 };
  render();
});

function setVariant(v) {
  variant = v; localStorage.setItem('variant', v);
  params.set('variant', v); history.replaceState(null, '', '?' + params);
  render();
}
const step = (d) => setVariant(keys[(keys.indexOf(variant) + d + keys.length) % keys.length]);
document.getElementById('prev').onclick = () => step(-1);
document.getElementById('next').onclick = () => step(1);
document.addEventListener('keydown', (e) => {
  if (e.target.closest('input, textarea, select, [contenteditable]')) return;
  if (e.key === 'ArrowLeft') step(-1);
  if (e.key === 'ArrowRight') step(1);
});

render();
load();
