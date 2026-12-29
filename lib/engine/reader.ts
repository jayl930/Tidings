/**
 * Gmail's reader beside our list, laid out as the reading pane of Gmail's split
 * layout is, which is the approved look. Everything known about Gmail's markup
 * for that is here.
 *
 * Gmail's reader is one made for the whole width: its toolbar stands across
 * the top, 48px high, with the email under it. In the pane of the split
 * layout nothing is above the email, and it starts 72px from the column's
 * edge. In the reader it was seen to start at 46px one time and at 72px
 * another (all measured live, 2026-12-24): how far in Gmail has it there is
 * not for us to know beforehand. So, beside our list:
 * - The email goes up to the top of the card, and in to 72px: by what is
 *   missing to that in this reader, by nothing when nothing is.
 * - The toolbar's buttons stand over the email, on the line of the band
 *   above our rows (its middle 72px down), and end where Gmail's own icons
 *   above the email end (Print, In new window). Back and whatever else the
 *   toolbar holds beside the buttons for the email are not shown, as they
 *   are not in the split layout.
 * - The label chips are on a line of their own under the subject, on the
 *   same line as the buttons. A long subject pushes both down. Chips that do
 *   not fit beside the buttons go under them.
 * - The buttons go up with the email as it is scrolled. The browser itself
 *   ties them to the scroller: moved by a script they came a frame late and
 *   shook against the email.
 *
 * The style sheet does what needs no measuring. Where Gmail starts the
 * email, how high the subject is and where Gmail's icons end is measured,
 * when an email comes up and when one of the sizes it goes by changes,
 * always before the browser paints: nothing is seen moving to its place.
 *
 * Gmail has the chips of the email a tab is opened on only 0.7 to 1.1s after
 * the email itself (live round 22), and all of it went down by 60px then, under
 * the eyes of whoever was reading. An email of the inbox always has a chip, so
 * the room for them is kept from the start (`awaits`): as much as the last
 * email with chips had below the line of the buttons, in this tab or in the
 * one before (`foot`). Where there was none it is one line of chips under the
 * buttons (FOOT): what the text went down by was 60 and 66px live, and is 62 with
 * that. The room stays for as long as that email is up, also where its chips
 * take less: the text never goes up either.
 *
 * In a column too narrow for all the buttons they stand closer (oneLine.ts),
 * and where that is not enough go on a second line.
 */
import { STAGE, THEME } from './column';
import { STILL_ID, STILLS } from './dom';
import type { Env } from './env';
import { apartAgain, keepOneLine, oneLineCss } from './oneLine';

const STYLE_ID = 'tidings-reader';
/** The still picture of an email over that card (emailStill.ts). */
export { STILL_ID };

const R = `html[${STAGE}="read-split"] div.nH.bkK`;
/** The card Gmail's reader stands on. */
export const CARD = 'div.nH.bkK > div.nH';
/** The bar with the buttons over the email. */
export const BAR = 'div.aeH';
const SCROLLER = 'div.Tm';
/** The part of Gmail's reader with the subject and its label chips. */
const SUBJECT = '.ha:has(> h2.hP)';
/** The buttons for the email: every group but the one with Back. */
const GROUPS = `${BAR} [gh="mtb"] .G-Ni:not(:has([act="19"]))`;

/** The middle of the buttons' line, from the card's top: the header (60), 2px, half an icon. */
const LINE = 72;
/** Where the email starts in the split layout's pane, from the column's edge. */
const START = 72;
/** Where the buttons end when Gmail shows no icons of its own above the email: from the card's right. */
const END = 32;
/** Room the buttons leave at the column's left edge, and chips on their own line at its right one. */
const PAD = 24;
/** Between a subject and the buttons under it, when it has no chips. */
const NO_CHIPS_GAP = 8;
/** Half a button, where none is there yet to be measured. */
const HALF = 10;
/** Between the last chip and the first button, and the least width the chips get. */
const CHIPS_GAP = 12;
const CHIPS_MIN_W = 80;
/** Between the buttons and the chips under them. */
const CHIPS_BELOW_GAP = 4;
/** One line of chips, with the space Gmail has over it. */
const CHIPS_LINE = 24;
/** So far below the middle of the buttons a head ends that has one line of chips under them. */
const FOOT = HALF + CHIPS_BELOW_GAP + CHIPS_LINE;

