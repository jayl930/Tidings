/**
 * The panel of bundles, at the left of our list: Home first, then the
 * pinned bundles, then the others, each with its colour, its name
 * and how much is in it. It stands wide or folded to its rail, where every
 * bundle is a short line level with its row in the wide panel and only the one
 * on screen has its colour.
 *
 * It is drawn from the state it is handed, in one go, and says what was
 * clicked (PanelAsks). It never takes the browser's focus: whether the
 * keys are with it is part of the state (the keys are taken in
 * lib/screen/keys.ts), and a click on it leaves the keys where they are.
 *
 * Until it is known what the bundles are there is a row in grey for each
 * there was the last time, in the place of its row. The first frame of a
 * tab is drawn with the same parts (early.ts).
 */
import { sumOf, type BundleInfo } from '../core/panel';
import { INBOX, type ViewKey } from '../core/types';
import { Coverage, COVERAGE_CSS, type CoverageState } from './coverage';
import { arrange, el, HOUSE, icon, line, pin, plainChip, rootOf, setTheme } from './el';
import { KeysCard, KEYS_CSS, type KeysState } from './keysCard';
import { OldCard, OLD_CSS, type OldAsks, type OldState } from './oldCard';
import { dotsOf, More, MORE_CSS, type MoreAsks, type MoreState } from './more';
import { Moves } from './moves';
import { RailTip } from './railTip';
import { TOKENS } from './tokens';

export interface PanelState {
  /** The panel's entries, first to last. */
  bundles: readonly BundleInfo[];
  /** How much is in the whole inbox, for the words at the foot: it has no entry of its own. */
  inbox: { total: number; unread: number; part?: boolean };
  /** The key of the bundle on screen. One the panel does not list (the whole inbox), or null (a view of Gmail's own is on show): no entry is marked. */
  on: ViewKey | null;
  /** The keys are with the panel: the bundle on screen carries their mark. */
  focused: boolean;
  /** Folded to its rail. */
  rail: boolean;
  /** Gmail is in a dark theme. */
  dark: boolean;
  /** What is open at its foot: the menu, the sheet of keys, or nothing. */
  more: MoreState;
  /** The bundles are listed by the user's own settings. Until those are known they are by the defaults, and nothing moves as that is put right. */
  known: boolean;
  /** The inbox was read. Until then what the panel lists says nothing of what is in it. */
  read: boolean;
  /** Gmail's keyboard shortcuts are off: the card at the foot. Left out: nothing is said of them. */
  keys?: KeysState;
  /** The offer to archive old mail, and how far that is. */
  old?: OldState | null;
  /** It is not known yet which bundles there are: rows in grey stand for them. Null: it is. */
  grey?: Grey | null;
  /** The keys went on to one of those rows already, the so many-th (0: Home): it is lit, in the place of the bundle on screen. Null, or left out: they did not. */
  ahead?: number | null;
  /** What is counted is a part of the inbox. Null, or left out: it is all of it. */
  short?: CoverageState | null;
}

/** So many bundles there were the last time: pinned ones, and others. */
export type Grey = readonly [pinned: number, others: number];

/** A bundle's row: its element, what that was drawn from as one word, and the bundle as it was then. */
interface Row {
  el: HTMLElement;
  said: string;
  b: BundleInfo;
}

/** What the user asks of the panel with the mouse. */
export interface PanelAsks extends MoreAsks {
  /** A bundle was clicked. */
  pick(key: ViewKey): void;
  /** The button in the head: the panel is to fold to its rail, or to unfold. */
  fold(): void;
  /** The other one: a new message. */
  compose(): void;
  /** The pin on the row of a bundle: it is to be pinned, or unpinned. */
  pin(key: ViewKey): void;
  /** Its edge is dragged: the mouse stands `by` px right of where it took hold of it. Null: it let go. */
  drag(by: number | null): void;
  /** Gmail's keyboard shortcuts are to be turned on. */
  turnOn?(): void;
  /** What the card about old mail is asked. */
  old?: OldAsks;
}

/** The attribute that names the bundle of a row. */
export const KEY = 'data-key';

