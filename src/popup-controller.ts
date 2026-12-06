// The popup's behaviour, apart from the DOM and the browser so it can be
// tested: loads the tab's found builds, resolves links, opens the choice.

import { readCode } from './core/build';
import type { FoundRef, PageFinds } from './core/find';
import type { Fetched } from './code-fetcher';
import { actionFor, settle, type Action, type Choice, type PopupBuild } from './popup-model';

export const LAST_VIEWER = 'lastViewer';

export interface PopupDeps {
  /** The finds for the tab the popup belongs to. */
  finds(): Promise<PageFinds | null>;
  codeBehind(link: string): Promise<Fetched | null>;
  getLocal(key: string): Promise<unknown>;
  setLocal(key: string, value: unknown): Promise<void>;
  openTab(url: string): Promise<void>;
  close(): void;
}

export interface PopupState {
  pageTitle: string;
  builds: PopupBuild[];
  choice: Choice | null;
  action: Action | null;
  busy?: string;
  error?: string;
}

export function createPopup(deps: PopupDeps, onChange: (s: PopupState) => void) {
  const state: PopupState = { pageTitle: '', builds: [], choice: null, action: null };
  // What the user picked themselves; fallbacks never overwrite it.
  const want: Partial<Choice> = {};
  let lastViewer: string | undefined;

  const update = () => {
    state.choice = settle(state.builds, want, lastViewer);
    // Once something is on screen, keep that build while others finish loading.
    if (state.choice) want.build ??= state.choice.build;
    state.action = state.choice ? actionFor(state.builds, state.choice) : null;
    onChange(state);
  };

  async function resolve(ref: FoundRef, i: number) {
    let code = ref.code;
    let codeSource = ref.link;
    if (!code && ref.link) {
      const fetched = await deps.codeBehind(ref.link).catch(() => null);
      if (!fetched || !fetched.ok) {
        state.builds[i] = { state: 'failed', link: ref.link, reason: fetched?.reason ?? 'envoy could not ask for it' };
        return update();
      }
      code = fetched.code;
      codeSource = fetched.codeSource;
    }
    const read = await readCode(code ?? '');
    state.builds[i] = read.ok
      ? { state: 'ready', build: read.build, code: code!, codeSource, from: ref.code ? 'on this page' : new URL(ref.link!).host }
      : { state: 'failed', link: ref.link, reason: read.reason };
    update();
  }

  return {
    state,
    async start() {
      const [finds, stored] = await Promise.all([deps.finds(), deps.getLocal(LAST_VIEWER)]);
      lastViewer = typeof stored === 'string' ? stored : undefined;
      state.pageTitle = finds?.title ?? '';
      const refs = finds?.builds ?? [];
      state.builds = refs.map((r): PopupBuild => ({ state: 'loading', link: r.link ?? 'this page' }));
      update();
      await Promise.all(refs.map((r, i) => resolve(r, i)));
    },
    choose(change: Partial<Choice>) {
      if ('build' in change) { want.build = change.build; want.loadout = undefined; }
      if (change.loadout !== undefined) want.loadout = change.loadout;
      if (change.viewer !== undefined) want.viewer = change.viewer;
      state.error = undefined;
      update();
    },
    async go() {
      const { choice, action } = state;
      if (!choice || !action || state.busy) return;
      if (action.upload) {
        state.error = 'Uploading is not built yet.';
        return update();
      }
      if (!action.href) return;
      state.busy = 'Opening…';
      update();
      await deps.setLocal(LAST_VIEWER, choice.viewer);
      await deps.openTab(action.href);
      deps.close();
    },
  };
}
