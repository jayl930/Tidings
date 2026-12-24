/**
 * The label picker: a light dim over the page, and on it a box with what is
 * typed, what it is about, the labels to pick from and a word on its keys.
 * It looks as the picker of the structure in use does (ui/labels), in the
 * same words.
 *
 * It is drawn from the state it is handed, and says what was typed, which
 * label was clicked or has the pointer on it, and that the dim was clicked.
 * What the keys do is decided in lib/screen/picker.ts. Only what a text box
 * does by itself with what is typed into it is left to the box: letters, a
 * syllable being put together (Korean), a paste.
 *
 * A row keeps its element for as long as the picker is up: drawn anew under
 * the pointer it would lose a click.
 *
 * It is the only thing we draw that has the browser's focus. When it goes,
 * whatever had the focus before gets it back: an email in Gmail's reader is
 * scrolled by the keys only while the focus is in it.
 */
import { arrange, el, icon, rootOf, setTheme } from './el';
import { TOKENS } from './tokens';

/** A label on all of the conversations, on none, or on some of them. */
export type Check = 'on' | 'off' | 'some';

/** One label as it is listed. */
export interface PickerRow {
  /** Its whole path (Projects/Atlas). */
  label: string;
  /** Its colour. Empty when it has none. */
  color: string;
  check: Check;
  /** Gmail has yet to make the change. */
  pending: boolean;
  /** Gmail did not make it. */
  failed: boolean;
}

export interface PickerState {
  /** What it is about, in words, and who that is from. Either may be empty. */
  about: string;
  from: string;
  /** It is about more than one conversation. */
  several: boolean;
  /** What stands in the box. */
  text: string;
  /** The labels, in the order they are listed. Null: none is known yet. */
  rows: readonly PickerRow[] | null;
  /** How many of the first rows are the conversations' own. Null: the rows are what a search found, one list. */
  first: number | null;
  /** All labels are known: a search that found none can say so. */
  whole: boolean;
  /** The row the keys are on. */
  lit: number;
  /** Where the box stands in the window, px. */
  left: number;
  top: number;
  /** Gmail is in a dark theme. */
  dark: boolean;
}

/** What the picker says. */
export interface PickerCalls {
  /** The box says something else now. */
  typed(text: string): void;
  /** A label was clicked. */
  picked(label: string): void;
  /** The pointer moved over the row of a label the keys are not on. */
  pointed(label: string): void;
  /** The dim was clicked. */
  away(): void;
}

/** The width of the box, px. */
export const PICKER_W = 460;

/** The attribute that names the label of a row. */
export const LABEL = 'data-label';

const CSS = `${TOKENS}
:host { display: block !important; }
.lp-wrap { position: fixed; inset: 0; z-index: 1000; pointer-events: none; }
/* A light dim over Gmail: the box is what you're in now. It takes the pointer, so a click beside the box never reaches the mail behind. */
.lp-scrim { position: fixed; inset: 0; pointer-events: auto; background: rgba(32, 33, 36, 0.12); animation: lp-fade 140ms var(--ease); }
:host([data-theme="dark"]) .lp-scrim { background: rgba(0, 0, 0, 0.32); }
@keyframes lp-fade { from { opacity: 0; } }
/* Gmail's popup surface: white card, its menu shadow, 16px corners like its dialogs. */
.lp {
  position: fixed; width: ${PICKER_W}px; pointer-events: auto;
  background: var(--bg); color: var(--ink); border-radius: var(--r-l);
  box-shadow: 0 4px 8px 3px rgba(60, 64, 67, 0.15), 0 1px 3px rgba(60, 64, 67, 0.3);
  font: 14px/1.35 var(--font); -webkit-font-smoothing: antialiased; overflow: hidden;
  transform-origin: 50% 0;
  animation: lp-in 140ms var(--ease);
}
@keyframes lp-in { from { opacity: 0; transform: translateY(-4px) scale(0.985); } }
.lp-h { display: flex; align-items: center; gap: 14px; height: 52px; padding: 0 20px; border-bottom: 1px solid var(--line); color: var(--ink-2); }
.lp-h input {
  flex: 1; min-width: 0; border: 0; outline: 0; background: transparent; padding: 0;
  font: 16px var(--font); color: var(--ink);
}
.lp-h input::placeholder { color: var(--ink-3); }
.lp-ctx { font-size: 12.5px; color: var(--ink-2); padding: 10px 20px 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.lp-ctx span { color: var(--ink-3); }
.lp-list { max-height: min(360px, calc(100vh - 260px)); overflow-y: auto; padding-bottom: 6px; overscroll-behavior: contain; }
.lp-sec { font-size: 12px; color: var(--ink-3); padding: 10px 20px 4px; }
.lp-i { display: flex; align-items: center; gap: 14px; height: 36px; padding: 0 20px; cursor: pointer; }
.lp-i.hi { background: var(--bg-sel); }
.lp-sq { width: 10px; height: 10px; border-radius: 2px; flex: none; background: var(--ink-3); opacity: 0.55; }
.lp-sq[style] { opacity: 1; }
.lp-n { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.lp-n b { font-weight: 600; }
.lp-p { color: var(--ink-3); }
.lp-chk { color: var(--accent); flex: none; transition: opacity var(--t) var(--ease); }
.lp-i.pending .lp-chk { opacity: 0.5; }
.lp-i.failed .lp-n { color: var(--bad); }
.lp-empty { padding: 14px 20px; color: var(--ink-3); }
.lp-loading { height: 36px; }
.lp-f { display: flex; gap: 18px; border-top: 1px solid var(--line); padding: 10px 20px; font-size: 12px; color: var(--ink-2); }
kbd {
  font: 500 11px/1 var(--font-num); border: 1px solid var(--line); border-radius: 4px;
  padding: 2px 5px; margin-right: 3px; background: var(--bg); color: var(--ink-2);
}
`;