export const PANEL_CSS = `${TOKENS}
.panel {
  position: relative; height: 100%;
  display: grid; grid-template-rows: auto minmax(0, 1fr) auto;
  font: 14px/1.35 var(--font); color: var(--ink); background: transparent;
  -webkit-font-smoothing: antialiased;
}
.panel.snap, .panel.snap * { transition: none !important; }
.head { display: flex; align-items: center; gap: 2px; padding: 12px 8px 4px 20px; min-height: 52px; }
.rail .head { justify-content: center; padding: 12px 0 4px; }
.title { font-weight: 600; font-size: 15px; letter-spacing: -0.005em; color: var(--ink); flex: 1; }
button { font: inherit; color: inherit; cursor: pointer; }
.icon {
  width: 30px; height: 30px; border-radius: 50%; border: 0; background: none;
  display: grid; place-items: center; color: var(--ink-3); flex: none;
  transition: background var(--t) var(--ease), color var(--t) var(--ease);
}
.icon:hover { background: var(--bg-hover); color: var(--ink); }
.icon:focus-visible { outline: 2px solid var(--focus); outline-offset: 1px; }
.rail .title, .rail .compose, .rail .foot { display: none; }

.list {
  position: relative; overflow-y: auto; overflow-x: hidden; padding: 2px 10px 12px; outline: none;
  scrollbar-width: thin; scrollbar-color: var(--line) transparent;
}
.rail .list { padding: 2px 0 12px; }
/* Between Home, the pinned bundles and the rest; as tall on the rail, so the marks stay level with the wide rows. */
.sep { height: 1px; margin: 8px 12px; background: var(--line); }
.rail .sep { margin: 8px 22px; }

.bun {
  position: relative; display: flex; align-items: center; gap: 10px;
  height: 34px; padding: 0 10px; margin-bottom: 1px; border-radius: var(--r-m); cursor: pointer;
  transition: opacity var(--t) var(--ease);
}
.bun:hover { background: var(--bg-hover); transition: background var(--t) var(--ease), opacity var(--t) var(--ease); }
/* (At once, with the list beside it.) */
.bun.on { background: var(--bg-sel); transition: opacity var(--t) var(--ease); }
.focused .bun.cur { background: var(--bg-cur); }
.focused .bun.on.cur { background: var(--bg-sel-cur); }
.bun.done { opacity: 0.5; }
.bun.done .name { text-decoration: line-through; text-decoration-thickness: 1px; }
/* The row of a bundle that is gone fades where it stood, and takes no room (moves.ts). */
.bun.leaving { position: absolute; left: 10px; right: 10px; opacity: 0; pointer-events: none; transition: none; }
.rail .bun.leaving { left: 0; right: 0; }

.sq { width: 8px; height: 8px; border-radius: 2px; flex: none; background: var(--sw, var(--ink-3)); }
.home-ic { flex: none; color: var(--ink-2); margin: 0 -3px 0 -3px; }
.name { font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
/* New mail: a small blue dot in one column just left of the count, on every row. */
.new {
  position: absolute; right: 42px; top: 50%; margin-top: -3px;
  width: 6px; height: 6px; border-radius: 50%; background: var(--accent); pointer-events: none;
  transition: opacity var(--t) var(--ease);
}
/* It gives way to the pin. */
.bun:hover .new { opacity: 0; }
.fill { flex: 1; }
.pin {
  width: 20px; height: 20px; border-radius: 50%; border: 0; padding: 0; flex: none; background: transparent;
  display: grid; place-items: center; color: var(--ink-3); opacity: 0; margin-right: -4px;
  transition: opacity var(--t) var(--ease), color var(--t) var(--ease), background var(--t) var(--ease);
}
.pin svg { display: block; }
.bun:hover .pin { opacity: 1; }
.pin:hover { color: var(--ink); background: color-mix(in srgb, var(--ink) 9%, transparent); }
.pin.is { color: var(--ink-2); }
.c { font: 400 12.5px/1 var(--font-num); font-variant-numeric: tabular-nums; color: var(--ink-2); flex: none; }

/* A bundle that is not known yet: bars where its name and its count go, in the grey of Home's own (skeleton.ts). */
.bun.grey { --grey: #e1e5ea; --sw: var(--grey); pointer-events: none; }
:host([data-theme="dark"]) .bun.grey { --grey: #ffffff1f; }
.bar { height: 10px; width: 14px; border-radius: 5px; background: var(--grey); flex: none; }

/* Under the bundles: there is nothing left in any of them, or the inbox was not read yet. */
.words { margin: 24px 12px; color: var(--ink-2); font-size: 13px; }
.words p { margin: 0 0 10px; }
.words.zero { text-align: center; }
.zero b { display: block; color: var(--ink); font-size: 15px; font-weight: 600; margin-top: 10px; }
.zero p { margin: 2px 0 0; }
.zero-mark {
  width: 44px; height: 44px; margin: 0 auto; border-radius: 50%; display: grid; place-items: center;
  background: var(--ok-bg); color: var(--ok); animation: pop 320ms var(--ease);
}
@keyframes pop { from { transform: scale(0.6); opacity: 0; } }
.pillbtn { border: 1px solid var(--line); background: var(--bg); border-radius: 999px; padding: 6px 14px; font-weight: 500; font-size: 13px; }
.pillbtn:hover { background: var(--bg-hover); }

/* The rail: a mark per bundle, level with its wide row; only the one on screen in its colour. */
.rail .bun { justify-content: center; gap: 0; padding: 0; border-radius: 0; background: none; }
.rail .bun:hover, .rail .bun.on, .rail.focused .bun.cur, .rail.focused .bun.on.cur { background: none; }
.mark { position: relative; flex: none; }
.mark.dash { width: 12px; height: 2px; border-radius: 1px; background: color-mix(in srgb, var(--ink-3) 45%, var(--bg)); }
.mark.sq { width: 10px; height: 10px; border-radius: 3px; background: var(--sw, var(--ink-2)); }
.rail .bun:hover .mark.dash { background: var(--ink-2); }
.rail .home-ic { position: relative; margin: 0; color: var(--ink-3); }
.rail .bun.home.on .home-ic, .rail .bun.home:hover .home-ic { color: var(--ink); }
/* The keys' mark on the rail: a soft round fill behind the bundle's mark. */
.rail.focused .bun.cur::before {
  content: ""; position: absolute; left: 50%; top: 50%; width: 28px; height: 28px; margin: -14px 0 0 -14px;
  border-radius: 50%; background: var(--bg-cur);
}
.rail .bun.done .mark, .rail .bun.done .home-ic { opacity: 0.45; }

.foot {
  display: flex; align-items: center; gap: 2px; min-height: 40px;
  padding: 8px 12px 12px 20px; color: var(--ink-2); font-size: 12px;
}
.sum { white-space: nowrap; }

/* The edge that gives the panel its width: wholly inside it, for what stands beside the panel lies over anything that sticks out. */
.resize { position: absolute; top: 0; right: 0; width: 8px; height: 100%; cursor: col-resize; z-index: 2; }
.resize::after {
  content: ""; position: absolute; top: 0; bottom: 0; right: 0; width: 2px;
  background: var(--line); opacity: 0; transition: opacity var(--t) var(--ease);
}
.resize:hover::after, .resize:active::after { opacity: 1; }
.rail .resize { display: none; }
${COVERAGE_CSS}${KEYS_CSS}${OLD_CSS}${MORE_CSS}`;

