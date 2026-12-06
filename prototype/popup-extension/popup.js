// PROTOTYPE: the popup (layout B, chosen by fiive 2026-12-05): pick a viewer and a stage, one big button.
import { loadProfile, toPobXml, encodePob } from './maxroll.js';
import { decodePob, fetchCode, VIEWERS, stageLink, viewerForLink, upload, openTab, scanActiveTab } from './lib.js';

const params = new URLSearchParams(location.search);
const saved = (() => { try { return localStorage.getItem('viewer'); } catch { return null; } })();
const state = {
  scan: null,
  builds: [], // { code, from, links: { viewerKey: url }, decoded }
  errors: [],
  viewer: VIEWERS[saved] ? saved : 'pobbin', // fiive's default for build trees
  selected: { build: 0, stage: 0 },
  busy: null,
  toast: null,
};

const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content; };
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

async function load() {
  state.scan = await scanActiveTab(params.get('tab') ? +params.get('tab') : undefined);
  const byCode = new Map();
  const add = (code, from, link) => {
    const b = byCode.get(code) || { code, from, links: {} };
    const v = link && viewerForLink(link);
    if (v) b.links[v] = link;
    byCode.set(code, b);
    return b;
  };
  for (const code of state.scan.codes) add(code, 'on this page', state.scan.self);
  await Promise.all(state.scan.links.map(async (link) => {
    try { add(await fetchCode(link), link, link); }
    catch (e) { state.errors.push(`${link}: ${e.message}`); }
  }));
  await Promise.all((state.scan.planners || []).map(async (ref) => {
    const [game, id] = ref.split('/');
    try {
      const p = await loadProfile(game, id);
      const b = add(await encodePob(toPobXml(p)), `https://maxroll.gg/${game}/planner/${id}`, null);
      b.plannerName = p.name;
    } catch (e) { state.errors.push(`maxroll planner ${id}: ${e.message}`); }
  }));
  state.builds = [...byCode.values()];
  for (const b of state.builds) {
    try { b.decoded = await decodePob(b.code); }
    catch (e) { state.errors.push('Not a readable PoB code: ' + e.message); }
  }
  state.builds = state.builds.filter((b) => b.decoded && b.decoded.stages.length);
  const first = state.builds[0]?.decoded.stages;
  state.selected.stage = first ? Math.max(0, first.findIndex((s) => s.active)) : 0;
  render();
}

async function go() {
  const b = state.builds[state.selected.build];
  const s = b.decoded.stages[state.selected.stage];
  const v = state.viewer;
  try {
    if (VIEWERS[v].upload) {
      if (!b.links[v]) {
        state.busy = `Uploading to ${VIEWERS[v].name}…`; state.toast = null; render();
        b.links[v] = await upload(v, b.code, b.decoded.game);
        state.toast = `Uploaded: ${b.links[v]}`;
      }
      await openTab(b.links[v]);
    } else {
      await openTab(stageLink(v, s));
    }
  } catch (e) { state.toast = 'Failed: ' + e.message; }
  state.busy = null; render();
}

const buildLabel = (b) => { const d = b.decoded; return `${b.plannerName ? b.plannerName + ' (trees only) · ' : ''}${d.ascendancy || d.className}${d.level ? ' lvl ' + d.level : ''} · ${d.game}`; };
const fromLabel = (b) => b.from === 'on this page' ? 'on this page' : new URL(b.from).host;

function viewerOptions(b, s) {
  const opt = (k) => {
    const x = VIEWERS[k];
    const ok = x.upload ? x.supports(b.decoded) : x.supports(s);
    const note = x.upload ? (b.links[k] ? ' (link on page)' : ' (uploads)') : '';
    return `<option value="${k}" ${k === state.viewer ? 'selected' : ''} ${ok ? '' : 'disabled'}>${esc(x.name)}${note}${ok ? '' : ' (not for ' + b.decoded.game + ')'}</option>`;
  };
  const keys = Object.keys(VIEWERS);
  return `<optgroup label="Whole build, every stage">${keys.filter((k) => VIEWERS[k].upload).map(opt).join('')}</optgroup>
    <optgroup label="One stage, opens from a link">${keys.filter((k) => !VIEWERS[k].upload).map(opt).join('')}</optgroup>`;
}

