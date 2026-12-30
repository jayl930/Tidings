/**
 * Gmail's menu for a right click on a row of its list, on the page made for
 * tests (page.ts has the rest of that page).
 *
 * Seen on real Gmail (2026-12-25; the icons 2026-12-18): the right click ticks
 * the row, and 20ms later the menu is up, right under body, 354 by 512, with
 * the focus on it, its left edge at the pointer, upwards where there is no room
 * below. The tick stays when it is closed with Escape. It is for the ticked
 * rows. Its entries have no number: Archive has the icon .aDD, Delete .aDF,
 * Mute .aDE.s1. Move to and Label as (div.J-Ph) open another menu beside it,
 * which is of the make of the toolbar's own (.aX2, .aX1; 2026-12-18): a label
 * is put on at once by its name, and by its box only with Apply (2026-12-30,
 * for one row and for two). An entry that does not apply is there and hidden.
 *
 * Not looked up, and made here so that a mistake of ours would show: a row
 * that is not ticked is ticked beside those that are; an entry does what it
 * does to the rows that are ticked as it is picked; Snooze brings the menu of
 * the toolbar's Snooze, at the place that has there; the menu goes by the place
 * the event of the right click names. What takes the user somewhere else
 * (Reply, Find emails from, Open in new window) does nothing here but be
 * written down.
 */
import type { Op, ThreadId } from '../core/types';
import { isShut, open, shut } from './shut';

/** What this needs of the page. */
export interface RowMenuPage {
  readonly doc: Document;
  after(ms: number, fn: () => void): void;
  between(lo: number, hi: number): number;
  /** The rows that are ticked at this moment, and whether each is unread. */
  ticked(): { id: ThreadId; unread: boolean }[];
  /** The user's labels, and the categories. */
  labels(): readonly string[];
  /** Whether a conversation has a label. */
  has(id: ThreadId, label: string): boolean;
  /** Gmail makes this change to the ticked rows, for the user. */
  does(op: Op): void;
  /** They are muted, moved there, or added to Tasks. */
  mutes(): void;
  move(to: string): void;
  tasks(): void;
  /** The menu's style is another one: whoever follows it is told. */
  restyled(el: Element, was: string | null): void;
  /** Snooze's own menu opens for them. */
  snooze(): void;
}

type Entry = [what: string, icon: string, words: string];
const LINE = null;
const ENTRIES: (Entry | null)[] = [
  ['reply', 'BS', 'Reply'],
  ['replyAll', 'BT', 'Reply all'],
  ['forward', 'BU', 'Forward'],
  ['attach', 'BV', 'Forward as attachment'],
  LINE,
  ['archive', 'aDD', 'Archive'],
  ['trash', 'aDF', 'Delete'],
  ['read', 'iA7v7d', 'Mark as read'],
  ['unread', 'iA7v7d', 'Mark as unread'],
  ['snooze', 'aDS', 'Snooze'],
  ['tasks', 'aDT', 'Add to Tasks'],
  LINE,
  ['move', 'aDJ', 'Move to'],
  ['label', 'aDK', 'Label as'],
  ['mute', 's1', 'Mute'],
  LINE,
  ['find', 'aDQ', 'Find emails from …'],
  LINE,
  ['window', 'aDW', 'Open in new window'],
];
const SIZE = { width: 354, height: 512 };

export class RowMenu {
  private el: HTMLElement | null = null;
  /** What opened beside it. */
  private beside: HTMLElement | null = null;
  private turn = 0;
  /** What was picked that leads somewhere else. */
  readonly elsewhere: string[] = [];

  constructor(private page: RowMenuPage) {
    page.doc.addEventListener('mousedown', (e) => {
      const at = e.target as Element | null;
      if (this.up && !this.el!.contains(at) && !this.beside?.contains(at)) this.shut();
    });
  }

  get up(): boolean {
    return !!this.el && !isShut(this.el);
  }

  /** A row was right-clicked at this point, and is ticked by now. */
  press(x: number, y: number): void {
    this.shut();
    const me = ++this.turn;
    this.page.after(this.page.between(15, 25), () => {
      if (me !== this.turn) return;
      const { doc } = this.page;
      const el = (this.el ??= this.make());
      const room = doc.defaultView!.innerHeight;
      const was = el.getAttribute('style');
      const top = y + SIZE.height <= room ? y : Math.max(0, y - SIZE.height);
      el.style.left = `${Math.min(x, doc.defaultView!.innerWidth - SIZE.width)}px`;
      el.style.top = `${top}px`;
      const unread = this.page.ticked().some((r) => r.unread);
      for (const [what, on] of [['read', unread], ['unread', !unread]] as const) {
        const item = el.querySelector<HTMLElement>(`[data-what="${what}"]`)!;
        item.classList.toggle('J-N-JE', !on);
        item.style.display = on ? '' : 'none';
        if (on) item.removeAttribute('aria-disabled');
        else item.setAttribute('aria-disabled', 'true');
      }
      this.light(null);
      open(el, doc.body);
      this.page.restyled(el, was);
      el.focus();
    });
  }

  shut(): void {
    this.turn++;
    const { doc } = this.page;
    const has = doc.activeElement as HTMLElement | null;
    if (this.el?.contains(has) || this.beside?.contains(has)) has!.blur();
    this.beside?.remove();
    this.beside = null;
    if (!this.el) return;
    const was = this.el.getAttribute('style');
    shut(this.el);
    if (was !== this.el.getAttribute('style')) this.page.restyled(this.el, was);
  }