/** What a row is drawn from, as one word: the row is drawn again only when it is another one. */
const says = (b: BundleInfo, on: boolean, cur: boolean, rail: boolean): string => JSON.stringify([rail, on, cur, b.kind, b.name, b.parent ?? '', b.total, b.unread, b.color, b.done, b.pinned, b.part]);

/** The pencil on the Compose button, as on Gmail's own (Material Symbols "edit", Apache 2.0). */
const PENCIL = 'M200-200h57l391-391-57-57-391 391v57Zm-80 80v-170l528-527q12-11 26.5-17t30.5-6q16 0 31 6t26 18l55 56q12 11 17.5 26t5.5 30q0 16-5.5 30.5T817-647L290-120H120Zm640-584-56-56 56 56Zm-141 85-28-29 57 57-29-28Z';

/** The button that folds the panel: an arrow to where the panel goes. */
const FOLD = 'M12 5l-5 5 5 5';
const UNFOLD = 'M8 5l5 5-5 5';

/** How much is in a bundle, as its row says it: nothing for Home with nothing on it, nor where only older mail can be in it, a tick for a bundle with nothing left. */
export const countOf = (b: BundleInfo): string => ((b.kind === 'home' || b.part) && !b.total ? '' : b.done ? '✓' : sumOf(b));

