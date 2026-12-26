/**
 * The label picker (the key l) as the rest of the screen has it: open it,
 * close it, ask whether it is open, stop it. It comes up over the list, is
 * about what is under the keys at that moment, and stays for one label
 * after the other until it is closed. What it is about and what a label
 * picked does: picking.ts. How it looks: lib/widgets/picker.ts. Look, words
 * and keys are those of the picker in the structure in use.
 *
 * Its keys: while it is open it is the only thing on the page. Every key is
 * its own, wherever the browser's focus is, and neither our list nor Gmail
 * hears of one. Up and down move, Enter adds or takes off and leaves the
 * text selected, so the next name typed takes its place, Esc closes. The
 * left arrow is "back", one step for each press: from a search to all the
 * labels, from there out of the picker. All else is for the box, and brings
 * the focus back to it.
 * - While a syllable is being put together (Korean) every key is the input
 *   method's: Enter ends the syllable, it does not pick.
 * - Held down, Enter, Esc and the left arrow do their work once. A key held
 *   down since before the picker opened (the l that opened it) types
 *   nothing.
 * - A key belongs to whoever heard it go down: what more comes of the Esc
 *   that closed the picker is not for the list, and the l that opened it
 *   goes up where it went down.
 *
 * The browser's focus is in the box for as long as it is open. Gmail moves it
 * by itself now and then (to a row, as it draws its list anew): a frame later
 * it is back in the box. And however the picker goes, the focus is where it was
 * before it came, wherever Gmail has put it meanwhile: an email in Gmail's
 * reader is scrolled by the keys only while the focus is in it. Nobody else
 * can have moved it: a press with the mouse anywhere else closes the picker
 * before the browser moves the focus for it.
 *
 * With the keys in the panel of bundles it is about the row the list's cursor
 * is on, or the ticked ones. No row is marked at that moment, so nobody could
 * see which mail gets the label: for as long as the picker is open the keys
 * count as the list's, the row is marked and is brought into sight. Then they
 * are the panel's again. (As in the structure in use, where the panel loses
 * its mark with the browser's focus and gets it back.)
 *
 * To be made before the keys of our list are installed (screen/keys.ts):
 * both listen at the window, and the first to listen is the first to hear.
 *
 * What it needs of others:
 * - Of the engine, the user's labels (LabelSource in picking.ts). It is
 *   asked to read them each time the picker opens, once the picker is on
 *   the page with the focus in its box. It goes through Gmail's own label
 *   menu for that, and to tell Gmail of a change: out of sight, with the
 *   focus left where it is. Gmail's notices are out of sight too while the
 *   picker is open. The one key the engine presses for it (Escape, in
 *   Gmail's menu) is no key of the user's, and passes.
 * - Of the screen, where to stand and how to look (PickerScreen).
 */
import type { Core } from '../core/core';
import { isOurs, keepFocus } from '../engine/press';
import { PICKER_W, PickerBox } from '../widgets/picker';
import { Picking, type LabelSource } from './picking';

/** A part of the window, px. */
export interface Area {
  left: number;
  top: number;
  width: number;
}

/** What the picker goes by of the screen it comes up over. */
export interface PickerScreen {
  /**
   * What it stands over: from the left of our list to the right of what
   * stands beside it, from the top of the toolbar over the list. Where an
   * email has the screen to itself, Gmail's main part, from under its toolbar.
   * Null: not known.
   */
  area(): Area | null;
  /** Gmail is in a dark theme. */
  dark(): boolean;
  /** Our list stands beside the email being read. */
  beside(): boolean;
  /** The row under the cursor of our list is brought into sight. */
  reveal(): void;
}

/** The id of the element the picker is drawn in. It is on the page only while the picker is open. */
export const PICKER_ID = 'tidings-picker';

