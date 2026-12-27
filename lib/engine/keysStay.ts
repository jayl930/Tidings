/**
 * The keys stay with our list in the first seconds of a tab, whatever Gmail's
 * page does with the browser's focus while it is still loading.
 *
 * On real Gmail (live 2026-12-27, round 26) a bundle was clicked 0.3 to 0.8s
 * after our panel was there. Its rows were there 24ms later, and every j was
 * lost until Gmail had come to that bundle behind our list, 2.3 and 6.5s after
 * the click. In a settled tab j worked 0.2s after it. In the stand-in for
 * Gmail's page nothing of ours holds such a key up, whatever Gmail is waited
 * for. What does lose them just like that is a focus that is somewhere else:
 * - in a frame of Google's inside the page (its chat, its side panel, what it
 *   loads its parts with): the page around a frame hears no key at all;
 * - in Gmail's search box, which a bundle is a search for: a letter is typed.
 * Which of them it was, was not looked at. Neither is what the user asked for,
 * and Gmail gives the focus to its list once that is in.
 *
 * So for START_MS, with our list on show, the page takes the focus back:
 * - from such a frame, where the user has done nothing on Gmail's part of the
 *   page yet and the mouse is not over it. (A press of the mouse in a frame is
 *   not heard out here, but the mouse has to be there for it.)
 * - from the search box, where the last thing the user did was with something
 *   of ours: a press of the mouse on our panel or our list, or a key our list
 *   took. With nothing done yet a caret in that box may well be typed at.
 * Never from anything else, never from a frame of somebody else's (another
 * extension opens its own by a key nobody hears of here), nor from a message that
 * is being written. And no more than MOST times until the user does something:
 * who asks for it again and again is to have it.
 */
import { HOST_ID, PANEL_ID, stageOf } from './column';
import type { Env } from './env';
import { isOurs } from './press';
import { inSearch } from './searchBox';

/** Gmail has come to its first lists by then. (The latest seen: 6.5s after a click in the third second.) */
export const START_MS = 20_000;
export const MOST = 5;

/** The keys that do nothing by themselves. */
const HELD = /^(Shift|Control|Alt|Meta|CapsLock)$/;
/** A message being written, or a window of Gmail's. */
const WINDOW = '.M9, [role="dialog"]';

/** A frame of Google's own. (One it writes itself has no address.) */
function googles(frame: HTMLIFrameElement): boolean {
  const src = frame.getAttribute('src') ?? '';
  if (!src || /^(about|javascript|blob):/.test(src)) return true;
  try {
    return /(^|\.)google\.com$/.test(new URL(src, frame.ownerDocument.baseURI).hostname);
  } catch {
    return false;
  }
}

/** Where the last thing was that the user did: with something of ours, on Gmail's part of the page, or nothing yet. */
type Hand = 'ours' | 'theirs' | null;

export class KeysStay {
  private hand: Hand = null;
  private times = 0;
  private stops: (() => void)[] = [];

  /** (Made before the keys of the screen, which let nobody after them hear of a key they take.) */
  constructor(private env: Env) {
    this.hear('keydown', (e) => this.did(e, 'ours'));
    for (const type of ['pointerdown', 'mousedown']) this.hear(type, (e) => this.did(e, (e.target as Element | null)?.closest?.(`#${HOST_ID}, #${PANEL_ID}`) ? 'ours' : 'theirs'));
    this.hear('focusin', (e) => this.field(e));
    // (The page around a frame hears of nothing but that it has lost the focus itself. Where to, it knows a moment later.)
    this.hear('blur', (e) => void (e.target === env.doc.defaultView && env.after(0, () => this.frame())));
    // (And it is over.)
    this.stops.push(env.after(START_MS, () => this.stop()));
  }

  /** To be called once those have their listener, and the tab is laid out: a key heard behind them is one that goes to Gmail. */
  begin(): void {
    this.hear('keydown', (e) => this.did(e, 'theirs'));
    this.frame();
  }

  stop(): void {
    for (const s of this.stops.splice(0)) s();
  }

  private hear(type: string, fn: (e: Event) => void): void {
    const win = this.env.doc.defaultView;
    win?.addEventListener(type, fn, true);
    this.stops.push(() => win?.removeEventListener(type, fn, true));
  }

  private did(e: Event, hand: Hand): void {
    if (isOurs(e) || HELD.test((e as KeyboardEvent).key ?? '')) return;
    this.hand = hand;
    this.times = 0;
  }

  /** Our list is on show, or about to be, and the focus is still to be taken back. */
  private get on(): boolean {
    return this.times < MOST && /^(boot|list)/.test(stageOf(this.env.doc) ?? '');
  }

  private field(e: Event): void {
    const at = e.target as HTMLElement | null;
    if (this.hand !== 'ours' || !inSearch(at) || !this.on) return;
    this.times++;
    // (Nobody came into it: neither Gmail, which would open its suggestions, nor our own that see to that box hear of it.)
    e.stopImmediatePropagation();
    at!.blur();
  }

  private frame(): void {
    const at = this.env.doc.activeElement as HTMLElement | null;
    if (at?.tagName !== 'IFRAME' || this.hand === 'theirs' || !this.on) return;
    if (!googles(at as HTMLIFrameElement) || at.closest(WINDOW) || at.matches(':hover')) return;
    this.times++;
    at.blur();
  }
}