/** A bundle's whole name with what is in it, for the tooltip. */
export const tipOf = (b: BundleInfo): string => `${b.parent ? `${b.parent}/${b.name}` : b.name}${b.total ? `: ${sumOf(b)}${b.unread ? `, ${b.unread} unread` : ''}` : ''}`;

/** The row of a bundle as it stands in the panel. `on`: the bundle is on screen. `cur`: the keys are on it. */
export function drawBundle(row: HTMLElement, b: BundleInfo, on: boolean, cur: boolean, rail: boolean): void {
  const doc = row.ownerDocument;
  const first = b.kind === 'home';
  row.className = ['bun', b.kind, on && 'on', cur && 'cur', b.done && 'done', b.unread > 0 && 'unread'].filter(Boolean).join(' ');
  row.setAttribute('aria-selected', String(on));
  const color = b.color && !plainChip(b.color) ? b.color : '';
  if (rail) {
    // (Its name shows beside it: railTip.ts.)
    row.removeAttribute('title');
    row.setAttribute('aria-label', tipOf(b));
    if (first) return row.replaceChildren(icon(doc, 'home-ic', '0 0 16 16', 14, HOUSE));
    const mark = el(doc, 'span', on ? 'mark sq' : 'mark dash');
    if (on && color) mark.style.setProperty('--sw', color);
    return row.replaceChildren(mark);
  }
  row.title = tipOf(b);
  row.removeAttribute('aria-label');
  const kids: (Node | string)[] = [];
  if (first) kids.push(icon(doc, 'home-ic', '0 0 16 16', 14, HOUSE));
  else {
    const sq = el(doc, 'span', 'sq');
    if (color) sq.style.setProperty('--sw', color);
    kids.push(sq);
  }
  kids.push(el(doc, 'span', 'name', b.name));
  if (b.unread > 0 && !b.done) {
    const dot = el(doc, 'i', 'new');
    dot.setAttribute('aria-label', `${b.unread} unread`);
    kids.push(dot);
  }
  kids.push(el(doc, 'span', 'fill'));
  if (b.kind === 'label') {
    const button = el(doc, 'button', b.pinned ? 'pin is' : 'pin', pin(doc, 13, b.pinned));
    const does = b.pinned ? 'Unpin' : 'Pin';
    button.title = `${does} (p)`;
    button.setAttribute('aria-label', `${does} ${b.name}`);
    button.tabIndex = -1;
    kids.push(button);
  }
  kids.push(el(doc, 'span', 'c', countOf(b)));
  row.replaceChildren(...kids);
}

/**
 * The edge of the panel, to be dragged: from the mouse going down on it
 * until it goes up again, wherever on the page that is (the edge has the
 * pointer to itself, and its look with it), `drag` hears how far it went.
 */
function edge(doc: Document, drag: (by: number | null) => void): HTMLElement {
  const at = el(doc, 'div', 'resize');
  at.title = 'Drag to resize';
  at.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    // (No text is marked on the way, and the browser's focus stays where it is.)
    e.preventDefault();
    at.setPointerCapture(e.pointerId);
    const move = (m: PointerEvent): void => drag(m.clientX - e.clientX);
    const up = (): void => {
      at.removeEventListener('pointermove', move);
      for (const type of ['pointerup', 'pointercancel']) at.removeEventListener(type, up);
      drag(null);
    };
    at.addEventListener('pointermove', move);
    for (const type of ['pointerup', 'pointercancel']) at.addEventListener(type, up);
  });
  return at;
}

