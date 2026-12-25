/**
 * What opens at the foot of the panel: the menu behind its three dots
 * (Gmail's other views, whose place in Gmail's menu the panel hides, the
 * sheet of keys, the settings), and the sheet of keys. Both look and stand
 * as in the structure in use (ui/panel/panel.css).
 *
 * Neither takes the browser's focus. While one is open the keys are about
 * it (lib/screen/keyTable.ts), and the entry of the menu they are on is
 * part of what is drawn (`lit`), in the look it has under the mouse. A
 * press of the mouse anywhere else closes it.
 */
import { el, icon } from './el';

/** The entries of the menu, first to last. A line stands before the first that is not a view of Gmail's. */
export const MENU = [
  { id: 'sent', name: 'Sent', draws: 'M120-160v-640l760 320-760 320Zm80-120 474-200-474-200v140l240 60-240 60v140Zm0 0v-400 400Z' },
  { id: 'drafts', name: 'Drafts', draws: 'M240-80q-33 0-56.5-23.5T160-160v-640q0-33 23.5-56.5T240-880h320l240 240v480q0 33-23.5 56.5T720-80H240Zm280-520v-200H240v640h480v-440H520ZM240-800v200-200 640-640Z' },
  { id: 'spam', name: 'Spam', draws: 'M480-280q17 0 28.5-11.5T520-320q0-17-11.5-28.5T480-360q-17 0-28.5 11.5T440-320q0 17 11.5 28.5T480-280Zm-40-160h80v-240h-80v240ZM330-120 120-330v-300l210-210h300l210 210v300L630-120H330Zm34-80h232l164-164v-232L596-760H364L200-596v232l164 164Zm116-280Z' },
  { id: 'trash', name: 'Trash', draws: 'M280-120q-33 0-56.5-23.5T200-200v-520h-40v-80h200v-40h240v40h200v80h-40v520q0 33-23.5 56.5T680-120H280Zm400-600H280v520h400v-520ZM360-280h80v-360h-80v360Zm160 0h80v-360h-80v360ZM280-720v520-520Z' },
  { id: 'keys', name: 'Keyboard shortcuts', draws: 'M160-200q-33 0-56.5-23.5T80-280v-400q0-33 23.5-56.5T160-760h640q33 0 56.5 23.5T880-680v400q0 33-23.5 56.5T800-200H160Zm0-80h640v-400H160v400Zm160-40h320v-80H320v80ZM200-440h80v-80h-80v80Zm120 0h80v-80h-80v80Zm120 0h80v-80h-80v80Zm120 0h80v-80h-80v80Zm120 0h80v-80h-80v80ZM200-560h80v-80h-80v80Zm120 0h80v-80h-80v80Zm120 0h80v-80h-80v80Zm120 0h80v-80h-80v80Zm120 0h80v-80h-80v80ZM160-280v-400 400Z' },
  { id: 'settings', name: 'Settings', draws: 'm370-80-16-128q-13-5-24.5-12T307-235l-119 50L78-375l103-78q-1-7-1-13.5v-27q0-6.5 1-13.5L78-585l110-190 119 50q11-8 23-15t24-12l16-128h220l16 128q13 5 24.5 12t22.5 15l119-50 110 190-103 78q1 7 1 13.5v27q0 6.5-2 13.5l103 78-110 190-118-50q-11 8-23 15t-24 12L590-80H370Zm70-80h79l14-106q31-8 57.5-23.5T639-327l99 41 39-68-86-65q5-14 7-29.5t2-31.5q0-16-2-31.5t-7-29.5l86-65-39-68-99 42q-22-23-48.5-38.5T533-694l-13-106h-79l-14 106q-31 8-57.5 23.5T321-633l-99-41-39 68 86 64q-5 15-7 30t-2 32q0 16 2 31t7 30l-86 65 39 68 99-42q22 23 48.5 38.5T427-266l13 106Zm42-180q58 0 99-41t41-99q0-58-41-99t-99-41q-59 0-99.5 41T342-480q0 58 40.5 99t99.5 41Zm-2-140Z' },
] as const;
export type MenuId = (typeof MENU)[number]['id'];
/** The three dots (Material Symbols "more_horiz", Apache 2.0; the others are of the same set). */
const DOTS = 'M240-400q-33 0-56.5-23.5T160-480q0-33 23.5-56.5T240-560q33 0 56.5 23.5T320-480q0 33-23.5 56.5T240-400Zm240 0q-33 0-56.5-23.5T400-480q0-33 23.5-56.5T480-560q33 0 56.5 23.5T560-480q0 33-23.5 56.5T480-400Zm240 0q-33 0-56.5-23.5T640-480q0-33 23.5-56.5T720-560q33 0 56.5 23.5T800-480q0 33-23.5 56.5T720-400Z';

