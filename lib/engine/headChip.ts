/**
 * The chip "Inbox" beside the subject of the email in Gmail's reader, where
 * the email was archived here and stays up: Gmail is told later (the head of
 * lib/core/runner.ts says why), and has the chip there until then. It goes
 * at the key, as it does where Gmail archives the email itself, and is back
 * with a z. A style sheet does it: the chip is Gmail's, and is not touched.
 */
import { inboxName } from './dom';
import { quoted } from './look';

const STYLE_ID = 'tidings-head-chip';

/** `on`: the email that is up is not in the inbox any more, whatever its chips say. */
export function hideInbox(doc: Document, on: boolean): void {
  const st = doc.getElementById(STYLE_ID);
  if (on === !!st) return;
  if (st) return st.remove();
  const chip = ['Inbox', inboxName(doc)].map((name) => `.hN[data-name=${quoted(name)}]`).join(', ');
  const css = doc.createElement('style');
  css.id = STYLE_ID;
  // (Gmail nests a chip as .ahR > .wYeeg > div > .hN: live 2026-12-23.)
  css.textContent = `div[role="main"] h2.hP + * .ahR:has(${chip}) { display: none !important; }`;
  (doc.head ?? doc.documentElement).append(css);
}
