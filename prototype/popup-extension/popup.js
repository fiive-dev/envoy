// PROTOTYPE: the popup (layout B, chosen by fiive 2026-12-05): pick a viewer and a loadout, one big button.
// Terms (GLOSSARY.md): a loadout is one tree + gear + skills; a stage is the guide group holding loadouts.
import { loadProfile, toPobXml, toPobBuild, encodePob } from './maxroll.js';
import { withCredit, withActiveLoadout, decodePob, fetchCode, VIEWERS, loadoutLink, viewerForLink, upload, openTab, scanActiveTab } from './lib.js';

const params = new URLSearchParams(location.search);
const VERSION = (globalThis.browser ?? globalThis.chrome)?.runtime?.getManifest?.().version || '?';
// Settings live in extension storage (not localStorage, which a Chrome service worker can't read).
const store = (globalThis.browser ?? globalThis.chrome).storage.local;
const settings = Object.assign({ viewer: 'pobbin', credit: true }, await store.get(['viewer', 'credit']));
const saved = settings.viewer;
const state = {
  scan: null,
  builds: [], // { code, from, links: { viewerKey: url }, decoded }
  errors: [],
  viewer: VIEWERS[saved] ? saved : 'pobbin', // fiive's default for build trees
  selected: { build: 0, loadout: 0 },
  busy: null,
  toast: null,
  failure: null, // { title, reason, details, code } shown in the error panel
};

const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content; };
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

let poe2Data;
const gameData = async () => (poe2Data ||= await fetch('data/poe2.json').then((r) => r.json()));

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
      // PoE2: trees, gear and skills (#18); PoE1, or if that fails: trees only (#16).
      let xml, unmatched = null, kind = 'trees only';
      if (game === 'poe2') {
        try { ({ xml, unmatched } = toPobBuild(p, await gameData('poe2'))); kind = 'trees, gear, skills'; }
        catch (e) { state.errors.push(`maxroll planner ${id}: gear and skills failed (${e.message}); trees only`); }
      }
      const b = add(await encodePob(xml || toPobXml(p)), `https://maxroll.gg/${game}/planner/${id}`, null);
      Object.assign(b, { plannerName: p.name, kind, unmatched });
    } catch (e) { state.errors.push(`maxroll planner ${id}: ${e.message}`); }
  }));
  state.builds = [...byCode.values()];
  for (const b of state.builds) {
    try { b.decoded = await decodePob(b.code); }
    catch (e) { state.errors.push('Not a readable PoB code: ' + e.message); }
  }
  state.builds = state.builds.filter((b) => b.decoded && b.decoded.loadouts.length);
  const first = state.builds[0]?.decoded.loadouts;
  state.selected.loadout = first ? Math.max(0, first.findIndex((s) => s.active)) : 0;
  render();
}

async function go() {
  const b = state.builds[state.selected.build];
  const s = b.decoded.loadouts[state.selected.loadout];
  const v = state.viewer;
  try {
    if (VIEWERS[v].upload) {
      // One-loadout viewers get the build with the chosen loadout active, one upload per loadout.
      const key = VIEWERS[v].oneLoadout && !(s.active && b.links[v]) ? `${v}#${state.selected.loadout}` : v;
      if (!b.links[key]) {
        state.busy = `Uploading to ${VIEWERS[v].name}…`; state.toast = null; state.failure = null; render();
        let code = VIEWERS[v].oneLoadout ? await withActiveLoadout(b.code, state.selected.loadout, encodePob) : b.code;
        if (settings.credit) code = await withCredit(code, state.scan?.pageUrl, encodePob);
        b.links[key] = await upload(v, code, b.decoded.game);
        state.toast = `Uploaded: ${b.links[key]}`;
      }
      await openTab(b.links[key]);
    } else {
      await openTab(loadoutLink(v, s));
    }
  } catch (e) { state.failure = describeFailure(e, b, s, v); }
  state.busy = null; render();
}

// Everything someone needs to report or fix a failed open: which viewer, which step, the full reply, and the build.
function describeFailure(e, b, s, v) {
  const x = VIEWERS[v];
  const details = [
    `Viewer: ${x.name}`,
    `Step: ${e.step || 'open'}`,
    e.url && `Sent to: ${e.url}`,
    e.status && `Status: ${e.status}`,
    `Build: ${buildLabel(b)} (${b.decoded.loadouts.length} loadouts, code ${b.code.length} chars)`,
    `Found: ${b.from}`,
    x.upload ? null : `Loadout: ${s.title}`,
    `Reply: ${e.reply ?? e.message}`,
  ].filter(Boolean).join('\n');
  return { title: `${x.name} ${e.step || 'could not open this'}`, reason: e.reason || e.message, details, code: b.code };
}

function failurePanel(f) {
  return `<div class="failure" role="alert">
    <div class="failure-head"><strong>${esc(f.title)}</strong><button id="fail-close" title="Dismiss">×</button></div>
    <div class="failure-reason">${esc(f.reason)}</div>
    <details><summary>Details</summary><pre>${esc(f.details)}</pre></details>
    <div class="failure-actions"><button id="copy-details">Copy details</button><button id="copy-code">Copy PoB code</button><span class="muted" id="copied"></span></div>
  </div>`;
}

const buildLabel = (b) => { const d = b.decoded; return `${b.plannerName ? `${b.plannerName} (${b.kind}) · ` : ''}${d.ascendancy || d.className}${d.level ? ' lvl ' + d.level : ''} · ${d.game}`; };
const fromLabel = (b) => b.from === 'on this page' ? 'on this page' : new URL(b.from).host;