/** A row of the sheet: what some keys do, and the keys as they are named there. */
export interface SheetRow {
  what: string;
  keys: readonly string[];
}

export interface MoreState {
  open: 'menu' | 'sheet' | null;
  /** The entry of the menu the keys are on. Null: they were not used in it yet. */
  lit: MenuId | null;
  /** The entry of the view Gmail has on show. */
  on: MenuId | null;
  /** What the sheet says. */
  rows: readonly SheetRow[];
}

/** What the user asks of them, with the mouse or on a button that has the browser's focus. */
export interface MoreAsks {
  /** The three dots: the menu opens, or closes. `keyed`: they were pressed with a key, not with the mouse. */
  menu(keyed: boolean): void;
  /** An entry of the menu was clicked. */
  choose(id: MenuId): void;
  /** What is open closes. */
  close(): void;
}

export const MORE_CSS = `
.foot .dots { width: 28px; height: 28px; margin: -4px -4px -4px auto; }
.dots.open { background: var(--bg-hover); color: var(--ink); }
.menu {
  position: absolute; left: 12px; bottom: 46px; z-index: 3; min-width: 176px;
  background: var(--bg); border-radius: 12px; box-shadow: var(--shadow); padding: 6px;
  animation: rise 160ms var(--ease);
}
.mi {
  white-space: nowrap;
  display: flex; align-items: center; gap: 10px; width: 100%; height: 32px; padding: 0 10px;
  border: 0; border-radius: var(--r-m); background: none; text-align: left;
  color: var(--ink-2); font-size: 14px;
}
.mi svg { flex: none; margin: 0 -3px; }
.msep { height: 1px; background: var(--line); margin: 6px 4px; }
.mi:hover, .mi.lit { background: var(--bg-hover); color: var(--ink); outline: none; }
.mi.on { background: var(--bg-sel); color: var(--ink); }
/* (The keys have the look the label picker gives them there: its style sheet and the panel's are one.) */
kbd { font: 500 11px/1 var(--font-num); border: 1px solid var(--line); border-radius: 4px; padding: 2px 5px; margin-right: 3px; background: var(--bg); color: var(--ink-2); }
.sheet {
  position: absolute; left: 10px; right: 10px; bottom: 46px; z-index: 3;
  background: var(--bg); border-radius: var(--r-l); box-shadow: var(--shadow);
  padding: 14px 14px 10px; font-size: 12.5px;
  animation: rise 160ms var(--ease);
}
@keyframes rise { from { opacity: 0; transform: translateY(6px); } }
.sheet h2 { margin: 0 0 8px; font-size: 13.5px; font-weight: 600; }
.sheet dl { margin: 0; display: flex; flex-direction: column; gap: 7px; }
/* Keys too wide to leave a name 100px go under it, at the right. */
.sheet .kr { display: flex; flex-wrap: wrap; align-items: center; gap: 3px 10px; }
.sheet dt { color: var(--ink-2); flex: 1 1 100px; min-width: 100px; }
.sheet dd { margin: 0 0 0 auto; display: flex; gap: 3px; justify-content: flex-end; flex: none; }
.sheet .close { margin-top: 10px; font-size: 11.5px; color: var(--ink-3); }
`;