/** The picker while it is open. */
interface Up {
  picking: Picking;
  box: PickerBox;
  host: HTMLElement;
  /** The browser's focus goes back where it was. */
  back: () => void;
  /** The keys were with the panel of bundles. */
  panel: boolean;
  left: number;
  top: number;
  stops: (() => void)[];
}

const take = (e: Event): void => {
  e.preventDefault();
  e.stopImmediatePropagation();
};

export class Picker {
  private up: Up | null = null;
  /** The keys that went down while it was open and are not up yet. */
  private held = new Set<string>();
  /** Closed with a label entered that may be among those still being read. */
  private waiting: Picking[] = [];
  private unlisten: () => void = () => {};

  constructor(
    private doc: Document,
    private core: Core,
    private gmail: LabelSource,
    private screen: PickerScreen,
  ) {
    gmail.onLabels = () => this.labelsRead();
    const win = doc.defaultView;
    if (!win) return;
    const down = (e: KeyboardEvent) => this.down(e);
    const after = (e: KeyboardEvent) => this.after(e);
    win.addEventListener('keydown', down, true);
    win.addEventListener('keypress', after, true);
    win.addEventListener('keyup', after, true);
    this.unlisten = () => {
      win.removeEventListener('keydown', down, true);
      win.removeEventListener('keypress', after, true);
      win.removeEventListener('keyup', after, true);
    };
  }

  get isOpen(): boolean {
    return this.up !== null;
  }

  /**
   * It opens for what is under the keys: the ticked rows, else the email
   * being read, else the cursor's row. False: there is nothing. Open
   * already, it stays as it is.
   */
  open(): boolean {
    if (this.up) return true;
    const { doc, core, screen } = this;
    const ids = core.targets();
    if (!ids.length) return false;
    const panel = core.view.zone === 'panel';
    if (panel) {
      core.zone('list');
      screen.reveal();
    }
    const picking = new Picking(core, this.gmail, ids, () => (screen.beside() ? 'next' : 'list'));
    doc.getElementById(PICKER_ID)?.remove();
    const back = keepFocus(doc);
    const host = doc.createElement('div');
    host.id = PICKER_ID;
    // (Whoever else listens for keys sees that they are a dialog's.)
    host.setAttribute('role', 'dialog');
    host.setAttribute('aria-label', 'Labels');
    doc.body.append(host);
    const box = new PickerBox(host, {
      typed: (text) => this.change(() => picking.type(text)),
      picked: (label) => this.change(() => (picking.pick(label), true)),
      pointed: (label) => this.change(() => picking.point(label)),
      away: () => this.close(),
    });
    // Whatever Gmail draws above the dim: a press there closes the picker too.
    const press = (e: Event) => {
      if (!e.composedPath().includes(host)) this.close();
    };
    const resize = () => {
      this.place();
      this.draw();
    };
    // The focus went somewhere else by itself. (Lent to Gmail for a step of the engine's, it is back long before the frame.)
    let frame = 0;
    const win = doc.defaultView;
    const strayed = () => {
      if (frame || !win) return;
      frame = win.requestAnimationFrame(() => {
        frame = 0;
        if (this.up?.box === box && !box.hasFocus) box.takeFocus();
      });
    };
    doc.addEventListener('focusin', strayed, true);
    doc.addEventListener('pointerdown', press, true);
    doc.defaultView?.addEventListener('resize', resize);
    this.up = {
      picking,
      box,
      host,
      back,
      panel,
      left: 0,
      top: 0,
      stops: [
        core.watch(() => (picking.over ? this.close() : this.draw())),
        () => doc.removeEventListener('pointerdown', press, true),
        () => doc.removeEventListener('focusin', strayed, true),
        () => doc.defaultView?.removeEventListener('resize', resize),
      ],
    };
    resize();
    box.takeFocus();
    this.gmail.quiet(true);
    this.gmail.readLabels(ids);
    return true;
  }

