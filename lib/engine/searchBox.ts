/**
 * Gmail's search box while Gmail is somewhere behind our list (away.ts): it
 * shows what it showed before, and has the letters the user left in it.
 *
 * Gmail writes the words of a search into its box also when it was only
 * sent there by its address, and empties the box when it goes on to a list
 * that is none (live 2026-12-23). Sent to a conversation by its id and back
 * it empties it too: three letters that were typed there and not sent were
 * gone (live 2026-12-25). The user did none of that, so nothing of it is to
 * be seen:
 * - The words Gmail wrote are transparent, and what was there before is
 *   drawn over the input: Gmail's own hint, or the words the user had left
 *   in the box. It hangs on the element the input stands in, which has no
 *   height of its own (the input is absolute in it), so the input's place
 *   and height are measured. The button that empties the box, which Gmail
 *   shows while something is in it, goes by its place: its name is in the
 *   page's language.
 * - Once the user is in the box, it is the input itself that shows, with
 *   what was in it before. What they type from there on is what counts:
 *   where Gmail writes over it, it is put back in the same frame, or before
 *   the next key, with the caret where it was. (That Gmail writes while
 *   someone types there was not seen. It was not looked for either.)
 * - Gmail takes the box for what it wrote there itself until it hears that
 *   something was typed, and opens its suggestions as it hears that. So
 *   what is put back is not told at once. Gmail hears of it from the user's
 *   next letter, or just before they ask it for something there (they come
 *   into the box, press Enter or an arrow, or one of the buttons beside
 *   it), however much later that is.
 *
 * Gmail may write a moment after its address changed, and again when the
 * list is in. So the box is seen to for a while longer once Gmail is back.
 * Where the user takes Gmail somewhere else meanwhile, what Gmail writes is
 * right, and it is let go at once.
 *
 * From the user's first letter in it, or their click into it, until they leave
 * it, Gmail is sent nowhere behind our list (`isBusy`): whoever would send it
 * waits (peek.ts, away.ts), or gives up. A trip that is under way then ends as
 * it would, and leaves what they typed.
 *
 * And Gmail empties the box by itself for a way of the user's own. Four letters
 * typed soon after a click on its Inbox were gone half a second later, and the
 * caret with them (live round 24, seen once; that it was this is a guess). So
 * for a while after Gmail's address changed (WARY_MS) what they type is held
 * from its first letter on, as after a trip (`wary`), with the caret. Not
 * what Gmail had in the box before that: the words of a search they have left
 * are to go. And not once the address changes again, as when they send the
 * words off.
 */
import { holdCaret } from './caret';
import { cleanHash, type Where } from './dom';
import type { Env } from './env';
import { write } from './press';

/** Gmail is back on its inbox: for this long its box is still seen to. */
export const BOX_MS = 1_000;
/** So long after its address changed Gmail may still write into its box for that. (0.5s seen, once.) */
export const WARY_MS = 2_000;

/** On the page's root element while the box is held: whether it is to show words, or Gmail's hint. */
const HELD = 'data-tidings-search';
const STYLE_ID = 'tidings-search';
const BOX = 'input[name="q"]';
/** The caret is in Gmail's search box. */
export const inSearch = (at: Element | null): boolean => !!at?.matches(BOX);
const FORM = `form:has(${BOX})`;
const BY_ITSELF = `html[${HELD}] ${FORM}:not(:focus-within)`;

const CSS = `
${BY_ITSELF} ${BOX} { color: transparent !important; -webkit-text-fill-color: transparent !important; }
${BY_ITSELF} div:has(> ${BOX}) { position: relative; }
${BY_ITSELF} div:has(> ${BOX})::after {
  content: var(--tidings-search); position: absolute; pointer-events: none; white-space: pre; overflow: hidden;
  top: var(--tidings-search-top); left: var(--tidings-search-left); width: var(--tidings-search-width); height: var(--tidings-search-height);
  font: var(--tidings-search-font); letter-spacing: var(--tidings-search-spacing); line-height: var(--tidings-search-height); color: var(--tidings-search-colour);
}
html[${HELD}="empty"] ${FORM} > button:nth-last-of-type(2) { visibility: hidden !important; }
`;

/** The keys by which the user asks Gmail for something about the words in the box. (A letter tells it of them by itself.) */
const ASKS = new Set(['Enter', 'ArrowDown', 'ArrowUp']);

/** A text as CSS takes it between quotes. */
const quoted = (text: string): string => `"${text.replace(/[\\"]/g, '\\$&').replace(/\n/g, '\\a ')}"`;

type Direction = 'forward' | 'backward' | 'none';

/** What is selected in it. */
const selected = (input: HTMLInputElement): { from: number; to: number; way: Direction } => ({
  from: input.selectionStart ?? 0,
  to: input.selectionEnd ?? 0,
  way: input.selectionDirection ?? 'none',
});

