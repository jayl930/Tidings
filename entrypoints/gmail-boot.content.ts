/**
 * Runs before Gmail draws anything: our place beside Gmail's list, and our
 * elements in it, are there in the frame in which Gmail's own row is
 * (lib/app/boot.ts). gmail.content goes on with them.
 */
import { notesIn } from '../lib/app/atHand';
import { bootTab, browserDoor } from '../lib/app/boot';
import { endErrand } from '../lib/app/errand';
import { plainTab } from '../lib/app/flag';
import { isGmailApp } from '../lib/app/gmailApp';
import { sameTab } from '../lib/app/lastView';
import { keepInViewer } from '../lib/engine/viewerKeys';

export default defineContentScript({
  matches: ['https://mail.google.com/*'],
  runAt: 'document_start',
  main() {
    // Gmail's app page only, and not in a tab that is to be Gmail as it is without us.
    if (!isGmailApp(location) || plainTab(() => sessionStorage)) return;
    endErrand(() => sessionStorage, location); // loaded again while Gmail was at a search of ours: it begins at the inbox
    keepInViewer(window); // j, k and the arrows in Gmail's attachment viewer: not for its list behind it
    sameTab(() => sessionStorage, (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type);
    bootTab(browserDoor(window), notesIn(() => localStorage, () => sessionStorage));
  },
});