  /** It is gone at once, and what waited for that is done now (see picking.ts). */
  close(): void {
    const picking = this.remove();
    if (!picking) return;
    if (picking.waits) this.waiting.push(picking);
    picking.finish();
  }

  /** Nothing of it stays on the page, no key is taken any more, and nothing more is asked of the core. */
  stop(): void {
    this.remove();
    this.gmail.onLabels = null;
    this.unlisten();
  }

  private remove(): Picking | null {
    const o = this.up;
    if (!o) return null;
    this.up = null;
    for (const s of o.stops) s();
    o.box.stop();
    o.host.remove();
    o.back();
    this.gmail.quiet(false);
    // (An email that came up meanwhile has the keys.)
    const { zone, open, guest } = this.core.view;
    if (o.panel && zone === 'list' && open === null && guest === null) this.core.zone('panel');
    return o.picking;
  }

  // ---- what it shows ----

  /** Over the list, near its top, in the middle of its width: where the picker of the structure in use stands. */
  private place(): void {
    const area = this.screen.area();
    const width = area?.width ?? this.doc.defaultView?.innerWidth ?? 0;
    const at = { left: Math.round((area?.left ?? 0) + Math.max(16, (width - PICKER_W) / 2)), top: Math.round(area ? area.top + 56 : 120) };
    Object.assign(this.up!, at);
  }

  private draw(): void {
    if (!this.up) return;
    const { picking: p, box, left, top } = this.up;
    box.render({ about: p.about, from: p.from, several: p.ids.length > 1, text: p.text, rows: p.rows(), first: p.first, whole: p.whole, lit: p.lit, left, top, dark: this.screen.dark() });
  }

  /** `fn` changes something about the picker. True: a label was picked, and the text is selected for the next one. */
  private change(fn: () => unknown): void {
    const picked = fn() === true;
    this.draw();
    if (picked) this.up?.box.takeFocus(true);
  }

  private labelsRead(): void {
    for (const p of this.waiting.splice(0)) if (p.labelsRead()) p.finish();
    const o = this.up;
    if (o) this.change(() => o.picking.labelsRead());
  }

  // ---- its keys ----

  private down(e: KeyboardEvent): void {
    if (isOurs(e)) return;
    const ours = this.held.has(e.code);
    if (!this.up) {
      // The key that closed it is still held down.
      if (e.repeat && ours) take(e);
      else this.held.delete(e.code);
      return;
    }
    // Held down since before it opened.
    if (e.repeat && !ours) return take(e);
    this.held.add(e.code);
    e.stopImmediatePropagation();
    const { picking, box } = this.up;
    const inside = box.holds(e);
    if (!inside) box.takeFocus();
    if (e.isComposing || (!inside && (e.ctrlKey || e.metaKey || e.altKey))) return;
    switch (e.key) {
      case 'ArrowDown':
      case 'ArrowUp':
        e.preventDefault();
        return this.change(() => picking.move(e.key === 'ArrowDown' ? 1 : -1));
      case 'Enter':
        e.preventDefault();
        return e.repeat ? undefined : this.change(() => picking.enter());
      case 'Escape':
        e.preventDefault();
        return this.close();
      case 'ArrowLeft':
        e.preventDefault();
        if (e.repeat) return;
        return picking.text ? this.change(() => picking.type('')) : this.close();
      case 'Tab':
        return e.preventDefault();
    }
    // The box does the rest by itself. What was typed with the focus somewhere else is written into it.
    if (inside) return;
    e.preventDefault();
    const typed = e.key.length === 1 ? e.key : e.key === 'Backspace' ? null : undefined;
    if (typed !== undefined) this.change(() => picking.type(box.write(typed)));
  }

  /** What a key types, and its going up. */
  private after(e: KeyboardEvent): void {
    if (!this.held.has(e.code)) return;
    if (e.type === 'keyup') this.held.delete(e.code);
    e.stopImmediatePropagation();
    if (!this.up) e.preventDefault();
  }
}