/** Nothing is left in any bundle. */
function zero(doc: Document): HTMLElement {
  const mark = el(doc, 'div', 'zero-mark', '✓');
  mark.setAttribute('aria-hidden', 'true');
  return el(doc, 'div', 'words zero', mark, el(doc, 'b', '', 'Inbox zero'), el(doc, 'p', '', 'Every bundle is clear.'));
}

/** The tab was opened on another view of Gmail's: the inbox is read when Gmail comes to it, and `go` sends it there. */
function unread(doc: Document, go: () => void): HTMLElement {
  const button = el(doc, 'button', 'pillbtn', 'Go to Inbox');
  button.addEventListener('click', go);
  return el(doc, 'div', 'words', el(doc, 'p', '', 'Open your inbox once so bundles can be built from it.'), button);
}

/** A thin line between two groups of bundles. */
function sep(doc: Document): HTMLElement {
  const at = el(doc, 'div', 'sep');
  at.setAttribute('role', 'separator');
  return at;
}

/** How long the names are of bundles that are not known yet, one after the other. */
const NAMES = ['46%', '38%', '52%', '34%', '44%', '40%'];

/** What stands under Home while it is not known which bundles there are. On the rail that is what stands there anyway: a mark for each. */
export function greyRows(doc: Document, grey: Grey, rail: boolean): HTMLElement[] {
  let n = 0;
  const row = (): HTMLElement => {
    const name = el(doc, 'span', 'bar');
    name.style.width = NAMES[n++ % NAMES.length]!;
    const at = rail ? el(doc, 'div', 'bun', el(doc, 'span', 'mark dash')) : el(doc, 'div', 'bun grey', el(doc, 'span', 'sq'), name, el(doc, 'span', 'fill'), el(doc, 'span', 'bar'));
    at.setAttribute('aria-hidden', 'true');
    return at;
  };
  return grey.flatMap((many) => (many > 0 ? [sep(doc), ...Array.from({ length: many }, row)] : []));
}

/** The parts of the panel that stand there whatever it lists: its head with the title and two buttons, the place of its bundles, its foot with what is to be said there and the three dots. */
export function panelParts(doc: Document) {
  const sum = el(doc, 'span', 'sum');
  const folder = el(doc, 'button', 'icon');
  const compose = el(doc, 'button', 'icon compose', icon(doc, '', '0 -960 960 960', 18, PENCIL));
  compose.title = 'Compose (c)';
  compose.setAttribute('aria-label', 'Compose');
  const list = el(doc, 'div', 'list');
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', 'Bundles');
  const dots = dotsOf(doc);
  const foot = el(doc, 'footer', 'foot', sum, dots);
  const aside = el(doc, 'aside', 'panel', el(doc, 'header', 'head', el(doc, 'span', 'title', 'Inbox'), compose, folder), list, foot);
  aside.setAttribute('aria-label', 'Bundles');
  return { aside, folder, compose, list, sum, dots };
}

/** The button that folds the panel says what it does now. */
export function foldAs(folder: HTMLElement, rail: boolean): void {
  const says = rail ? 'Expand panel' : 'Collapse panel';
  folder.title = `${says} (\\)`;
  folder.setAttribute('aria-label', says);
  folder.replaceChildren(line(folder.ownerDocument, '0 0 20 20', 18, rail ? UNFOLD : FOLD, 1.8));
}

export class Panel {
  private root: ShadowRoot;
  private aside: HTMLElement;
  private list: HTMLElement;
  private sum: HTMLElement;
  private folder: HTMLButtonElement;
  private more: More;
  private card: KeysCard;
  private old: OldCard | null;
  private coverage: Coverage;
  /** How the button that folds is drawn. */
  private folded: boolean | null = null;
  private rows = new Map<ViewKey, Row>();
  /** The rows of bundles that are gone: one that comes back while its row can still be seen has that row again. */
  private gone = new Map<ViewKey, Row>();
  private moves: Moves;
  /** The bundles it listed and which of them were pinned, when it was last drawn. Null: it had none to list yet. */
  private order: string | null = null;
  /** The name of the bundle the mouse rests on, beside the rail. */
  private tip: RailTip;
  private seps: HTMLElement[] = [];
  /** The rows in grey, and what they were drawn from. */
  private grey: { said: string; rows: HTMLElement[] } | null = null;
  /** What stands under the bundles in words: that nothing is left, or that the inbox was not read yet. It stays the same element while it says the same (it comes up with a motion). */
  private words: { el: HTMLElement; says: 'zero' | 'unread' } | null = null;
  /** The bundle that was on screen when the panel was last drawn. */
  private on: ViewKey | null = null;

