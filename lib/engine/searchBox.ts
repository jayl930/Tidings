/**
 * Gmail's search box while Gmail is at a search of ours, behind our list
 * (search.ts): it shows what it showed before.
 *
 * Gmail writes the words of a search into its box also when it was only
 * sent there by its address, and empties the box when it goes on to a list
 * that is none (live 2026-12-23). The user searched for nothing, so none of
 * that is to be seen:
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
 *
 * Gmail may write a moment after its address changed, and again when the
 * list is in. So the box is seen to for a while longer once Gmail is back.
 * Where the user takes Gmail somewhere else meanwhile, what Gmail writes is
 * right, and it is let go at once.
 */
import type { Env } from './env';
import { write } from './press';

/** Gmail is back from the search: for this long its box is still seen to. */
export const BOX_MS = 1_000;

/** On the page's root element while the box is held: whether it is to show words, or Gmail's hint. */
const HELD = 'data-tidings-search';
const STYLE_ID = 'tidings-search';
const BOX = 'input[name="q"]';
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

/** A text as CSS takes it between quotes. */
const quoted = (text: string): string => `"${text.replace(/[\\"]/g, '\\$&').replace(/\n/g, '\\a ')}"`;

/** The box as it is held. */
interface Held {
  input: HTMLInputElement;
  /** What is in it for the user, and what of that is selected. */
  text: string;
  from: number;
  to: number;
  /** Gmail is back: what it still has in its box of ours goes. */
  back: boolean;
  /** Takes back the call that lets go of it. */
  end: (() => void) | null;
  stops: (() => void)[];
}

export class SearchBox {
  private held: Held | null = null;
  /** What the style of the page's root element was told for the drawing: it goes when the box is let go of. */
  private told = new Set<string>();
  /** It is being put right just now: what is heard of it is not the user. */
  private mending = false;

  /** `entered`: the user came into the box while it is held. */
  constructor(
    private env: Env,
    private entered: () => void,
  ) {}

  /** The user is in the box, or in what belongs to it (Gmail's search options). */
  isBusy(): boolean {
    return !!this.env.doc.activeElement?.closest('form')?.querySelector(BOX);
  }

  /** Gmail is about to be sent to a search: from now on the box shows what it shows now. */
  hold(): void {
    const { env } = this;
    if (this.held) {
      this.held.end?.();
      this.held.end = null;
      this.held.back = false;
      return;
    }
    const all = [...env.doc.querySelectorAll<HTMLInputElement>(BOX)];
    const input = all.find((i) => i.offsetParent) ?? all[0];
    if (!input) return;
    const h: Held = (this.held = { input, text: input.value, from: input.selectionStart ?? 0, to: input.selectionEnd ?? 0, back: false, end: null, stops: [] });
    this.sheet();
    this.colour(h);
    this.draw(h);
    const heard: [type: string, fn: (e: Event) => void][] = [
      ['focusin', () => (this.mend(h), this.entered())],
      ['keydown', () => this.mend(h)],
      ['beforeinput', () => this.mend(h)],
      ['input', () => this.typed(h)],
    ];
    for (const [type, fn] of heard) {
      const on = (e: Event): void => void (e.target === input && !this.mending && fn(e));
      env.doc.addEventListener(type, on, true);
      h.stops.push(() => env.doc.removeEventListener(type, on, true));
    }
    // (Gmail makes its box smaller and words its hint another way some seconds after it has loaded, live 2026-12-16.)
    h.stops.push(env.sizes([input], () => this.draw(h)), env.attr(input, 'placeholder', () => this.draw(h)));
    this.follow(h);
  }

  /** Gmail is back on its inbox. */
  release(): void {
    const h = this.held;
    if (!h || h.end) return;
    h.back = true;
    h.end = this.env.after(BOX_MS, () => {
      this.mend(h);
      this.drop();
    });
  }

  /** What Gmail writes into its box is right again: the user has taken Gmail somewhere else. */
  drop(): void {
    const h = this.held;
    if (!h) return;
    this.held = null;
    h.end?.();
    for (const stop of h.stops) stop();
    const root = this.env.doc.documentElement;
    root.removeAttribute(HELD);
    for (const name of this.told) root.style.removeProperty(name);
    this.told.clear();
  }

  stop(): void {
    this.drop();
    this.env.doc.getElementById(STYLE_ID)?.remove();
  }

  // ---- inside ----

  /** Looked at in every frame, just before it is painted. */
  private follow(h: Held): void {
    let stop = (): void => {};
    const look = (): void => {
      if (this.held !== h) return;
      // (Nobody is in it, and Gmail is at the search: its words may stand there, out of sight.)
      if (h.back || this.env.doc.activeElement === h.input) this.mend(h);
      stop = this.env.frame(look);
    };
    stop = this.env.frame(look);
    h.stops.push(() => stop());
  }

  /** The box holds what is the user's, whatever Gmail has written there. */
  private mend(h: Held): void {
    const { input } = h;
    const inside = this.env.doc.activeElement === input;
    if (input.value === h.text) {
      if (inside) [h.from, h.to] = [input.selectionStart ?? 0, input.selectionEnd ?? 0];
      return;
    }
    this.mending = true;
    // (Gmail goes by the event that says that something was typed: with the user in the box it hears of it.)
    if (inside) write(input, h.text);
    else input.value = h.text;
    if (inside) input.setSelectionRange(h.from, h.to);
    this.mending = false;
  }

  private typed(h: Held): void {
    const { input } = h;
    Object.assign(h, { text: input.value, from: input.selectionStart ?? 0, to: input.selectionEnd ?? 0 });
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
    this.told.add(name);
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
