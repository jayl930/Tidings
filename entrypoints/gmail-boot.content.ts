/**
 * Runs before Gmail draws anything. Gmail showed its plain list full width
 * first, and ~0.4s later our panel arrived and pushed it 192px right: a jump
 * on every load (measured 2026-12-12). So Gmail's main area stays hidden until
 * the panel has its place (gmail.content sets data-gb-ready on <html>).
 *
 * If our script never gets there (an error, the extension being reloaded),
 * the CSS shows the area by itself after a few seconds: never a blank Gmail.
 */
import { OFF_KEY, bootSearchHint } from '../lib/gmail-dom/searchHint';
import { bootPlaceholders } from '../lib/gmail-dom/bootSlot';
import { bootViewerKeys } from '../lib/keys/viewerKeys';
import { isGmailApp } from '../lib/gmail-dom/gmailApp';
import { notesIn } from '../lib/app/atHand';
import { bootTab, browserDoor } from '../lib/app/boot';
import { EARLIER, goByEarlier, type Begun } from '../lib/app/earlier';
import { endErrand } from '../lib/app/errand';
import { settled, tabMode } from '../lib/app/flag';
import { sameTab } from '../lib/app/lastView';
import { keepInViewer } from '../lib/engine/viewerKeys';

const READY_ATTR = 'data-gb-ready';

/** This tab and the browser's own storage, for the option to use the earlier version. */
function begun(): Begun {
  const began = performance.now();
  return {
    session: () => sessionStorage,
    local: () => localStorage,
    age: () => performance.now() - began,
    again: () => location.reload(),
    kept: (fn) => void browser.storage.local.get(EARLIER).then((all) => fn(all[EARLIER]), () => fn(undefined)),
    changes: (fn) => browser.storage.onChanged.addListener((now, area) => void (area === 'local' && now[EARLIER] && fn(now[EARLIER].newValue))),
  };
}

export default defineContentScript({
  matches: ['https://mail.google.com/*'],
  runAt: 'document_start',
  main() {
    if (!isGmailApp()) return; // not Gmail's app page (lib/gmail-dom/gmailApp)
    const mode = settled(window, () => tabMode(() => sessionStorage, () => localStorage));
    // A tab set to run nothing of ours (lib/app/flag) is Gmail as it is without us.
    if (mode === 'none') return;
    // "Use the earlier version" on the options page: noted for the next load of a tab.
    goByEarlier(begun(), mode);
    // A tab switched to the new structure has its own first moment, and nothing of what follows.
    if (mode === 'new') {
      endErrand(() => sessionStorage, location); // loaded again while Gmail was at a search of ours: it begins at the inbox
      keepInViewer(window); // j, k and the arrows in Gmail's attachment viewer: not for its list behind it
      sameTab(() => sessionStorage, (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type);
      return bootTab(browserDoor(window), notesIn(() => localStorage, () => sessionStorage));
    }
    const st = document.createElement('style');
    st.id = 'gmail-bundles-first-load';
    st.textContent = `
@keyframes gb-first-load-show { to { visibility: visible; } }
html:not([${READY_ATTR}]) div[role="main"] { visibility: hidden; animation: gb-first-load-show 0s linear 2.5s forwards; }
`;
    (document.head ?? document.documentElement).append(st);
    // Gmail's search box: no raw bundle query, no stray placeholder while loading (lib/gmail-dom/searchHint).
    bootSearchHint();
    // j / k in Gmail's attachment viewer: not Gmail's list behind it (lib/keys/viewerKeys).
    bootViewerKeys();
    // The panel's place and the on/off button, in the frame Gmail draws their spots (lib/gmail-dom/bootSlot).
    let on = true;
    try {
      on = localStorage.getItem(OFF_KEY) !== '1';
    } catch {
      /* storage blocked */
    }
    bootPlaceholders(on);
  },
});