/** The rules for the reader beside our list. None of them holds at any other stage. */
export const readerCss = (): string => `
@keyframes tidings-acts { to { transform: translateY(-10000px); } }
${R} > div.nH { position: relative; timeline-scope: --tidings-read; }
${R}:has(> ${STILLS}) { position: relative !important; }
${R} ${SCROLLER} { scroll-timeline: --tidings-read block; overscroll-behavior-y: none; will-change: scroll-position; }
${R} div[role="main"]:has(h2.hP) { box-sizing: border-box; padding-left: var(--tidings-inset, 0px) !important; }
${R} ${BAR} { position: absolute !important; z-index: 1; top: var(--tidings-acts-top, ${LINE - 10}px); right: var(--tidings-acts-right, 12px); width: max-content !important; max-width: calc(100% - ${PAD}px - var(--tidings-acts-right, 12px)); height: auto !important; min-height: 0 !important; margin: 0 !important; padding: 0 !important; animation: tidings-acts linear both; animation-timeline: --tidings-read; animation-range: 0px 10000px; }
${R} ${BAR} .G-atb { width: auto !important; height: auto !important; min-height: 0 !important; margin: 0 !important; padding: 0 !important; border: 0 !important; background: none !important; box-shadow: none !important; }
${R} ${BAR} .G-atb > :not([gh="mtb"]):not(:has([gh="mtb"])), ${R} ${BAR} .G-Ni:has([act="19"]) { display: none !important; }
${R} ${BAR} .G-tF { display: flex; flex-wrap: wrap; justify-content: flex-end; width: auto !important; }
${R.replace('html', `html[${THEME}="dark"]`)} ${BAR} .G-tF { filter: brightness(0); }
${R} ${SUBJECT} { display: flow-root; }
${R} ${SUBJECT} { min-height: var(--tidings-chips-room, 0px); }
${R} ${SUBJECT} > h2.hP + *:has(.hN) { display: flex !important; flex-wrap: wrap !important; width: var(--tidings-chips-w, ${CHIPS_MIN_W}px); margin-right: calc(-1 * var(--tidings-chips-w, ${CHIPS_MIN_W}px)) !important; margin-top: var(--tidings-chips-dy, 0px) !important; }
${R} ${SUBJECT} > h2.hP + *:has(.hN) > * { flex-shrink: 0; max-width: var(--tidings-chips-line, none); box-sizing: border-box; }
${R} ${SUBJECT} > h2.hP + * .ahR > :has(.hN) { min-width: 0; }
${R} ${SUBJECT} > h2.hP + * .ahR > :has(.hO) { flex-shrink: 0; }
${R} ${SUBJECT} > h2.hP + * .hN { max-width: 100%; box-sizing: border-box; overflow: hidden; text-overflow: ellipsis; }
${R} .btDi4d { z-index: 2; }
${oneLineCss(`${R} ${BAR}`)}
`;

/** The style sheet for the reader is on the page (once). */
export function installReader(doc: Document): void {
  if (doc.getElementById(STYLE_ID)) return;
  const st = doc.createElement('style');
  st.id = STYLE_ID;
  st.textContent = readerCss();
  (doc.head ?? doc.documentElement).append(st);
}

export const removeReader = (doc: Document): void => doc.getElementById(STYLE_ID)?.remove();

/** On the card, which stays from one email to the next: what the email goes in by. */
const INSET_VAR = '--tidings-inset';
const ACTS_VARS = ['--tidings-acts-top', '--tidings-acts-right'];
const CHIPS_VARS = ['--tidings-chips-w', '--tidings-chips-line', '--tidings-chips-dy'];
const ROOM_VAR = '--tidings-chips-room';

/** `name` on `el` is `px`, written only when it is another. */
function setVar(el: HTMLElement, name: string, px: number): void {
  const v = `${Math.round(px * 100) / 100}px`;
  if (el.style.getPropertyValue(name) !== v) el.style.setProperty(name, v);
}

