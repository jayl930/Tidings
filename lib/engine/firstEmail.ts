/**
 * The email a tab was opened on, seen from the moment Gmail has it up. Gmail is
 * taken to its list for it then, and back (arrival.ts), 0.3 to 0.5s on the
 * stand-in, and that long the page was empty where the structure in use shows
 * the email already (e2e/v2-first-email.mjs).
 *
 * So a still picture of it (emailStill.ts) stands in its place meanwhile:
 * - The page is still in its first moment (stage "boot", column.ts), and
 *   Gmail's column out of sight. The picture alone is seen.
 * - In the split layout it is drawn as the email will be beside our list, which
 *   is measured with the page laid out that way, in one step: nothing of that
 *   is painted. The rules for the look of that (reader.ts) hold for the first
 *   moment too, for as long as the picture stands.
 * - Its label chips are not there yet, nor are they when the email is back. Room
 *   is kept for them in both (reader.ts, `awaits`).
 * - Where it is not known how the tab looks, there is none: nobody could say in
 *   which place it belongs.
 */
import type { ThreadId } from '../core/types';
import { firstOf, STAGE } from './column';
import { EmailStill, STILL_ID } from './emailStill';
import type { Env } from './env';
import { readerCss, type ReaderFit } from './reader';

const STYLE_ID = 'tidings-first-email';
const AT = `html[${STAGE}] #${STILL_ID}`;
const CSS = `${AT}, ${AT} > * { visibility: visible !important; animation: none !important; }`;

export class FirstEmail {
  private still: EmailStill;
  private doc: Document;
  private id: ThreadId | null = null;

  constructor(
    env: Pick<Env, 'doc' | 'now' | 'after'>,
    private reader: ReaderFit,
    again: () => void,
  ) {
    this.doc = env.doc;
    this.still = new EmailStill(env, again);
  }

  /** The picture is on show. */
  get on(): boolean {
    return this.still.on;
  }

  /** Gmail's reader has the email up, `id`, and is about to leave it. Once: the picture is not made anew. */
  show(id: ThreadId | null): void {
    const { doc, still } = this;
    const first = firstOf(doc);
    // (Its chips are late too where there is no picture.)
    this.reader.awaits = id;
    if (still.on || !first) return;
    this.id = id;
    const st = doc.createElement('style');
    st.id = STYLE_ID;
    st.textContent = CSS + (first === 'email' ? '' : readerCss().replaceAll(`[${STAGE}="read-split"]`, `[${STAGE}="boot"]`));
    (doc.head ?? doc.documentElement).append(st);
    if (first === 'email') return void still.show({ apart: true });
    const root = doc.documentElement;
    const was = root.getAttribute(STAGE)!;
    root.setAttribute(STAGE, 'read-split');
    this.reader.update(true);
    still.show({ apart: true });
    this.reader.update(false);
    root.setAttribute(STAGE, was);
  }

  /** The page was laid out with this email on show, or with none: the picture goes, but only once the email itself, where it is that one, stands there just so (giveWay.ts). */
  over(up: ThreadId | null): void {
    if (this.still.on && (up === null || up !== this.id || this.still.gives())) this.drop();
  }

  drop(): void {
    if (!this.still.on) return;
    this.still.drop();
    this.doc.getElementById(STYLE_ID)?.remove();
  }
}