  /** `host`: the element the panel is drawn in. */
  constructor(
    private host: HTMLElement,
    private asks: PanelAsks,
  ) {
    const doc = host.ownerDocument;
    this.root = rootOf(host, PANEL_CSS);
    this.tip = new RailTip(doc);
    const parts = panelParts(doc);
    this.sum = parts.sum;
    this.folder = parts.folder;
    this.folder.addEventListener('click', () => asks.fold());
    parts.compose.addEventListener('click', () => asks.compose());
    this.list = parts.list;
    this.moves = new Moves(this.list);
    this.aside = parts.aside;
    this.more = new More(this.aside, asks, parts.dots);
    this.coverage = new Coverage(this.list);
    this.card = new KeysCard(this.sum.parentElement!, () => asks.turnOn?.());
    this.old = asks.old ? new OldCard(this.sum.parentElement!, asks.old) : null;
    this.aside.append(edge(doc, (by) => asks.drag(by)));
    this.root.append(this.aside);
    this.list.addEventListener('click', (e) => {
      const at = e.target as Element | null;
      const key = at?.closest?.(`[${KEY}]`)?.getAttribute(KEY);
      this.tip.hide();
      if (key) asks[at!.closest('.pin') ? 'pin' : 'pick'](key as ViewKey);
    });
    // The mouse going down on a button would give it the browser's focus. (On a row it only takes the focus
    // out of a field that was typed in, as anywhere on a page: for a button that is done by hand.)
    this.aside.addEventListener('mousedown', (e) => {
      if (!(e.target as Element).closest('button')) return;
      e.preventDefault();
      const at = doc.activeElement as HTMLElement | null;
      if (at?.matches('input, textarea, [contenteditable="true"]')) at.blur();
    });
  }