const varOf = (el: HTMLElement, name: string): number => parseFloat(el.style.getPropertyValue(name)) || 0;
const subjectOf = (doc: Document): HTMLElement | null => doc.querySelector<HTMLElement>(`div[role="main"] h2.hP`)?.parentElement ?? null;
const inSight = (el: Element): boolean => el.getBoundingClientRect().width > 0;

/**
 * How far the buttons stand below their own line, and the chips below
 * where Gmail has them (or, `below`, on a line under the buttons). `under`:
 * the middle of the line right under the subject. Both from the same top.
 */
export function lineUp(line: number, under: number, below: boolean): { drop: number; push: number } {
  return { drop: Math.max(0, Math.round(under - line)), push: below ? 0 : Math.max(0, line - under) };
}

/** What of Gmail's reader comes in when an email comes up beside our list (glide.ts): what scrolls the email, and the buttons over it. Those of its picture, where that is what is seen. */
export const emailParts = (doc: Document): HTMLElement[] => [SCROLLER, BAR].flatMap((part) => (doc.getElementById(STILL_ID)?.querySelector<HTMLElement>(part) ?? doc.querySelector<HTMLElement>(`${CARD} ${part}`)) ?? []);

/** What of it moves when one email takes the place of another (emailMotion.ts): what stands in the part that scrolls, and the buttons over it. */
export const turningParts = (doc: Document): HTMLElement[] => {
  const card = [...doc.querySelectorAll<HTMLElement>(CARD)].find((el) => el.querySelector(SCROLLER));
  return card ? turningIn(card) : [];
};
/** The same in this card. */
export const turningIn = (card: HTMLElement): HTMLElement[] =>
  [card.querySelector<HTMLElement>(SCROLLER)?.firstElementChild as HTMLElement | null | undefined, card.querySelector<HTMLElement>(BAR)].filter((el) => !!el);

/** The text of a message. */
const TEXT = 'div.a3s';

/** A message of an email, with its head. */
const MESSAGE = 'div.adn';
/**
 * There is nothing to come: a message with an attachment alone. Gmail hides the box of its text, and has the message laid out.
 * (Hidden it can be before that too, for a frame, with a text to come. Seen in real Gmail, 2026-12-29: the next email came up
 * 0.8 s after the key.)
 */
export const hasNone = (text: HTMLElement): boolean =>
  (text.closest(MESSAGE)?.getBoundingClientRect().height ?? 0) > 0 && text.ownerDocument.defaultView!.getComputedStyle(text).display === 'none';

/** This text of a message is laid out, or there is none to come. */
export const textHere = (text: HTMLElement): boolean => text.getClientRects().length > 0 || hasNone(text);
/** The email that is up is laid out with its text, or has none: it can be read. */
export const textUp = (doc: Document): boolean => turningParts(doc).some((part) => [...part.querySelectorAll<HTMLElement>(TEXT)].some(textHere));

/** What scrolls the email in this card. */
export const scrollsIn = (card: HTMLElement): HTMLElement | null => card.querySelector<HTMLElement>(SCROLLER);

/** What scrolls the email Gmail's reader shows. None: it shows none. */
export const scrollerOf = (doc: Document): HTMLElement | null => subjectOf(doc)?.closest<HTMLElement>(SCROLLER) ?? null;

/**
 * How far from its place the email shows at this moment, px: to the right
 * while it comes in with the page (glide.ts), and down or up while it takes
 * the place of another one (emailMotion.ts). The buttons as far, the card
 * they stand on not at all.
 */
export function shownOff(scroller: HTMLElement): { aside: number; down: number } {
  const view = scroller.ownerDocument.defaultView!;
  const by = (el: Element | null, part: number): number => (el && parseFloat(view.getComputedStyle(el).getPropertyValue('translate').split(' ')[part]!)) || 0;
  return { aside: by(scroller, 0), down: by(scroller.firstElementChild, 1) };
}