/** The button with the three dots, with nothing open. */
export function dotsOf(doc: Document): HTMLButtonElement {
  const dots = el(doc, 'button', 'icon dots', icon(doc, '', '0 -960 960 960', 18, DOTS));
  dots.title = 'More';
  dots.setAttribute('aria-label', 'More');
  dots.setAttribute('aria-haspopup', 'menu');
  dots.setAttribute('aria-expanded', 'false');
  return dots;
}

export class More {
  private doc: Document;
  /** The menu or the sheet, whichever is open, and what the sheet was drawn from. */
  private up: { el: HTMLElement; said: string } | null = null;
  private unlisten: (() => void) | null = null;

  /** `aside`: the panel, over whose foot they open. `dots`: the button in that foot. */
  constructor(
    private aside: HTMLElement,
    private asks: MoreAsks,
    private dots: HTMLButtonElement,
  ) {
    this.doc = aside.ownerDocument;
    // (A click the browser makes of a key counts no presses of the mouse.)
    this.dots.addEventListener('click', (e) => asks.menu(e.detail === 0));
  }

  render(s: MoreState): void {
    const menu = s.open === 'menu';
    this.dots.classList.toggle('open', menu);
    this.dots.setAttribute('aria-expanded', String(menu));
    // (What is open stays the same element while it is: it comes up with a motion.)
    const said = JSON.stringify([s.open, s.open === 'sheet' ? s.rows : null]);
    if (this.up?.said !== said) {
      this.up?.el.remove();
      this.up = s.open === null ? null : { el: menu ? this.menu() : this.sheet(s.rows), said };
      if (this.up) this.aside.append(this.up.el);
    }
    if (menu)
      MENU.forEach(({ id }, i) => {
        const item = this.up!.el.querySelectorAll('.mi')[i]!;
        item.classList.toggle('lit', id === s.lit);
        item.classList.toggle('on', id === s.on);
      });
    this.listen(s.open !== null);
  }

  private menu(): HTMLElement {
    const doc = this.doc;
    const kids: HTMLElement[] = [];
    for (const { id, name, draws } of MENU) {
      if (id === 'keys') {
        const line = el(doc, 'div', 'msep');
        line.setAttribute('role', 'separator');
        kids.push(line);
      }
      const item = el(doc, 'button', 'mi', icon(doc, '', '0 -960 960 960', 18, draws), name);
      item.setAttribute('role', 'menuitem');
      item.addEventListener('click', () => this.asks.choose(id));
      kids.push(item);
    }
    const menu = el(doc, 'div', 'menu', ...kids);
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', 'More');
    return menu;
  }

  private sheet(rows: readonly SheetRow[]): HTMLElement {
    const doc = this.doc;
    const row = (r: SheetRow): HTMLElement => el(doc, 'div', 'kr', el(doc, 'dt', '', r.what), el(doc, 'dd', '', ...r.keys.map((k) => el(doc, 'kbd', '', k))));
    const sheet = el(doc, 'div', 'sheet', el(doc, 'h2', '', 'Keyboard'), el(doc, 'dl', '', ...rows.map(row)), el(doc, 'div', 'close', 'Esc or ? closes'));
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-label', 'Keyboard shortcuts');
    sheet.addEventListener('click', () => this.asks.close());
    return sheet;
  }

  /** While something is open, a press of the mouse outside it closes it. (The dots are the menu's own: a click on them closes it.) */
  private listen(on: boolean): void {
    const win = this.doc.defaultView;
    if (on === !!this.unlisten || !win) return;
    if (!on) {
      this.unlisten!();
      this.unlisten = null;
      return;
    }
    const away = (e: Event): void => {
      const path = e.composedPath();
      const up = this.up;
      if (up && !path.includes(up.el) && !(path.includes(this.dots) && this.dots.classList.contains('open'))) this.asks.close();
    };
    win.addEventListener('pointerdown', away, true);
    this.unlisten = () => win.removeEventListener('pointerdown', away, true);
  }

  stop(): void {
    this.listen(false);
    this.up = null;
  }
}