/** The box as it is held. */
interface Held {
  input: HTMLInputElement;
  /** What is in it for the user, and what of that is selected. */
  text: string;
  from: number;
  to: number;
  way: Direction;
  /** Gmail is back: what it still has in its box of ours goes. */
  back: boolean;
  /** Has it looked at in every frame again. (Gmail can stand somewhere behind our list for minutes, ahead.ts: with nobody in the box there is nothing to look at.) */
  wake: () => void;
  /** Takes back the call that lets go of it. */
  end: (() => void) | null;
  stops: (() => void)[];
}

export class SearchBox {
  private held: Held | null = null;
  /** The words that were put back in it, for as long as Gmail does not know of them. */
  private untold: { input: HTMLInputElement; text: string } | null = null;
  /** Takes back what listens to the user in the box. */
  private deaf: (() => void) | null = null;
  /** What the style of the page's root element was told of what is drawn over the input, by name: it goes when the box is let go of. */
  private drawn = new Set<string>();
  /** Gmail's address at the last look, and since when. */
  private at: { is: string; since: number } | null = null;
  /** What the user types soon after that is held: lets go of the caret. */
  private wary: (() => void) | null = null;
  /** Takes back what listens to the first letter. */
  private hears: (() => void) | null = null;

  /** `entered`: the user came into the box while it is held. */
  constructor(
    private env: Env,
    private entered: () => void,
  ) {}

  /** The user is in the box, or in what belongs to it (Gmail's search options). */
  isBusy(): boolean {
    return !!this.env.doc.activeElement?.closest('form')?.querySelector(BOX);
  }

  /** Gmail is about to be sent somewhere behind our list: from now on the box shows what it shows now. */
  hold(): void {
    const { env } = this;
    this.calm();
    if (this.held) {
      this.held.end?.();
      this.held.end = null;
      this.held.back = false;
      return;
    }
    const all = [...env.doc.querySelectorAll<HTMLInputElement>(BOX)];
    const input = all.find((i) => i.offsetParent) ?? all[0];
    if (!input) return;
    const h: Held = (this.held = { input, text: input.value, ...selected(input), back: false, wake: () => {}, end: null, stops: [] });
    this.sheet();
    this.colour(h);
    this.draw(h);
    this.listen();
    // (Gmail makes its box smaller and words its hint another way some seconds after it has loaded, live 2026-12-16.)
    h.stops.push(env.sizes([input], () => this.draw(h)), env.attr(input, 'placeholder', () => this.draw(h)));
    this.follow(h);
  }

  /** Where Gmail is, at every look: the box is held until it is back on its inbox, or until the user has it somewhere else. */
  tend(w: Where): void {
    const is = cleanHash(this.env.hash());
    if (is !== this.at?.is) {
      this.at = { is, since: this.at ? this.env.now() : -Infinity };
      if (this.wary) this.drop();
      this.hear();
    }
    if (w.at === 'away') this.drop();
    else if (w.at !== 'behind') this.release();
  }

  /** Gmail is back on its inbox. `ms`: for so long its box is still seen to, at least. */
  release(ms = 0): void {
    const h = this.held;
    if (!h || h.end) return;
    h.back = true;
    h.wake();
    h.end = this.env.after(Math.max(BOX_MS, ms), () => {
      this.mend(h);
      this.drop();
    });
  }

  /** What Gmail writes into its box is right again: the user has taken Gmail somewhere else. */
  drop(): void {
    const h = this.held;
    this.calm();
    if (!h) return;
    this.held = null;
    h.end?.();
    for (const stop of h.stops) stop();
    const root = this.env.doc.documentElement;
    root.removeAttribute(HELD);
    for (const name of this.drawn) root.style.removeProperty(name);
    this.drawn.clear();
    if (!this.untold) this.unlisten();
  }

  stop(): void {
    this.drop();
    this.hears?.();
    this.hears = null;
    this.untold = null;
    this.unlisten();
    const { doc } = this.env;
    doc.getElementById(STYLE_ID)?.remove();
    const root = doc.documentElement;
    if (!root.style.length) root.removeAttribute('style');
  }

  // ---- inside ----

  /** The first letter typed soon after Gmail's address changed is heard, before Gmail hears it. */
  private hear(): void {
    if (this.hears) return;
    const { doc } = this.env;
    const typed = (e: Event): void => {
      if (this.held || !this.at || this.env.now() - this.at.since > WARY_MS || !(e.target as Element | null)?.matches?.(BOX)) return;
      this.hold();
      this.wary = holdCaret(this.env);
      this.release(this.at.since + WARY_MS - this.env.now());
    };
    doc.addEventListener('input', typed, true);
    this.hears = () => doc.removeEventListener('input', typed, true);
  }

  private calm(): void {
    this.wary?.();
    this.wary = null;
  }