/** Keeps the reader's buttons and label chips in their places for as long as the reader stands beside our list. */
export class ReaderFit {
  private on = false;
  /** The subject the places were last measured for. */
  private subject: HTMLElement | null = null;
  private unwatch: (() => void) | null = null;
  /** What the last email with chips got: the next one starts with it while Gmail has no buttons up yet. */
  private last = new Map<string, string>();
  /** So far below the middle of the buttons the head of the last email with chips ended, px. Null: there was none, and it is not known from the tab before. */
  foot: number | null = null;
  /** The email whose chips are still to come: the one the tab was opened on. */
  awaits: string | null = null;
  /** The one that has that room. */
  private roomy: string | null = null;

  private doc: Document;

  constructor(private env: Pick<Env, 'doc' | 'sizes'>) {
    this.doc = env.doc;
  }

  /** The reader stands beside our list, or it does not. Called in the step that changes the stage, after it. */
  update(beside: boolean): void {
    if (!beside) return this.stop();
    if (this.on && this.subject === subjectOf(this.doc) && this.subject?.isConnected) return;
    this.on = true;
    this.watch();
    this.fit();
  }

  /** The sizes the places go by are watched: of what scrolls the email, of the buttons together, of the subject with its chips. */
  private watch(): void {
    const card = this.doc.querySelector<HTMLElement>(CARD);
    this.subject = subjectOf(this.doc);
    const els = [card?.querySelector(SCROLLER), card?.querySelector(BAR), this.subject].filter((el): el is HTMLElement => !!el);
    this.unwatch?.();
    this.unwatch = this.env.sizes(els, () => {
      // One of them went: Gmail has put in the next email, or its buttons anew.
      if (els.some((el) => !el.isConnected)) this.watch();
      this.fit();
    });
  }

  private fit(): void {
    const { doc, subject } = this;
    const card = doc.querySelector<HTMLElement>(CARD);
    const bar = card?.querySelector<HTMLElement>(BAR);
    const h2 = subject?.querySelector<HTMLElement>(':scope > h2.hP');
    const scroller = subject?.closest<HTMLElement>(SCROLLER);
    if (!card || !subject || !h2 || !scroller) return;
    const { aside, down } = shownOff(scroller);
    /** Where something of the email, or one of its buttons, stands: not where it shows while the email comes in. */
    const stands = (el: Element): Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom' | 'width' | 'height'> => {
      const { left, right, top, bottom, width, height } = el.getBoundingClientRect();
      return { left: left - aside, right: right - aside, top: top - down, bottom: bottom - down, width, height };
    };
    // Where the email starts comes first: everything else stands by it. Read as it is without what we add.
    const own = stands(h2).left + scroller.scrollLeft - card.getBoundingClientRect().left - varOf(card, INSET_VAR);
    setVar(card, INSET_VAR, Math.max(0, Math.round(START - own)));
    const chips = h2.nextElementSibling?.querySelector('.hN') ? (h2.nextElementSibling as HTMLElement) : null;
    const id = h2.getAttribute('data-thread-perm-id');
    if (chips) this.awaits = null;
    if (this.awaits !== null && id === this.awaits) this.keepRoom(card, subject, h2, stands);
    else if (this.roomy !== null && this.roomy !== id) {
      subject.style.removeProperty(ROOM_VAR);
      this.roomy = null;
    }
    if (!bar) return;
    const lead = [...doc.querySelectorAll<HTMLElement>(GROUPS)].find(inSight);
    const buttons = [...bar.querySelectorAll<HTMLElement>('.T-I')].filter(inSight);
    if (!lead || !buttons.length) {
      if (chips) for (const [name, v] of this.last) if (!subject.style.getPropertyValue(name)) subject.style.setProperty(name, v);
      return;
    }
    const cr = card.getBoundingClientRect();
    // Places in the email are taken as if it were not scrolled. Asked anew each time: where what stands above the part
    // in sight gets higher the browser scrolls by as much, in the middle of this too. (With the first answer kept, the
    // chips of an email that was scrolled before they came went up and down in every frame, for good.)
    const st = (): number => scroller.scrollTop;

