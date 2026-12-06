// PROTOTYPE: finds Path of Building codes, and links to PoB paste sites, on the page.
(() => {
  const api = globalThis.browser ?? globalThis.chrome;
  // zlib output in base64 starts "eN" (best compression, what PoB writes) or "eJ" (default).
  const CODE = /e[NJ][A-Za-z0-9_\-+\/]{300,}={0,2}/g;
  const LINK = /https?:\/\/(?:www\.)?(?:pobb\.in\/(?!pob\/|api\/|u\/|about|privacy)[\w-]{6,}|pob\.codes\/b\/[\w-]+|maxroll\.gg\/poe2?\/pob\/[\w-]+|poe\.ninja\/poe[12]\/pob\/(?!raw|api)[\w-]+|poedb\.tw\/pob\/(?!api)[\w-]+)/g;

  function scan() {
    const codes = new Set();
    // Visible fields first (pobb.in, maxroll PoB pages, poe.ninja character pages)...
    document.querySelectorAll('textarea, input').forEach((el) => {
      for (const m of (el.value || '').matchAll(CODE)) codes.add(m[0]);
    });
    // ...then the raw HTML, which includes inline page state (mobalytics).
    const html = document.documentElement.outerHTML;
    for (const m of html.matchAll(CODE)) codes.add(m[0]);
    const links = new Set();
    document.querySelectorAll('a[href]').forEach((a) => { for (const m of a.href.matchAll(LINK)) links.add(m[0]); });
    for (const m of html.matchAll(LINK)) links.add(m[0]);
    // The page we're on counts as a paste link for the code it shows.
    const here = location.href.split(/[?#]/)[0];
    const self = [...here.matchAll(LINK)].map((m) => m[0])[0] || null;
    if (self) links.delete(self);
    return { pageUrl: location.href, pageTitle: document.title, codes: [...codes], links: [...links], self };
  }

  api.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === 'scan') sendResponse(scan());
  });

  const report = () => { const r = scan(); api.runtime.sendMessage({ type: 'found', count: r.codes.length + r.links.length }).catch?.(() => {}); };
  report();
  // JS-rendered pages fill in late; look again a couple of times.
  setTimeout(report, 2500);
  setTimeout(report, 8000);
})();