function viewerOptions(b, s) {
  const opt = (k) => {
    const x = VIEWERS[k];
    const ok = x.upload ? x.supports(b.decoded) : x.supports(s);
    const note = x.upload ? (b.links[k] ? ' (link on page)' : ' (uploads)') : '';
    return `<option value="${k}" ${k === state.viewer ? 'selected' : ''} ${ok ? '' : 'disabled'}>${esc(x.name)}${note}${ok ? '' : ' (not for ' + b.decoded.game + ')'}</option>`;
  };
  const keys = Object.keys(VIEWERS);
  return `<optgroup label="Whole build, every loadout">${keys.filter((k) => VIEWERS[k].upload && !VIEWERS[k].oneLoadout).map(opt).join('')}</optgroup>
    <optgroup label="One loadout, uploads that loadout">${keys.filter((k) => VIEWERS[k].upload && VIEWERS[k].oneLoadout).map(opt).join('')}</optgroup>
    <optgroup label="One loadout, opens from a link">${keys.filter((k) => !VIEWERS[k].upload).map(opt).join('')}</optgroup>`;
}

function body() {
  const b = state.builds[state.selected.build];
  const s = b.decoded.loadouts[state.selected.loadout];
  const x = VIEWERS[state.viewer];
  const ok = x.upload ? x.supports(b.decoded) : x.supports(s);
  const label = !ok ? `${x.name} can't open this` : x.upload
    ? (b.links[x.oneLoadout ? `${state.viewer}#${state.selected.loadout}` : state.viewer] ? `Open in ${x.name}` : x.oneLoadout ? `Upload ${s.title} to ${x.name} & open` : `Upload to ${x.name} & open`)
    : `Open ${s.title} in ${x.name}`;
  return `
    ${state.builds.length > 1 ? `<div class="field"><label for="pick-build">Build</label><select id="pick-build">${state.builds.map((y, i) => `<option value="${i}" ${i === state.selected.build ? 'selected' : ''}>${esc(buildLabel(y))}</option>`).join('')}</select></div>` : `<h1>${esc(buildLabel(b))}</h1><div class="muted">${b.decoded.loadouts.length} loadouts · ${esc(fromLabel(b))}</div>`}
    <div class="field"><label for="pick-viewer">Viewer</label><select id="pick-viewer">${viewerOptions(b, s)}</select></div>
    <div class="field"><label for="pick-loadout">Loadout</label><select id="pick-loadout" ${x.upload && !x.oneLoadout ? 'disabled' : ''}>${b.decoded.loadouts.map((y, i) => `<option value="${i}" ${i === state.selected.loadout ? 'selected' : ''}>${esc(y.title)}${y.active ? ' (active in PoB)' : ''}</option>`).join('')}</select>
      ${x.upload ? `<div class="muted">${x.oneLoadout ? `${esc(x.name)} shows one loadout, so this loadout is uploaded as the active one.` : `${esc(x.name)} gets the whole build, with every loadout.`}</div>` : ''}</div>
    ${b.unmatched?.length ? `<details class="unmatched"><summary>${b.unmatched.length} thing${b.unmatched.length > 1 ? 's' : ''} not matched, listed in the build's Notes</summary><ul>${b.unmatched.map((u) => `<li>${esc(u)}</li>`).join('')}</ul></details>` : b.unmatched ? `<div class="muted">Everything in the planner was translated.</div>` : ''}
    <button class="primary" id="go" ${ok ? '' : 'disabled'}>${esc(label)}</button>
    ${x.upload && !b.links[state.viewer] ? `<div class="muted">Uploading makes a public page anyone with the link can see.</div>
    <label class="muted credit"><input type="checkbox" id="credit" ${settings.credit ? 'checked' : ''}> Credit this page (address only) in the build's notes</label>` : ''}`;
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
    ${state.failure ? failurePanel(state.failure) : ''}
    ${state.errors.map((e) => `<div class="err muted">${esc(e)}</div>`).join('')}
    <div class="version muted">envoy prototype v${esc(VERSION)}</div>`));
  document.getElementById('state-json').textContent = JSON.stringify({
    viewer: state.viewer, selected: state.selected, errors: state.errors,
    page: state.scan && { url: state.scan.pageUrl, codes: state.scan.codes.length, links: state.scan.links },
    builds: state.builds.map((b) => ({ from: b.from, kind: b.kind, unmatched: b.unmatched, links: b.links, codeLength: b.code.length, ...b.decoded, loadouts: b.decoded.loadouts.map((s) => `${s.title} ${s.treeVersion} ${s.nodes}n ${s.official ? 'official✓' : 'no official'}`) })),
  }, null, 2);
}

async function copy(text) {
  try { await navigator.clipboard.writeText(text); document.getElementById('copied').textContent = 'Copied'; }
  catch { document.getElementById('copied').textContent = 'Copy failed; open Details and select the text'; }
}

document.addEventListener('click', (e) => {
  if (e.target.id === 'go' && !e.target.disabled) go();
  if (e.target.id === 'fail-close') { state.failure = null; render(); }
  if (e.target.id === 'copy-details') copy(`${state.failure.title}\n${state.failure.reason}\n\n${state.failure.details}`);
  if (e.target.id === 'copy-code') copy(state.failure.code);
});
document.addEventListener('change', (e) => {
  if (e.target.id === 'credit') { settings.credit = e.target.checked; store.set({ credit: settings.credit }); return; }
  if (e.target.id === 'pick-viewer') { state.viewer = e.target.value; store.set({ viewer: state.viewer }); }
  if (e.target.id === 'pick-loadout') state.selected.loadout = +e.target.value;
  if (e.target.id === 'pick-build') state.selected = { build: +e.target.value, loadout: 0 };
  state.toast = null; state.failure = null;
  render();
});

render();
load();