  /** Looked at in every frame, just before it is painted. */
  private follow(h: Held): void {
    let stop: (() => void) | null = null;
    const look = (): void => {
      stop = null;
      if (this.held !== h) return;
      // (Nobody is in it, and Gmail is at the search: its words may stand there, out of sight.)
      if (!h.back && this.env.doc.activeElement !== h.input) return;
      this.mend(h);
      h.wake();
    };
    h.wake = () => void (stop ??= this.env.frame(look));
    h.wake();
    h.stops.push(() => stop?.());
  }

  /** The box holds what is the user's, whatever Gmail has written there. */
  private mend(h: Held): void {
    const { input, text } = h;
    if (input.value === text) {
      if (this.env.doc.activeElement === input) Object.assign(h, selected(input));
      return;
    }
    input.value = text;
    input.setSelectionRange(h.from, h.to, h.way);
    this.untold = { input, text };
  }

  /** Gmail hears what is in its box, where it does not know of it: it goes by the event that says that something was typed. */
  private tell(): void {
    const { untold } = this;
    this.untold = null;
    if (untold && untold.input.value === untold.text) write(untold.input, untold.text);
    if (!this.held) this.unlisten();
  }

  /** What the user does in the box is heard here before Gmail hears it. */
  private listen(): void {
    if (this.deaf) return;
    const { doc } = this.env;
    const mend = (): void => {
      if (this.held) this.mend(this.held);
    };
    const heard: Record<string, (e: Event) => void> = {
      focusin: () => {
        mend();
        this.held?.wake();
        this.tell();
        if (this.held) this.entered();
      },
      keydown: (e) => {
        mend();
        if (ASKS.has((e as KeyboardEvent).key)) this.tell();
      },
      beforeinput: mend,
      input: () => {
        this.untold = null;
        if (this.held) this.typed(this.held);
        else this.unlisten();
      },
    };
    const input = (): HTMLInputElement | undefined => (this.held ?? this.untold)?.input;
    const stops = Object.entries(heard).map(([type, fn]) => {
      const on = (e: Event): void => void (e.target === input() && fn(e));
      doc.addEventListener(type, on, true);
      return () => doc.removeEventListener(type, on, true);
    });
    // One of the buttons beside it is pressed.
    const beside = (e: Event): void => {
      const box = input();
      if (!box || e.target === box || !box.form?.contains(e.target as Node)) return;
      mend();
      this.tell();
    };
    // What came of that is what the user wants in it: one of them empties it.
    const pressed = (e: Event): void => {
      const h = this.held;
      if (h && e.target !== h.input && h.input.form?.contains(e.target as Node)) this.env.after(0, () => this.held === h && this.typed(h));
    };
    doc.addEventListener('pointerdown', beside, true);
    doc.addEventListener('click', pressed, true);
    this.deaf = () => {
      for (const stop of stops) stop();
      doc.removeEventListener('pointerdown', beside, true);
      doc.removeEventListener('click', pressed, true);
    };
  }

  private unlisten(): void {
    this.deaf?.();
    this.deaf = null;
  }

  private typed(h: Held): void {
    Object.assign(h, { text: h.input.value, ...selected(h.input) });
    this.draw(h);
  }

  private sheet(): void {
    const { doc } = this.env;
    if (doc.getElementById(STYLE_ID)) return;
    const st = doc.createElement('style');
    st.id = STYLE_ID;
    st.textContent = CSS;
    (doc.head ?? doc.documentElement).append(st);
  }

  private set(name: string, value: string): void {
    const { style } = this.env.doc.documentElement;
    this.drawn.add(name);
    if (style.getPropertyValue(name) !== value) style.setProperty(name, value);
  }

  /** The colour of what is drawn: read before the input's own is taken away. */
  private colour(h: Held): void {
    const view = this.env.doc.defaultView!;
    this.set('--tidings-search-colour', view.getComputedStyle(h.input, h.text ? null : '::placeholder').color);
  }

  /** What is to show is drawn where the input has it. */
  private draw(h: Held): void {
    const { input } = h;
    const { doc } = this.env;
    const box = input.parentElement;
    doc.documentElement.setAttribute(HELD, h.text ? 'words' : 'empty');
    this.set('--tidings-search', quoted(h.text || input.placeholder));
    if (!box || !doc.defaultView) return;
    const [at, from] = [input.getBoundingClientRect(), box.getBoundingClientRect()];
    const look = doc.defaultView.getComputedStyle(input);
    const px = (value: string): number => parseFloat(value) || 0;
    const [left, right] = [px(look.borderLeftWidth) + px(look.paddingLeft), px(look.borderRightWidth) + px(look.paddingRight)];
    this.set('--tidings-search-top', `${at.top - from.top - box.clientTop}px`);
    this.set('--tidings-search-left', `${at.left - from.left - box.clientLeft + left}px`);
    this.set('--tidings-search-width', `${Math.max(0, at.width - left - right)}px`);
    this.set('--tidings-search-height', `${at.height}px`);
    this.set('--tidings-search-font', look.font);
    this.set('--tidings-search-spacing', look.letterSpacing || 'normal');
  }
}