/** A drawing of one line, 18px, in the colour of the text around it. */
function line(doc: Document, cls: string, width: number, d: string): SVGElement {
  const svg = icon(doc, cls, '0 0 24 24', 18, d);
  const path = svg.firstElementChild!;
  for (const [name, value] of Object.entries({ fill: 'none', stroke: 'currentColor', 'stroke-width': String(width), 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })) path.setAttribute(name, value);
  return svg;
}
const TAG = 'M3 6.5A1.5 1.5 0 0 1 4.5 5h11l5 7-5 7h-11A1.5 1.5 0 0 1 3 17.5z';
const MARKS = { on: 'M5 12.5l4.5 4.5L19 7.5', some: 'M6 12h12' };

/** `part` with the first place the text stands in it in bold. */
function found(doc: Document, part: string, text: string): (Node | string)[] {
  const i = text ? part.toLowerCase().indexOf(text.toLowerCase()) : -1;
  return i < 0 ? [part] : [part.slice(0, i), el(doc, 'b', '', part.slice(i, i + text.length)), part.slice(i + text.length)];
}

/** A label's name: the path before its last part stands quietly in front of it. */
function nameOf(doc: Document, label: string, text: string): (Node | string)[] {
  const cut = label.lastIndexOf('/') + 1;
  const leaf = found(doc, label.slice(cut), text);
  return cut ? [el(doc, 'span', 'lp-p', ...found(doc, label.slice(0, cut), text)), ...leaf] : leaf;
}

/** A row as it was last drawn. */
interface Drawn {
  el: HTMLElement;
  square: HTMLElement;
  name: HTMLElement;
  /** The text its name was last drawn for. */
  text: string | null;
  check: Check;
  mark: SVGElement | null;
}

export class PickerBox {
  private doc: Document;
  private root: ShadowRoot;
  private box: HTMLElement;
  private input: HTMLInputElement;
  private context: HTMLElement;
  private list: HTMLElement;
  private rows = new Map<string, Drawn>();
  private lit = 0;
  /** What had the browser's focus before the picker came up. */
  private before: Element | null;

  /** `host`: the element the picker is drawn in, on the page already. */
  constructor(
    private host: HTMLElement,
    calls: PickerCalls,
  ) {
    const doc = (this.doc = host.ownerDocument);
    this.before = doc.activeElement;
    this.root = rootOf(host, CSS);
    this.input = el(doc, 'input');
    this.input.placeholder = 'Add or remove labels';
    this.input.spellcheck = false;
    this.input.autocomplete = 'off';
    this.input.setAttribute('aria-label', 'Find a label');
    this.context = el(doc, 'div', 'lp-ctx');
    this.list = el(doc, 'div', 'lp-list');
    this.list.setAttribute('role', 'listbox');
    const word = (text: string, ...keys: string[]) => el(doc, 'span', '', ...keys.map((k) => el(doc, 'kbd', '', k)), ` ${text}`);
    const foot = el(doc, 'div', 'lp-f', word('move', '↑', '↓'), word('add / remove', 'Enter'), word('back', '←'), word('done', 'Esc'));
    this.box = el(doc, 'div', 'lp', el(doc, 'div', 'lp-h', line(doc, '', 2, TAG), this.input), this.list, foot);
    const scrim = el(doc, 'div', 'lp-scrim');
    this.root.append(el(doc, 'div', 'lp-wrap', scrim, this.box));

    const labelAt = (e: Event) => (e.target as Element | null)?.closest?.(`[${LABEL}]`)?.getAttribute(LABEL) ?? null;
    this.input.addEventListener('input', () => calls.typed(this.input.value));
    this.list.addEventListener('click', (e) => {
      const label = labelAt(e);
      if (label !== null) calls.picked(label);
    });
    this.list.addEventListener('pointermove', (e) => {
      const label = labelAt(e);
      if (label !== null && this.rows.get(label)?.el.getAttribute('aria-selected') !== 'true') calls.pointed(label);
    });
    scrim.addEventListener('click', () => calls.away());
  }

