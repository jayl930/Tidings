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
 * - The buttons stand in a bar of their own at the top, as high as the header
 *   above our rows, and never move: not as the email is scrolled, nor from one
 *   email to the next. The email begins under it. (They stood over the email, on
 *   the line of its label chips, and went down with a long subject. So they were
 *   somewhere else with every email: the owner, 2026-12-29.) Whatever else the
 *   toolbar holds beside the buttons for the email is not shown, as it is not in
 *   the split layout.
 * - Gmail's own Back stands left of them, over the sender's picture, in a column of
 *   any width (a little further left in a narrow one): with the mouse there was no way back to the list (the owner's pick,
 *   2027-01-02). It does what the left arrow does (backButton.ts).
 * - Gmail's own three icons at the end of the subject's row (Expand, Print, In
 *   new window) stand at the right end of that bar. They are in what scrolls, but
 *   nothing between them and the box around that is positioned: placed by that box
 *   they do not scroll. Nothing around them may be moved by `transform` or
 *   `translate` for the same reason (`turningIn`).
 * - The subject has the whole width under it, two lines at most, and the label
 *   chips a line of their own under that. Gmail has the chips of the email a tab
 *   is opened on 0.7 to 1.1s after the email itself (live round 22): an email
 *   without any has the room of a line of them, and its text stays where it is.
 *
 * The style sheet does all that. Measured is where Gmail starts the email, and
 * whether the buttons fit in the bar, before the browser paints.
 *
 * In a column too narrow for all the buttons they stand closer (oneLine.ts),
 * then begin further left, and where that is not enough go on a second line. The
 * bar is higher by that line then, and the email begins as much further down: the
 * same for every email in a column that wide. The lines are 40px apart, for so high
 * is what Gmail has each button hear the mouse in: nearer, the lower one is pressed
 * for the one above it.
 */
import { inColumn, STAGE, THEME } from './column';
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
/** On Back in the picture of an email, which has none of Gmail's numbers (emailStill.ts). */
export const PICTURED_BACK = 'data-tidings-back';
/** Gmail's button in it that leads back to the list, and the same in the picture. */
export const BACK = `:is([act="19"], [${PICTURED_BACK}])`;
const SCROLLER = 'div.Tm';
/**
 * The part of Gmail's reader with the subject and its label chips. (It is not told by a `:has()`, for the rules
 * go on from it to what is inside: the browser styled some 3,000 elements of Gmail's page anew then at each line that was
 * added to a reply. e2e/v2-reply.mjs counts them.)
 */
const SUBJECT = '.ha';

/** The box of an email, with its subject and its messages, and in it Gmail's own icons at the end of the subject's row. */
const EMAIL = 'div.id';
const ICONS = 'div.bHJ';

/** How high the bar is with its buttons on one line, px: as the header above our rows. */
const BAR_HIGH = 60;
/** How high a button is, and the least from one line of them to the next. */
const BUTTON = 20;
const LINE = 40;
/** On the card: how high the bar is. */
const BAR_VAR = '--tidings-bar-high';
const HIGH = `var(${BAR_VAR}, ${BAR_HIGH}px)`;
/** Where the email starts in the split layout's pane, from the column's edge. */
const START = 72;
/** The room at the right of a subject and its chips, and what Gmail's own icons take at its right one: three of 36px, 14px from the edge and 12px from the last button. */
const PAD = 24;
const END = 14;
const OWN = 3 * 36 + END + 12;
/** The least width all the buttons take (oneLine.ts). */
const LEAST = 293;
/**
 * Where Back stands, from the column's left edge: its middle over that of the sender's picture, and in a narrow column as far in
 * as the last icon is at the other end. The other buttons begin 8px after it at the least.
 */
const BACK_AT = 28;
const BACK_LEAST = END;
const TO_NEXT = BUTTON + 8;
/** The 20px Gmail has over a subject go, and 2px more: the middle of its first line (28px) is 12px under the bar, where the middle of the buttons over our list is. */
const LESS = 22;
/** One line of chips, with the space Gmail has over it: kept without any, for they can come after the text. */
const CHIPS_LINE = 24;

/**
 * The rules for the reader beside our list. None of them holds at any other stage.
 * (The line under the bar is the end of its motion, not the bar's own: an email too short to be scrolled has no timeline, and no line.
 * The motion runs over the whole of the email and is at its end within a pixel: one that ran over the first pixel alone kept the line
 * when a scrolled email gave way to a short one, live 2027-01-01.)
 */
