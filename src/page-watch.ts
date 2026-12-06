// Runs in the content script: reads the page once per change and reports what
// it found. One debounced MutationObserver instead of rescanning on timers,
// and it notices in-page navigation on single-page sites.

import { findBuilds, type PageFinds, type PageSnapshot } from './core/find';

export function snapshot(doc: Document, url: string): PageSnapshot {
  const fields: string[] = [];
  doc.querySelectorAll<HTMLTextAreaElement | HTMLInputElement>('textarea, input').forEach((el) => {
    if (el.value) fields.push(el.value);
  });
  const hrefs: string[] = [];
  doc.querySelectorAll<HTMLAnchorElement>('a[href]').forEach((a) => hrefs.push(a.href));
  return { url, title: doc.title, fields, hrefs, text: doc.documentElement.textContent ?? '' };
}

export interface WatchOptions {
  doc: Document;
  win: Window;
  report: (finds: PageFinds) => void;
  /** Wait this long after the last change before reading the page again. */
  delay?: number;
}

/** Reports now, then after each burst of changes. Returns a stop function. */
export function watchPage({ doc, win, report, delay = 400 }: WatchOptions): () => void {
  let last = '';
  let timer: ReturnType<typeof setTimeout> | undefined;

  const scan = (force = false) => {
    timer = undefined;
    const finds = findBuilds(snapshot(doc, win.location.href));
    const key = JSON.stringify(finds);
    if (force || key !== last) report(finds);
    last = key;
  };
  const soon = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = setTimeout(scan, delay);
  };

  const observer = new MutationObserver(soon);
  observer.observe(doc.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['href', 'value'] });
  // Typing or a script setting a field's value doesn't change the DOM.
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
