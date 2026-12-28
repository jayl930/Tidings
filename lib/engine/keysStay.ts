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
 * So for START_MS, with our list on show, the page takes the focus back from
 * those two, and from nothing else: not from a frame of somebody else's
 * (another extension opens its own by a key nobody hears of here), nor from a
 * message that is being written.
 *
 * But a caret the user has put there themselves is theirs. Taken from them, what
 * they type is lost, or worse: their letters are keys of our list, and e
 * archives. That is worse than a j that has to be pressed twice. So it is only
 * done where nobody but the page itself can have moved the focus:
 * - The user has done nothing on Gmail's part of the page since the tab
 *   started: no press of the mouse, a finger or a pen, no key that went on to
 *   Gmail (/ and Tab are such), nothing typed, dictated, put together from
 *   several keys or dropped there. One such thing, and it is over for good,
 *   also where they are with our list again after it: what they asked for (a
 *   chat, the search box) can take Gmail seconds to bring, and is still theirs.
 * - From the search box only right after something of ours: a press of the mouse
 *   on our panel or our list, or a key our list took. With nothing done yet a
 *   caret in that box may well be typed at.
 * - What is pressed in a frame is not heard out here. So none is touched that the
 *   mouse is over, or has been over, and none at all where the screen can be
 *   touched, or where the browser says that something was pressed in this tab
 *   and nobody here has heard of it. A frame that has the focus with the mouse
 *   on it is a press on Gmail's part: a chat that is clicked in one frame comes
 *   up in another.
 * - Only once each until the user does something: who comes to it again is to have it.
 *
 * What this cannot know: a caret that is put into the search box by no key and no
 * press, right after one on something of ours (a screen reader, an extension
 * that has keys of its own). It is taken once, and stays the second time.
 */
import { HOST_ID, PANEL_ID, stageOf } from './column';
import type { Env } from './env';
import { isOurs } from './press';
import { inSearch } from './searchBox';

/** Gmail has come to its first lists by then. (The latest seen: 6.5s after a click in the third second.) */
export const START_MS = 20_000;

/** The keys that do nothing by themselves. */
const HELD = /^(Shift|Control|Alt|Meta|CapsLock)$/;
/** A message being written, or a window of Gmail's. */
const WINDOW = '.M9, [role="dialog"]';

const isFrame = (at: Element | null): at is HTMLIFrameElement => at?.tagName === 'IFRAME';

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

export class KeysStay {
  /** The last thing the user did was with something of ours. */
  private ours = false;
  /** They have done something on Gmail's part of the page. */
  private theirs = false;
  /** The frames the mouse has been over. */
  private been = new WeakSet<Element>();
  /** What the focus was taken from since they last did something. */
  private taken = new Set<Element>();
  private stops: (() => void)[] = [];

  /** (Made before the keys of the screen, which let nobody after them hear of a key they take.) */
  constructor(private env: Env) {
    this.hear('keydown', (e) => this.did(e, true));
    for (const type of ['pointerdown', 'mousedown']) this.hear(type, (e) => this.did(e, !!(e.target as Element | null)?.closest?.(`#${HOST_ID}, #${PANEL_ID}`)));
    // (What is dictated has no key, and what is dropped has its press somewhere else.)
    for (const type of ['beforeinput', 'compositionstart', 'drop']) this.hear(type, (e) => this.did(e, false));
    this.hear('mouseover', (e) => void (isFrame(e.target as Element | null) && this.been.add(e.target as Element)));
    this.hear('focusin', (e) => this.field(e));
    // (The page around a frame hears of nothing but that it has lost the focus itself. Where to, it knows a moment later.)
    this.hear('blur', (e) => void (e.target === env.doc.defaultView && env.after(0, () => this.frame())));
    // (And it is over.)
    this.stops.push(env.after(START_MS, () => this.stop()));
  }

  /** To be called once those have their listener, and the tab is laid out: a key heard behind them is one that goes to Gmail. */
  begin(): void {
    this.hear('keydown', (e) => this.did(e, false));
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

  private did(e: Event, ours: boolean): void {
    if (isOurs(e) || HELD.test((e as KeyboardEvent).key ?? '')) return;
    this.ours = ours;
    if (!ours) this.theirs = true;
    this.taken.clear();
  }

  /** Our list is on show, or about to be, and the focus is still to be taken back from this. */
  private takes(at: Element): boolean {
    if (this.theirs || this.taken.has(at) || !/^(boot|list)/.test(stageOf(this.env.doc) ?? '')) return false;
    this.taken.add(at);
    return true;
  }

  private field(e: Event): void {
    const at = e.target as HTMLElement | null;
    if (!this.ours || !inSearch(at) || !this.takes(at!)) return;
    // (Nobody came into it: neither Gmail, which would open its suggestions, nor our own that see to that box hear of it.)
    e.stopImmediatePropagation();
    at!.blur();
  }

  private frame(): void {
    const at = this.env.doc.activeElement as HTMLElement | null;
    if (!isFrame(at)) return;
    if (at.matches(':hover') || this.been.has(at)) this.theirs = true;
    if (this.unheard || !googles(at) || at.closest(WINDOW) || !this.takes(at)) return;
    at.blur();
  }

  /** Something may have been pressed in a frame, and nobody out here has heard of it. */
  private get unheard(): boolean {
    const { navigator } = this.env.doc.defaultView!;
    return navigator.maxTouchPoints > 0 || (!this.ours && !!navigator.userActivation?.hasBeenActive);
  }
}