  render(s: PickerState): void {
    const { doc, list, input } = this;
    setTheme(this.host, s.dark);
    Object.assign(this.box.style, { left: `${s.left}px`, top: `${s.top}px` });
    // (Left alone while it says the same, so that no drawing touches a syllable being put together.)
    if (input.value !== s.text) input.value = s.text;

    this.context.replaceChildren(s.about, ...(s.from ? [el(doc, 'span', '', ` · ${s.from}`)] : []));
    if (!s.about && !s.from) this.context.remove();
    else if (!this.context.isConnected) list.before(this.context);

    const heading = (text: string) => el(doc, 'div', 'lp-sec', text);
    const rows = (s.rows ?? []).map((r, i) => this.row(r, i === s.lit, s.text));
    let wanted: HTMLElement[];
    if (!s.rows) wanted = [el(doc, 'div', 'lp-loading')];
    else if (s.first === null) wanted = rows.length || !s.whole ? rows : [el(doc, 'div', 'lp-empty', `No label named “${s.text}”`)];
    else {
      const [own, rest] = [rows.slice(0, s.first), rows.slice(s.first)];
      wanted = [
        ...(own.length ? [heading(`On this ${s.several ? 'selection' : 'conversation'}`)] : []),
        ...own,
        ...(rest.length ? [heading(own.length ? 'Add' : 'Labels')] : []),
        ...rest,
      ];
    }
    arrange(list, wanted);
    if (s.lit !== this.lit) {
      this.lit = s.lit;
      rows[s.lit]?.scrollIntoView({ block: 'nearest' });
    }
  }

  private row(r: PickerRow, lit: boolean, text: string): HTMLElement {
    const doc = this.doc;
    let d = this.rows.get(r.label);
    if (!d) {
      const square = el(doc, 'span', 'lp-sq');
      const name = el(doc, 'span', 'lp-n');
      d = { el: el(doc, 'div', '', square, name), square, name, text: null, check: 'off', mark: null };
      d.el.setAttribute(LABEL, r.label);
      d.el.setAttribute('role', 'option');
      this.rows.set(r.label, d);
    }
    d.el.className = ['lp-i', lit && 'hi', r.check !== 'off' && 'on', r.pending && 'pending', r.failed && 'failed'].filter(Boolean).join(' ');
    d.el.setAttribute('aria-selected', String(lit));
    d.el.setAttribute('aria-checked', { on: 'true', some: 'mixed', off: 'false' }[r.check]);
    d.el.title = r.failed ? 'Gmail didn’t take this change. Try again.' : r.label;
    // (Its own colour is written on the square; one without shows fainter, in the grey of the style sheet.)
    if (r.color) d.square.style.background = r.color;
    else d.square.removeAttribute('style');
    if (d.text !== text) {
      d.text = text;
      d.name.replaceChildren(...nameOf(doc, r.label, text));
    }
    // (The mark stays the same element while the change is on its way and when it is made: it comes to its full colour, it does not blink.)
    if (d.check !== r.check) {
      d.check = r.check;
      d.mark?.remove();
      d.mark = r.check === 'off' ? null : line(doc, 'lp-chk', 2.4, MARKS[r.check]);
      if (d.mark) d.el.append(d.mark);
    }
    return d.el;
  }

  // ---- the box and the browser's focus ----

  /** What happened there happened in the box. */
  holds(e: Event): boolean {
    return e.composedPath()[0] === this.input;
  }

  /** The browser's focus is in the box. `all`: its text is selected, so that what is typed next takes its place. */
  takeFocus(all = false): void {
    this.input.focus({ preventScroll: true });
    if (all) this.input.select();
  }

  /** The box as if `letter` had been typed into it, or the last one taken back (null): for a key that went somewhere else. */
  write(letter: string | null): string {
    const { input } = this;
    const [from, to] = [input.selectionStart ?? input.value.length, input.selectionEnd ?? input.value.length];
    input.setRangeText(letter ?? '', letter === null && from === to ? Math.max(0, from - 1) : from, to, 'end');
    return input.value;
  }

  /** Nothing of the picker stays in its element, and the browser's focus is where it was, unless someone else has taken it. */
  stop(): void {
    const ours = this.doc.activeElement === this.host;
    this.rows.clear();
    this.root.replaceChildren();
    if (ours && this.before?.isConnected) (this.before as HTMLElement).focus({ preventScroll: true });
  }
}