  /** Gmail goes somewhere else: its menus close. */
  leave(): void {
    if (this.el) this.shut();
  }

  private items(): HTMLElement[] {
    return [...this.el!.querySelectorAll<HTMLElement>('.J-N')].filter((it) => it.getAttribute('aria-disabled') !== 'true');
  }

  private light(item: Element | null): void {
    for (const it of this.items()) it.classList.toggle('J-N-JT', it === item);
  }

  private pick(item: HTMLElement): void {
    const { page } = this;
    const what = item.getAttribute('data-what')!;
    if (what === 'move' || what === 'label') return this.open(what, item);
    this.shut();
    if (what === 'archive' || what === 'trash') page.does({ type: what });
    else if (what === 'read' || what === 'unread') page.does({ type: 'read', on: what === 'read' });
    else if (what === 'snooze') page.snooze();
    else if (what === 'tasks') page.tasks();
    else if (what === 'mute') page.mutes();
    else this.elsewhere.push(what);
  }

  /** Move to and Label as open beside it. */
  private open(what: 'move' | 'label', item: HTMLElement): void {
    const { page } = this;
    this.beside?.remove();
    const el = (this.beside = page.doc.createElement('div'));
    el.className = `J-M agd jQjAxd ${what === 'move' ? 'aX2' : 'aX1'}`;
    el.setAttribute('role', 'menu');
    const at = item.getBoundingClientRect();
    el.style.cssText = `user-select: none; left: ${at.right}px; top: ${at.top}px;`;
    const box = '<div class="fake-find"><input class="bqf" type="text"></div>';
    if (what === 'move') el.innerHTML = `${box}<div class="J-M-Jz aXjCH">${page.labels().map(() => '<div class="J-N" role="menuitem" act="76"><div class="J-N-Jz"></div></div>').join('')}</div>`;
    else el.innerHTML = `${box}<div class="J-M-Jz aXjCH">${page.labels().map(() => '<div class="J-LC" role="menuitemcheckbox"><div class="J-LC-Jz"><div class="J-LC-Jo"></div><div class="fake-name"></div></div></div>').join('')}</div><div class="J-JK" role="menuitem" style="display: none;"><div class="J-JK-Jz">Apply</div></div>`;
    page.labels().forEach((label, i) => {
      const it = el.querySelectorAll('[act="76"], .J-LC')[i]!;
      it.setAttribute('title', label);
      (it.querySelector('.fake-name') ?? it.firstElementChild!).textContent = label;
      if (what === 'label') it.setAttribute('aria-checked', String(page.ticked().every((r) => page.has(r.id, label))));
    });
    const boxes = new Map<string, boolean>();
    const does = (label: string, on: boolean): void => page.does({ type: 'label', label, on });
    el.addEventListener('mouseup', (e) => {
      const at = e.target as Element;
      const it = at.closest('[title]');
      if (!it && !at.closest('.J-JK')) return;
      const label = it?.getAttribute('title') ?? '';
      const on = it?.getAttribute('aria-checked') !== 'true';
      if (it && at.closest('.J-LC-Jo')) {
        it.setAttribute('aria-checked', String(on));
        boxes.set(label, on);
        el.querySelector<HTMLElement>('.J-JK')!.style.display = '';
        return;
      }
      this.shut();
      if (!it) boxes.forEach((is, name) => does(name, is));
      else if (what === 'move') page.move(label);
      else does(label, on);
    });
    page.doc.body.append(el);
    el.querySelector('input')!.focus();
  }

  private make(): HTMLElement {
    const el = this.page.doc.createElement('div');
    el.className = 'J-M J-M-ayU Ft';
    el.setAttribute('role', 'menu');
    el.tabIndex = 0;
    el.style.cssText = `user-select: none; z-index: 7; width: ${SIZE.width}px; height: ${SIZE.height}px;`;
    el.innerHTML = ENTRIES.map((it) => {
      if (!it) return '<div class="J-Kh" role="separator"></div>';
      const [what, icon, words] = it;
      const more = what === 'move' || what === 'label';
      return `<div class="J-N${more ? ' J-Ph' : ''}" role="menuitem"${more ? ' aria-haspopup="true"' : ''} data-what="${what}" style="height: 32px;"><div class="J-N-Jz"><div class="J-N-Jo"><div class="J-N-JX aDE ${icon}"></div></div>${words}</div></div>`;
    }).join('');
    const at = (e: Event): HTMLElement | null => (e.target as Element).closest<HTMLElement>('.J-N:not([aria-disabled="true"])');
    let down: HTMLElement | null = null;
    el.addEventListener('mousedown', (e) => void (down = at(e)));
    el.addEventListener('mouseup', (e) => {
      const it = at(e);
      if (it && it === down) this.pick(it);
      down = null;
    });
    el.addEventListener('mouseover', (e) => this.light(at(e)));
    el.addEventListener('keydown', (e) => {
      const all = this.items();
      const lit = all.findIndex((it) => it.classList.contains('J-N-JT'));
      if (e.key === 'ArrowDown') this.light(all[Math.min(lit + 1, all.length - 1)]!);
      else if (e.key === 'ArrowUp') this.light(all[Math.max(lit - 1, 0)]!);
      else if (e.key === 'Enter' && lit >= 0) this.pick(all[lit]!);
      else if (e.key === 'Escape') this.shut();
    });
    return el;
  }
}
