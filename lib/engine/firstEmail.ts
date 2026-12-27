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
 * - Its text is where the email has it. What stands above that may be nothing a
 *   copy can have (what would run or be loaded anew is left out): the picture
 *   has as much room there then.
 * - It ends where our list beside it ends. Gmail gives the part that scrolls its
 *   height by a script, and at that moment still for an email with the toolbar
 *   over it: its card was 48px less high than a moment later, and the buttons
 *   for a reply moved by that much as the picture went (live round 24, C3).
 * - Where it is not known how the tab looks, there is none: nobody could say in
 *   which place it belongs.
 */
import type { ThreadId } from '../core/types';
import { firstOf, HOST_ID, STAGE } from './column';
import { EmailStill, STILL_ID } from './emailStill';
import type { Env } from './env';
import { CARD, readerCss, scrollsIn, type ReaderFit } from './reader';

const STYLE_ID = 'tidings-first-email';
const AT = `html[${STAGE}] #${STILL_ID}`;
const CSS = `${AT}, ${AT} > * { visibility: visible !important; animation: none !important; }`;

/** No more than the line of Gmail's toolbar can be missing, px. */
const LINE = 60;

const topOf = (el: Element): number => el.getBoundingClientRect().top;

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
    if (first === 'email') return this.take();
    const root = doc.documentElement;
    const was = root.getAttribute(STAGE)!;
    root.setAttribute(STAGE, 'read-split');
    this.reader.update(true);
    this.take();
    this.tall();
    this.reader.update(false);
    root.setAttribute(STAGE, was);
  }

  private take(): void {
    this.still.show({ apart: true });
    const [its, to] = [CARD, '#' + STILL_ID].map((x) => this.doc.querySelector<HTMLElement>(`${x} div.a3s`));
    const by = its && to ? Math.round(topOf(its) - topOf(to)) : 0;
    if (by < 1) return;
    const room = this.doc.createElement('div');
    room.style.height = `${by}px`;
    to!.before(room);
  }

  /** The picture is as high as the card of our list. */
  private tall(): void {
    const [still, ours] = [STILL_ID, HOST_ID].map((id) => this.doc.getElementById(id));
    if (!still || !ours) return;
    const { bottom, height } = still.getBoundingClientRect();
    const by = Math.round(ours.getBoundingClientRect().bottom - bottom);
    if (by < 1 || by > LINE) return;
    still.style.setProperty('height', `${height + by}px`, 'important');
    const scrolls = scrollsIn(still);
    const its = parseFloat(scrolls?.style.height ?? '');
    if (its) scrolls!.style.height = `${its + by}px`;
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
