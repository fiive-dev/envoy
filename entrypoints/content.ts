import { GUIDE_SITES } from '../src/sites';
import { watchPage } from '../src/page-watch';
import type { FoundMessage } from '../src/messages';

export default defineContentScript({
  matches: GUIDE_SITES,
  runAt: 'document_idle',
  main(ctx) {
    const stop = watchPage({
      doc: document,
      win: window,
      report: (finds) => {
        const message: FoundMessage = { type: 'found', finds };
        browser.runtime.sendMessage(message).catch(() => {});
      },
    });
    ctx.onInvalidated(stop);
  },
});
