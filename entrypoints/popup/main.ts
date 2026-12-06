import { readCode } from '../../src/core/build';
import type { FoundRef } from '../../src/core/find';
import type { Fetched } from '../../src/code-fetcher';
import { findsFor } from '../../src/found-store';
import type { CodeBehindMessage } from '../../src/messages';
import { actionFor, settle, type Choice, type PopupBuild } from '../../src/popup-model';
import { render, type ViewState } from '../../src/popup-view';

const root = document.querySelector<HTMLElement>('#app')!;
const LAST_VIEWER = 'lastViewer';

const state: ViewState & { lastViewer?: string; want: Partial<Choice> } = {
  pageTitle: '',
  builds: [],
  choice: null,
  action: null,
  want: {},
};

function update() {
  state.choice = settle(state.builds, state.want, state.lastViewer);
  state.action = state.choice ? actionFor(state.builds, state.choice) : null;
  render(root, state, {
    choose(change) {
      state.want = { ...state.choice, ...change };
      state.error = undefined;
      update();
    },
    go,
  });
}

async function go() {
  const choice = state.choice;
  const action = state.action;
  if (!choice || !action) return;
  if (action.upload) {
    state.error = 'Uploading is not built yet.';
    return update();
  }
  if (!action.href) return;
  await browser.storage.local.set({ [LAST_VIEWER]: choice.viewer });
  await browser.tabs.create({ url: action.href });
  window.close();
}

async function resolve(ref: FoundRef, i: number) {
  let code = ref.code;
  let codeSource = ref.link;
  if (!code && ref.link) {
    const message: CodeBehindMessage = { type: 'code-behind', link: ref.link };
    const fetched = (await browser.runtime.sendMessage(message).catch(() => null)) as Fetched | null;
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

async function start() {
  // Dev builds can point the popup, opened as a page, at another tab (?tab=<id>) for testing.
  const testTab = import.meta.env.DEV ? Number(new URLSearchParams(location.search).get('tab')) : 0;
  const [tab] = testTab ? [await browser.tabs.get(testTab)] : await browser.tabs.query({ active: true, currentWindow: true });
  const [finds, stored] = await Promise.all([
    tab?.id !== undefined && tab.url ? findsFor(browser, tab.id, tab.url) : null,
    browser.storage.local.get(LAST_VIEWER),
  ]);
  state.lastViewer = stored[LAST_VIEWER] as string | undefined;
  state.pageTitle = finds?.title ?? '';
  const refs = finds?.builds ?? [];
  state.builds = refs.map((r) => (r.code ? { state: 'loading', link: 'this page' } : { state: 'loading', link: r.link! }) as PopupBuild);
  update();
  await Promise.all(refs.map((r, i) => resolve(r, i)));
}

start().catch((e) => {
  state.error = `Something went wrong: ${e instanceof Error ? e.message : String(e)}`;
  update();
});