  render(s: PanelState): void {
    const doc = this.host.ownerDocument;
    const turned = s.rail !== this.folded;
    setTheme(this.host, s.dark);
    const cls = `panel${s.rail ? ' rail' : ''}${s.focused ? ' focused' : ''}${turned ? ' snap' : ''}`;
    if (this.aside.className !== cls) this.aside.className = cls;
    if (turned) {
      this.folded = s.rail;
      this.tip.hide();
      this.moves.stop();
      foldAs(this.folder, s.rail);
    }
    // Things move for other bundles, or another order of them, alone: not when they are first drawn, and not when the
    // panel folds.
    const grey = s.grey ?? null;
    const bundles = grey ? s.bundles.filter((b) => b.kind === 'home') : s.bundles;
    const some = s.known && !grey && bundles.some((b) => b.total || b.kind !== 'home');
    const order = some ? bundles.map((b) => `${b.pinned ? '*' : ' '}${b.key}`).join('\n') : this.order === null ? null : '';
    const was = !turned && this.order !== null && order !== this.order ? this.moves.stand() : null;
    this.order = order;
    if (!this.moves.leaving.length) this.gone.clear();
    const wanted: HTMLElement[] = [];
    const listed = new Set<ViewKey>();
    let lines = 0;
    let prev: BundleInfo | undefined;
    for (const b of bundles) {
      // A thin line between Home, the pinned bundles and the rest.
      if (prev && ((b.kind === 'label' && b.pinned && prev.kind === 'home') || (!b.pinned && b.kind !== 'home' && prev.pinned))) {
        wanted.push((this.seps[lines++] ??= sep(doc)));
      }
      prev = b;
      listed.add(b.key);
      const row = this.rows.get(b.key) ?? this.make(b);
      row.b = b;
      const on = typeof s.ahead === 'number' ? s.ahead === 0 && b.kind === 'home' : b.key === s.on;
      const cur = on && s.focused;
      const say = says(b, on, cur, s.rail);
      if (row.said !== say) {
        drawBundle(row.el, b, on, cur, s.rail);
        row.said = say;
      }
      wanted.push(row.el);
    }
    for (const [key, row] of [...this.rows]) {
      if (listed.has(key)) continue;
      this.rows.delete(key);
      this.tip.hide(row.el);
      if (!was) continue;
      // It leaves as one with nothing left in it: its name struck through.
      drawBundle(row.el, { ...row.b, done: true }, false, false, s.rail);
      row.el.classList.add('leaving');
      this.gone.set(key, row);
      this.moves.leave(row.el, was, s.rail);
    }
    const said = JSON.stringify([grey, s.rail]);
    if (!grey) this.grey = null;
    else if (this.grey?.said !== said) this.grey = { said, rows: greyRows(doc, grey, s.rail) };
    if (this.grey) {
      wanted.push(...this.grey.rows);
      this.grey.rows
        .filter((r) => r.classList.contains('bun'))
        .forEach((r, i) => {
          r.classList.toggle('on', i + 1 === s.ahead);
          r.classList.toggle('cur', i + 1 === s.ahead && s.focused);
        });
    }
    const left = !!grey || !!s.inbox.part || bundles.some((b) => b.kind !== 'home' && !b.done);
    const say = s.rail || left ? null : s.read ? 'zero' : s.inbox.total ? null : 'unread';
    if (say !== (this.words?.says ?? null)) this.words = say && { el: say === 'zero' ? zero(doc) : unread(doc, () => this.asks.pick(INBOX)), says: say };
    arrange(this.list, [...this.moves.leaving, ...wanted, ...(this.words ? [this.words.el] : [])]);
    if (was) this.moves.run(was, s.rail);
    const { unread: fresh } = s.inbox;
    const total = sumOf(s.inbox);
    const sum = grey ? '' : fresh ? `${fresh} unread in ${total}` : `${total} in inbox`;
    if (this.sum.textContent !== sum) this.sum.textContent = sum;
    this.more.render(s.more);
    this.coverage.render(s.short ?? null);
    this.card.render(s.keys ?? null);
    this.old?.render(s.old ?? null);
    // The bundle that came on screen is brought into sight, by scrolling the panel's own list alone.
    if (s.on !== this.on) {
      this.on = s.on;
      const row = s.on === null ? undefined : this.rows.get(s.on)?.el;
      if (row) this.reveal(row);
    }
    // Folded or unfolded, everything has its new look in one step: the browser works it out here, while no colour may fade.
    if (turned && this.aside.offsetWidth >= 0) this.aside.classList.remove('snap');
  }

  /** The row of a bundle that has none yet. */
  private make(b: BundleInfo): Row {
    const left = this.gone.get(b.key);
    this.gone.delete(b.key);
    if (left?.el.isConnected) {
      this.moves.back(left.el);
      this.rows.set(b.key, left);
      left.said = '';
      return left;
    }
    const row: Row = { el: el(this.host.ownerDocument, 'div'), said: '', b };
    row.el.setAttribute(KEY, b.key);
    row.el.setAttribute('role', 'option');
    row.el.addEventListener('pointerenter', () => {
      if (this.folded) this.tip.show(row.el, row.b);
    });
    row.el.addEventListener('pointerleave', () => this.tip.hide(row.el));
    this.rows.set(b.key, row);
    return row;
  }

  /** (By where the row stands, not by where it shows: it may still be gliding there.) */
  private reveal(row: HTMLElement): void {
    const list = this.list;
    const top = row.offsetTop;
    const end = top + row.offsetHeight;
    if (top < list.scrollTop) list.scrollTop = top - 2;
    else if (end > list.scrollTop + list.clientHeight) list.scrollTop = end - list.clientHeight + 12;
  }

  /** Nothing of the panel stays in its element, or beside it. */
  stop(): void {
    this.tip.hide();
    this.more.stop();
    this.moves.stop();
    this.rows.clear();
    this.root.replaceChildren();
  }
}
