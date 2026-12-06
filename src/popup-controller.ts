// The popup's behaviour, apart from the DOM and the browser so it can be
// tested: loads the tab's found builds, resolves links, opens the choice.

import { readCode } from './core/build';
import type { FoundRef, PageFinds } from './core/find';
import type { Fetched } from './code-fetcher';
import type { UploadRequest, Uploaded } from './uploader';
import { actionFor, settle, type Action, type Choice, type PopupBuild } from './popup-model';
import { DEFAULTS, type Settings } from './settings';
import { isPlannerLink } from './core/sources';


export interface PopupDeps {
  /** The finds for the tab the popup belongs to. */
  finds(): Promise<PageFinds | null>;
  codeBehind(link: string, planners: 'on' | 'trees'): Promise<Fetched | null>;
  settings(): Promise<Settings>;
  saveSettings(change: (s: Settings) => Settings): Promise<void>;
  upload(req: UploadRequest): Promise<Uploaded | null>;
  /** A finished upload of this request, from the background's cache. */
  uploadedLink(req: UploadRequest): Promise<string | null>;
  openTab(url: string): Promise<void>;
  close(): void;
}

/** A failed upload, with everything needed to report or retry it. */
export interface Failure {
  reason: string;
  details: string;
  code: string;
}

export interface PopupState {
  pageTitle: string;
  pageUrl: string;
  credit: boolean;
  failure?: Failure;
  builds: PopupBuild[];
  choice: Choice | null;
  action: Action | null;
  busy?: string;
  error?: string;
}

export function createPopup(deps: PopupDeps, onChange: (s: PopupState) => void) {
  const state: PopupState = { pageTitle: '', pageUrl: '', credit: true, builds: [], choice: null, action: null };
  // What the user picked themselves; fallbacks never overwrite it.
  const want: Partial<Choice> = {};
  let settings: Settings = DEFAULTS;

  const update = () => {
    state.choice = settle(state.builds, want, (l) => settings.viewers[`${l.game}.${l.kind}`]);
    // Once something is on screen, keep that build while others finish loading.
    if (state.choice) want.build ??= state.choice.build;
    state.action = state.choice ? actionFor(state.builds, state.choice) : null;
    onChange(state);
  };

  const requestFor = (code: string): UploadRequest => ({ code, creditPage: state.credit ? state.pageUrl : undefined });

  let creditTurn = 0;
  /** Picks up uploads finished earlier, e.g. by a popup that was closed mid-upload. */
  async function checkUploads(i: number) {
    const b = state.builds[i];
    if (b?.state !== 'ready') return;
    const turn = creditTurn;
    const link = await deps.uploadedLink(requestFor(b.code)).catch(() => null);
    if (turn !== creditTurn) return; // the credit was switched again meanwhile
    b.uploads = link ? { ...b.uploads, pobbin: link } : {};
  }

  async function resolve(ref: FoundRef, i: number) {
    let code = ref.code;
    let codeSource = ref.link;
    let extra: { notes?: string[]; unmatched?: number } = {};
    if (!code && ref.link) {
      const fetched = await deps.codeBehind(ref.link, settings.planners === 'trees' ? 'trees' : 'on').catch(() => null);
      if (!fetched || !fetched.ok) {
        state.builds[i] = { state: 'failed', link: ref.link, reason: fetched?.reason ?? 'envoy could not ask for it' };
        return update();
      }
      code = fetched.code;
      codeSource = fetched.codeSource;
      extra = { notes: fetched.notes, unmatched: fetched.unmatched };
    }
    const read = await readCode(code ?? '');
    state.builds[i] = read.ok
      ? { state: 'ready', build: read.build, code: code!, codeSource, from: ref.code ? 'on this page' : new URL(ref.link!).host, ...extra }
      : { state: 'failed', link: ref.link, reason: read.reason };
    await checkUploads(i);
    update();
  }

  return {
    state,
    async start() {
      const [finds, loaded] = await Promise.all([deps.finds(), deps.settings()]);
      settings = loaded;
      state.credit = settings.credit;
      state.pageUrl = finds?.url ?? '';
      state.pageTitle = finds?.title ?? '';
      // "Build gear and skills from planners: Off" leaves planner builds out (#27, #29).
      const refs = (finds?.builds ?? []).filter((r) => settings.planners !== 'off' || !r.link || !isPlannerLink(r.link));
      state.builds = refs.map((r): PopupBuild => ({ state: 'loading', link: r.link ?? 'this page' }));
      update();
      await Promise.all(refs.map((r, i) => resolve(r, i)));
    },
    choose(change: Partial<Choice>) {
      if ('build' in change) { want.build = change.build; want.loadout = undefined; }
      if (change.loadout !== undefined) want.loadout = change.loadout;
      if (change.viewer !== undefined) want.viewer = change.viewer;
      state.error = undefined;
      state.failure = undefined;
      update();
    },
    async setCredit(on: boolean) {
      state.credit = on;
      state.failure = undefined;
      creditTurn++;
      await deps.saveSettings((s) => ({ ...s, credit: on })).catch(() => {});
      await Promise.all(state.builds.map((_, i) => checkUploads(i)));
      update();
    },
    async go() {
      const { choice, action } = state;
      if (!choice || !action || state.busy) return;
      const b = state.builds[choice.build];
      if (b?.state !== 'ready') return;
      let href = action.href;
      state.failure = undefined;
      if (action.upload) {
        state.busy = 'Uploading to pobb.in…';
        update();
        const req = requestFor(b.code);
        const done = await deps.upload(req).catch(() => null);
        if (!done || !done.ok) {
          state.busy = undefined;
          state.failure = {
            reason: done?.reason ?? 'envoy could not start the upload',
            details: [
              'Viewer: pobb.in',
              done?.sentTo && `Sent to: ${done.sentTo}`,
              done?.status && `Status: ${done.status}`,
              `Build: ${b.build.game}, ${b.build.loadouts.length} loadouts, code ${b.code.length} characters`,
              `Found: ${b.from}`,
              `Credit line: ${req.creditPage ? 'on' : 'off'}`,
              `Reply: ${done?.reply ?? '(none)'}`,
            ].filter(Boolean).join('\n'),
            code: b.code,
          };
          return update();
        }
        b.uploads = { ...b.uploads, pobbin: done.link };
        href = done.link;
      }
      if (!href) return;
      state.busy = 'Opening…';
      update();
      // The viewer used becomes the preference for this game and tree kind.
      const l = b.build.loadouts[choice.loadout]!;
      // A failed save (sync quotas) must not stop the viewer opening.
      await deps.saveSettings((s) => ({ ...s, viewers: { ...s.viewers, [`${l.game}.${l.kind}`]: choice.viewer } })).catch(() => {});
      await deps.openTab(href);
      deps.close();
    },
  };
}