export const readerCss = (): string => `
@keyframes tidings-line { 0% { border-color: transparent; } 0.002%, 100% { border-color: #0000001f; } }
${R} > div.nH { position: relative; timeline-scope: --tidings-read; }
${R}:has(> ${STILLS}) { position: relative !important; }
${R} ${SCROLLER} { box-sizing: border-box !important; border-top: ${HIGH} solid #fff !important; scroll-timeline: --tidings-read block; overscroll-behavior-y: none; will-change: scroll-position; }
${R} div[role="main"]:has(h2.hP) { box-sizing: border-box; padding-left: var(--tidings-inset, 0px) !important; }
${R} ${BAR} { position: absolute !important; z-index: 1; top: 0; left: 0; right: 0; box-sizing: border-box !important; width: auto !important; height: ${HIGH} !important; min-height: 0 !important; margin: 0 !important; padding: ${(BAR_HIGH - BUTTON) / 2}px ${OWN}px 0 clamp(${BACK_LEAST + TO_NEXT}px, calc(100% - ${OWN + LEAST}px), ${START}px) !important; display: flex !important; align-items: flex-start; border-bottom: 1px solid transparent; animation: tidings-line linear forwards; animation-timeline: --tidings-read; }
${R} ${BAR} > * { flex: 1 1 0; min-width: 0; }
${R} ${BAR} .G-atb { width: auto !important; height: auto !important; min-height: 0 !important; margin: 0 !important; padding: 0 !important; border: 0 !important; background: none !important; box-shadow: none !important; }
${R} ${BAR} .G-atb > :not([gh="mtb"]):not(:has([gh="mtb"])) { display: none !important; }
${R} ${BAR} :is(.G-atb, .iH, .G-tF) { position: static !important; }
${R} ${BAR} .G-tF > .G-Ni:has(.T-I${BACK}) { position: absolute; top: ${(BAR_HIGH - BUTTON) / 2}px; left: clamp(${BACK_LEAST}px, calc(100% - ${OWN + LEAST + TO_NEXT}px), ${BACK_AT}px); margin: 0 !important; padding: 0 !important; }
${R} ${BAR} .G-tF > .G-Ni > .T-I${BACK} { margin: 0 !important; }
${R} ${BAR} .iH, ${R} ${BAR} .G-tF { padding-left: 0 !important; }
${R} ${BAR} .G-tF { display: flex; flex-wrap: wrap; row-gap: ${LINE - BUTTON}px; width: auto !important; margin-right: -${PAD}px !important; }
${R.replace('html', `html[${THEME}="dark"]`)} ${BAR} .G-tF > * { filter: brightness(0); }
${R} ${SCROLLER} ${ICONS} { position: absolute !important; z-index: 2; top: ${(BAR_HIGH - 40) / 2}px; right: ${END}px; margin: 0 !important; }
${R} ${SUBJECT} { display: flow-root; margin-top: -${LESS}px !important; }
${R} ${SUBJECT} > h2.hP { display: -webkit-box !important; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; margin-right: ${PAD}px !important; }
${R} ${SUBJECT} > h2.hP + * { display: flex !important; flex-wrap: wrap !important; min-height: ${CHIPS_LINE}px; margin-right: ${PAD}px !important; }
${R} ${SUBJECT} > h2.hP + * > * { flex-shrink: 0; max-width: 100%; box-sizing: border-box; }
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

/** `name` on `el` is `px`, written only when it is another. */
function setVar(el: HTMLElement, name: string, px: number): void {
  const v = `${Math.round(px * 100) / 100}px`;
  if (el.style.getPropertyValue(name) !== v) el.style.setProperty(name, v);
}

const varOf = (el: HTMLElement, name: string): number => parseFloat(el.style.getPropertyValue(name)) || 0;
/** The subject's line of the email Gmail's reader has up, which says which email it is. Asked of Gmail's column alone, as the card is. */
export const headingOf = (doc: Document): HTMLElement | null => inColumn(doc).querySelector<HTMLElement>(`div[role="main"] h2.hP`);
const subjectOf = (doc: Document): HTMLElement | null => headingOf(doc)?.parentElement ?? null;
/** That card on the page. */
export const cardOf = (doc: Document): HTMLElement | null => inColumn(doc).querySelector<HTMLElement>(CARD);
const inSight = (el: Element): boolean => el.getBoundingClientRect().width > 0;

/** What of Gmail's reader comes in when an email comes up beside our list (glide.ts): the box around what scrolls the email, and the bar over it. Those of its picture, where that is what is seen. */
export const emailParts = (doc: Document): HTMLElement[] => {
  const card = doc.getElementById(STILL_ID) ?? cardOf(doc);
  return [scrollsIn(card)?.parentElement, card?.querySelector<HTMLElement>(BAR)].filter((el) => !!el);
};

/** What of it moves when one email takes the place of another (emailMotion.ts). */
export const turningParts = (doc: Document): HTMLElement[] => {
  const card = [...inColumn(doc).querySelectorAll<HTMLElement>(CARD)].find((el) => scrollsIn(el));
  return card ? turningIn(card) : [];
};
/** The same in this card: all that is in the part that scrolls, but Gmail's own icons and the boxes they are in. */
export const turningIn = (card: HTMLElement): HTMLElement[] => {
  const all = scrollsIn(card)?.firstElementChild as HTMLElement | null | undefined;
  if (!all) return [];
  const parts: HTMLElement[] = [];
  for (let el = all.querySelector<HTMLElement>(ICONS); el && el !== all && !el.matches(EMAIL); el = el.parentElement) parts.push(...([...el.parentElement!.children] as HTMLElement[]).filter((x) => x !== el));
  return parts.length ? parts : [all];
};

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
export const scrollsIn = (card: HTMLElement | null): HTMLElement | null => card?.querySelector<HTMLElement>(SCROLLER) ?? null;

/** What scrolls the email Gmail's reader shows. None: it shows none. */
export const scrollerOf = (doc: Document): HTMLElement | null => subjectOf(doc)?.closest<HTMLElement>(SCROLLER) ?? null;

/**
 * `at` is in one of Gmail's scrollers, or is one: what is told of it may be of the email. Not so anything in our list,
 * which stands beside Gmail's column: for a wheel or a scroll there the page is not gone through at all. (It was asked
 * for an email's subject, twice each time, with no email up: 1.3 of the 1.5ms a turn of the wheel over a list of 500
 * rows cost, 2027-01-02.)
 */
export function inScroller(at: EventTarget | null): boolean {
  const node = at as Node | null;
  const from = node?.nodeType === 1 ? (node as Element) : (node?.parentElement ?? null);
  return !!from?.closest(SCROLLER);
}

/** What scrolls the email Gmail's reader shows, where `at` is in it or is it. None: it shows none, or `at` is somewhere else. */
export function scrollerAt(doc: Document, at: EventTarget | null): HTMLElement | null {
  if (!inScroller(at)) return null;
  const el = scrollerOf(doc);
  return el?.contains(at as Node) ? el : null;
}

/**
 * How far from its place the email shows at this moment, px: to the right
 * while it comes in with the page (glide.ts), and down or up while it takes
 * the place of another one (emailMotion.ts).
 */
export function shownOff(scroller: HTMLElement): { aside: number; down: number } {
  const view = scroller.ownerDocument.defaultView!;
  const by = (el: Element | null | undefined, part: number): number => (el && parseFloat(view.getComputedStyle(el).getPropertyValue('translate').split(' ')[part]!)) || 0;
  return { aside: by(scroller.parentElement, 0), down: by(turningIn(scroller.parentElement!)[0], 1) };
}

/** Where what is in sight of the email begins, px down the window: under the bar. */
export const edgeOf = (scroller: HTMLElement): number => scroller.getBoundingClientRect().top + scroller.clientTop;

/** Keeps the start of the email and the reader's buttons in their places for as long as the reader stands beside our list. */
export class ReaderFit {
  private on = false;
  /** The subject the places were last measured for. */
  private subject: HTMLElement | null = null;
  private unwatch: (() => void) | null = null;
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

  /** The sizes the places go by are watched: of what scrolls the email, of the buttons together, of the subject. */
  private watch(): void {
    const card = cardOf(this.doc);
    this.subject = subjectOf(this.doc);
    const els = [scrollsIn(card), card?.querySelector(`${BAR} .G-tF`), this.subject].filter((el): el is HTMLElement => !!el);
    this.unwatch?.();
    this.unwatch = this.env.sizes(els, () => {
      // One of them went: Gmail has put in the next email, or its buttons anew.
      if (els.some((el) => !el.isConnected)) this.watch();
      this.fit();
    });
  }

  private fit(): void {
    const { doc, subject } = this;
    const card = cardOf(doc);
    const h2 = subject?.querySelector<HTMLElement>(':scope > h2.hP');
    const scroller = subject?.closest<HTMLElement>(SCROLLER);
    if (!card || !h2 || !scroller) return;
    // Read as it is without what we add, and not where it shows while the email comes in.
    const own = h2.getBoundingClientRect().left - shownOff(scroller).aside + scroller.scrollLeft - card.getBoundingClientRect().left - varOf(card, INSET_VAR);
    setVar(card, INSET_VAR, Math.max(0, Math.round(START - own)));
    const bar = card.querySelector<HTMLElement>(BAR);
    const buttons = [...(bar?.querySelectorAll<HTMLElement>(`.T-I:not(${BACK})`) ?? [])].filter(inSight);
    if (!buttons.length) return;
    keepOneLine(bar!, buttons, card.clientWidth - OWN);
    const top = (b: HTMLElement): number => b.getBoundingClientRect().top;
    setVar(card, BAR_VAR, BAR_HIGH + Math.round(top(buttons[buttons.length - 1]!) - top(buttons[0]!)));
  }

  /** The reader is Gmail's own again: nothing is watched, and nothing of ours is left on it. */
  stop(): void {
    if (!this.on) return;
    this.on = false;
    this.unwatch?.();
    this.unwatch = null;
    for (const name of [INSET_VAR, BAR_VAR]) cardOf(this.doc)?.style.removeProperty(name);
    const bar = inColumn(this.doc).querySelector<HTMLElement>(`${CARD} ${BAR}`);
    if (bar) apartAgain(bar);
    this.subject = null;
  }
}