    // The last button ends where the last of Gmail's own icons does (not one past the edge, in an email too wide).
    const ends = [...scroller.querySelectorAll<HTMLElement>('div[role="main"] [aria-label]')]
      .map((e) => [stands(e), stands(e.querySelector('svg, img') ?? e).right] as const)
      .filter(([r]) => r.width > 0 && r.top + st() < cr.top + 80 && r.right > cr.right - 120 && r.right <= cr.right + 1)
      .map(([, right]) => right);
    const end = ends.length ? Math.max(...ends) : cr.right - END;
    keepOneLine(bar, buttons, end - cr.left - PAD, () => {
      const tail = bar.getBoundingClientRect().right - buttons[buttons.length - 1]!.getBoundingClientRect().right;
      setVar(bar, ACTS_VARS[1]!, cr.right - end - tail);
    });

    // Read again: they stand where they end now.
    const ar = stands(lead);
    const br = stands(bar);
    const half = ar.height / 2;
    const line = cr.top + LINE;
    const bottom = stands(h2).bottom + st();
    let under = bottom + NO_CHIPS_GAP + half;
    let below = false;
    if (chips) {
      const at = stands(chips);
      const room = ar.left - at.left - CHIPS_GAP;
      const full = Math.max(CHIPS_MIN_W, cr.left + scroller.clientWidth - PAD - at.left);
      setVar(subject, '--tidings-chips-line', full);
      const kids = [...chips.children].filter(inSight);
      const wide = kids.reduce((w, c) => {
        const cs = doc.defaultView!.getComputedStyle(c);
        return w + c.getBoundingClientRect().width + (parseFloat(cs.marginLeft) || 0) + (parseFloat(cs.marginRight) || 0);
      }, 0);
      below = wide > room;
      setVar(subject, '--tidings-chips-w', below ? full : Math.max(CHIPS_MIN_W, room));
      const first = stands(kids[0] ?? chips);
      if (!below) under = first.top + st() - varOf(subject, '--tidings-chips-dy') + first.height / 2;
    }
    const { drop, push } = lineUp(line, under, below);
    setVar(bar, ACTS_VARS[0]!, LINE + drop - half - (ar.top - br.top));
    if (!chips) return;
    if (!below) setVar(subject, '--tidings-chips-dy', push);
    else {
      // Under the buttons, by what is still off: the chips' margin can merge with the subject's own, so one step
      // may fall short.
      const want = line + drop - half + br.bottom - ar.top + CHIPS_BELOW_GAP;
      for (let i = 0; i < 2; i++) {
        const off = want - (stands(chips).top + st());
        if (Math.abs(off) < 0.5) break;
        setVar(subject, '--tidings-chips-dy', Math.max(0, varOf(subject, '--tidings-chips-dy') + off));
      }
    }
    for (const name of CHIPS_VARS) this.last.set(name, subject.style.getPropertyValue(name));
    // (With the room kept for them the head ends where that does.)
    if (this.roomy === null) this.foot = Math.round(stands(subject).bottom + st() - line - drop);
  }

  /** The chips of this email are to come: its head is as high from now on as it will be with them. */
  private keepRoom(card: HTMLElement, subject: HTMLElement, h2: HTMLElement, stands: (el: Element) => { top: number; bottom: number }): void {
    this.roomy = this.awaits;
    // (All of it from the head's own top: how far the email is scrolled is nothing to it.)
    const { top } = stands(subject);
    const line = card.getBoundingClientRect().top + LINE - top - subject.closest<HTMLElement>(SCROLLER)!.scrollTop;
    const { drop } = lineUp(line, stands(h2).bottom + NO_CHIPS_GAP + HALF - top, false);
    setVar(subject, ROOM_VAR, Math.max(0, line + drop + (this.foot ?? FOOT)));
  }

  /** The reader is Gmail's own again: nothing is watched, and nothing of ours is left on it. */
  stop(): void {
    if (!this.on) return;
    this.on = false;
    this.unwatch?.();
    this.unwatch = null;
    this.doc.querySelector<HTMLElement>(CARD)?.style.removeProperty(INSET_VAR);
    const bar = this.doc.querySelector<HTMLElement>(`${CARD} ${BAR}`);
    for (const name of ACTS_VARS) bar?.style.removeProperty(name);
    if (bar) apartAgain(bar);
    for (const name of [...CHIPS_VARS, ROOM_VAR]) this.subject?.style.removeProperty(name);
    this.subject = this.roomy = null;
  }
}