function body() {
  const b = state.builds[state.selected.build];
  const s = b.decoded.stages[state.selected.stage];
  const x = VIEWERS[state.viewer];
  const ok = x.upload ? x.supports(b.decoded) : x.supports(s);
  const label = !ok ? `${x.name} can't open this` : x.upload
    ? (b.links[state.viewer] ? `Open in ${x.name}` : `Upload to ${x.name} & open`)
    : `Open ${s.title} in ${x.name}`;
  return `
    ${state.builds.length > 1 ? `<div class="field"><label for="pick-build">Build</label><select id="pick-build">${state.builds.map((y, i) => `<option value="${i}" ${i === state.selected.build ? 'selected' : ''}>${esc(buildLabel(y))}</option>`).join('')}</select></div>` : `<h1>${esc(buildLabel(b))}</h1><div class="muted">${b.decoded.stages.length} stages · ${esc(fromLabel(b))}</div>`}
    <div class="field"><label for="pick-viewer">Viewer</label><select id="pick-viewer">${viewerOptions(b, s)}</select></div>
    <div class="field"><label for="pick-stage">Stage</label><select id="pick-stage" ${x.upload ? 'disabled' : ''}>${b.decoded.stages.map((y, i) => `<option value="${i}" ${i === state.selected.stage ? 'selected' : ''}>${esc(y.title)}${y.active ? ' (active in PoB)' : ''}</option>`).join('')}</select>
      ${x.upload ? `<div class="muted">${esc(x.name)} gets the whole build, with every stage.</div>` : ''}</div>
    <button class="primary" id="go" ${ok ? '' : 'disabled'}>${esc(label)}</button>
    ${x.upload && !b.links[state.viewer] ? `<div class="muted">Uploading makes a public page anyone with the link can see.</div>` : ''}`;
}

function render() {
  let html;
  if (!state.scan) html = 'Looking for trees…';
  else if (state.scan.unsupported) html = `<div class="muted">This page isn't on the prototype's site list.</div>`;
  else if (!state.builds.length) html = `<div class="muted">No Path of Building code found on this page.</div>`;
  else html = body();
  document.getElementById('app').replaceChildren(el(`${html}
    ${state.busy ? `<div class="toast">${esc(state.busy)}</div>` : ''}
    ${state.toast ? `<div class="toast">${esc(state.toast)}</div>` : ''}
    ${state.errors.map((e) => `<div class="err muted">${esc(e)}</div>`).join('')}`));
  document.getElementById('state-json').textContent = JSON.stringify({
    viewer: state.viewer, selected: state.selected, errors: state.errors,
    page: state.scan && { url: state.scan.pageUrl, codes: state.scan.codes.length, links: state.scan.links },
    builds: state.builds.map((b) => ({ from: b.from, links: b.links, codeLength: b.code.length, ...b.decoded, stages: b.decoded.stages.map((s) => `${s.title} ${s.treeVersion} ${s.nodes}n ${s.official ? 'official✓' : 'no official'}`) })),
  }, null, 2);
}

document.addEventListener('click', (e) => { if (e.target.id === 'go' && !e.target.disabled) go(); });
document.addEventListener('change', (e) => {
  if (e.target.id === 'pick-viewer') { state.viewer = e.target.value; try { localStorage.setItem('viewer', state.viewer); } catch {} }
  if (e.target.id === 'pick-stage') state.selected.stage = +e.target.value;
  if (e.target.id === 'pick-build') state.selected = { build: +e.target.value, stage: 0 };
  state.toast = null;
  render();
});

render();
load();
