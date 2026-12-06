// Runs in the content script: reads the page once per change and reports what
// it found. One debounced MutationObserver instead of rescanning on timers,
// and it notices in-page navigation on single-page sites.

import { findBuilds, type PageFinds, type PageSnapshot } from './core/find';

/** Most text a scan reads from one page. */
export const MAX_TEXT = 20_000_000;

export function snapshot(doc: Document, url: string): PageSnapshot {
  const fields: string[] = [];
  doc.querySelectorAll<HTMLTextAreaElement | HTMLInputElement>('textarea, input').forEach((el) => {
    if (el.value) fields.push(el.value);
  });
  const hrefs: string[] = [];
  doc.querySelectorAll<HTMLAnchorElement>('a[href]').forEach((a) => hrefs.push(a.href));
  // The page's text and inline scripts (page state such as mobalytics'), not
  // styles. Capped so a giant page can't make each scan slow.
  const parts: string[] = [];
  let size = 0;
  const walker = doc.createTreeWalker(doc.documentElement, 4 /* NodeFilter.SHOW_TEXT */);
  for (let n = walker.nextNode(); n && size < MAX_TEXT; n = walker.nextNode()) {
    if (n.parentNode?.nodeName === 'STYLE') continue;
    const t = n.nodeValue ?? '';
    parts.push(t);
    size += t.length;
  }
  const planners: string[] = [];
  doc.querySelectorAll<HTMLElement>('[data-poe-profile], [data-poe2-profile]').forEach((el) => {
    if (el.dataset.poe2Profile) planners.push(`poe2/${el.dataset.poe2Profile}`);
    if (el.dataset.poeProfile) planners.push(`poe/${el.dataset.poeProfile}`);
  });
  return { url, title: doc.title, fields, hrefs, text: parts.join(' '), planners };
}

export interface WatchOptions {
  doc: Document;
  win: Window;
  report: (finds: PageFinds) => void;
  /** Wait this long after the last change before reading the page again. */
  delay?: number;
  /** But never longer than this after the first change of a burst, so a page
   * that never stops changing (ads, timers) is still read. */
  maxWait?: number;
}

/** Reports now, then after each burst of changes. Returns a stop function. */
export function watchPage({ doc, win, report, delay = 400, maxWait = 2000 }: WatchOptions): () => void {
  let last = '';
  let timer: ReturnType<typeof setTimeout> | undefined;
  let burstStart: number | undefined;

  const scan = (force = false) => {
    timer = undefined;
    burstStart = undefined;
    const finds = findBuilds(snapshot(doc, win.location.href));
    const key = JSON.stringify(finds);
    if (force || key !== last) report(finds);
    last = key;
  };
  const soon = () => {
    const now = Date.now();
    burstStart ??= now;
    if (timer !== undefined) clearTimeout(timer);
    timer = setTimeout(scan, Math.max(0, Math.min(delay, burstStart + maxWait - now)));
  };

  const observer = new MutationObserver(soon);
  observer.observe(doc.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['href', 'value', 'data-poe-profile', 'data-poe2-profile'] });
  // Typing in a field doesn't change the DOM. (A script setting a field's
  // value fires nothing; the next change or maxWait picks it up.)
  doc.addEventListener('input', soon, true);
  win.addEventListener('popstate', soon);
  win.addEventListener('hashchange', soon);
  // Firefox keeps the content script across back/forward (page cache), and
  // its badge resets on navigation: report again when the page comes back.
  const onShow = (e: PageTransitionEvent) => { if (e.persisted) scan(true); };
  win.addEventListener('pageshow', onShow);

  scan(true);
  return () => {
    observer.disconnect();
    if (timer !== undefined) clearTimeout(timer);
    doc.removeEventListener('input', soon, true);
    win.removeEventListener('popstate', soon);
    win.removeEventListener('hashchange', soon);
    win.removeEventListener('pageshow', onShow);
  };
}
