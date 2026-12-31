/**
 * The panel of bundles as it is drawn: every entry, the lines between
 * them, what each row says, the rail, and what a click says.
 */
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import type { BundleInfo } from '../core/panel';
import { HOME, INBOX, labelView, NO_LABEL } from '../core/types';
import type { MoreState } from './more';
import { countOf, KEY, Panel, tipOf, type PanelState } from './panel';
import { TIP } from './railTip';

function place(): HTMLElement {
  const win = new Window();
  const host = win.document.createElement('div');
  win.document.body.append(host);
  return host as unknown as HTMLElement;
}

const home = (total: number, unread = 0): BundleInfo => ({ key: HOME, kind: 'home', name: 'Home', total, unread, color: '', pinned: true, done: false });
const label = (path: string, total: number, more: Partial<BundleInfo> = {}): BundleInfo => {
  const cut = path.lastIndexOf('/');
  return { key: labelView(path), kind: 'label', label: path, name: path.slice(cut + 1), ...(cut < 0 ? {} : { parent: path.slice(0, cut) }), total, unread: 0, color: '', pinned: false, done: total === 0, ...more };
};
const none = (total: number, unread = 0): BundleInfo => ({ key: NO_LABEL, kind: 'nolabel', name: 'No label', total, unread, color: '', pinned: false, done: total === 0 });

const SHUT: MoreState = { open: null, lit: null, on: null, views: [], rows: [] };
const state = (bundles: BundleInfo[], more: Partial<PanelState> = {}): PanelState => ({ bundles, inbox: { total: 9, unread: 3 }, on: HOME, focused: false, rail: false, dark: false, more: SHUT, known: true, read: true, ...more });

/** A panel, the bundles that were clicked, and everything else that was asked of it. */
function made(s: PanelState): { host: HTMLElement; panel: Panel; picked: string[]; asked: string[] } {
  const host = place();
  const picked: string[] = [];
  const asked: string[] = [];
  const panel = new Panel(host, { pick: (key) => picked.push(key), fold: () => asked.push('fold'), compose: () => asked.push('compose'), pin: (key) => asked.push('pin ' + key), drag: (by) => asked.push('drag ' + by), menu: (keyed) => asked.push(keyed ? 'menu by key' : 'menu'), choose: (id) => asked.push('choose ' + id), close: () => asked.push('close') });
  panel.render(s);
  return { host, panel, picked, asked };
}
const root = (host: HTMLElement): ShadowRoot => host.shadowRoot!;
const aside = (host: HTMLElement): HTMLElement => root(host).querySelector('aside')!;
const rows = (host: HTMLElement): HTMLElement[] => [...root(host).querySelectorAll<HTMLElement>('.bun')];
/** The list top to bottom: each row by its name and count, a line as '-'. */
const listed = (host: HTMLElement): string =>
  [...root(host).querySelectorAll('.list > :not(.words)')].map((el) => (el.className === 'sep' ? '-' : `${el.querySelector('.name')?.textContent}:${el.querySelector('.c')?.textContent}`)).join(' ');
const row = (host: HTMLElement, key: string): HTMLElement => rows(host).find((r) => r.getAttribute(KEY) === key)!;

const ALL = [home(9, 3), label('Work', 4, { pinned: true, unread: 2, color: 'rgb(66, 133, 244)' }), label('Projects/Alpha', 3, { unread: 1 }), label('News', 2), none(1)];

describe('the panel of bundles', () => {
  it('lists Home first, then the pinned bundles, then the others, with a line between each of the three', () => {
    const { host } = made(state(ALL));
    expect(listed(host)).toBe('Home:9 - Work:4 - Alpha:3 News:2 No label:1');
    expect(root(host).querySelector('.title')!.textContent).toBe('Inbox');
    expect(aside(host).getAttribute('aria-label')).toBe('Bundles');
  });

  it('has a line below Home whether or not anything is pinned, and one after the pinned ones only when something follows them', () => {
    expect(listed(made(state([home(5), label('News', 2), none(1)])).host)).toBe('Home:5 - News:2 No label:1');
    expect(listed(made(state([home(5), label('Work', 4, { pinned: true })])).host)).toBe('Home:5 - Work:4');
    expect(listed(made(state([home(5), label('Work', 4, { pinned: true }), label('Pay', 1, { pinned: true }), none(1)])).host)).toBe('Home:5 - Work:4 Pay:1 - No label:1');
    // The lines are separators, the rows options of one list.
    const { host } = made(state(ALL));
    expect([...root(host).querySelectorAll('.sep')].map((el) => el.getAttribute('role'))).toEqual(['separator', 'separator']);
    expect(root(host).querySelector('.list')!.getAttribute('role')).toBe('listbox');
    expect(rows(host).every((r) => r.getAttribute('role') === 'option')).toBe(true);
  });

  it('says of each bundle how much is in it: nothing for Home with nothing on it, a tick for a bundle with nothing left', () => {
    expect(countOf(home(0))).toBe('');
    expect(countOf(home(7))).toBe('7');
    expect(countOf(label('Work', 0, { pinned: true }))).toBe('✓');
    expect(countOf(label('Work', 3, { done: true }))).toBe('✓');
    expect(countOf(none(2))).toBe('2');
    const { host } = made(state([home(0), label('Work', 0, { pinned: true })]));
    expect(listed(host)).toBe('Home: - Work:✓');
    expect(row(host, labelView('Work')).className).toBe('bun label done');
  });

  it('marks the bundle on screen, and gives it the mark of the keys only while they are with the panel', () => {
    const { host, panel } = made(state(ALL, { on: labelView('Work') }));
    expect(rows(host).map((r) => r.className)).toEqual(['bun home unread', 'bun label on unread', 'bun label unread', 'bun label', 'bun nolabel']);
    expect(rows(host).map((r) => r.getAttribute('aria-selected'))).toEqual(['false', 'true', 'false', 'false', 'false']);
    expect(aside(host).className).toBe('panel');
    panel.render(state(ALL, { on: labelView('Work'), focused: true }));
    expect(aside(host).className).toBe('panel focused');
    expect(row(host, labelView('Work')).className).toBe('bun label on cur unread');
    // A view of Gmail's own is on show: no bundle is the one on screen.
    panel.render(state(ALL, { on: null }));
    expect(rows(host).some((r) => /\b(on|cur)\b/.test(r.className))).toBe(false);
    expect(aside(host).className).toBe('panel');
  });

  it('shows a dot for new mail on the rows that have some, and not on a bundle with nothing left', () => {
    const { host } = made(state([home(4, 2), label('Work', 2, { unread: 2 }), label('Old', 2, { unread: 1, done: true }), label('News', 2)]));
    const dots = rows(host).map((r) => r.querySelector('.new')?.getAttribute('aria-label') ?? '');
    expect(dots).toEqual(['2 unread', '2 unread', '', '']);
  });

  it("gives each label's square its colour, the house to Home, and the panel's own grey to a label with no colour set", () => {
    const { host } = made(state([home(4), label('Work', 2, { color: 'rgb(66, 133, 244)' }), label('Plain', 1, { color: 'rgb(231, 231, 231)' }), label('Hex', 1, { color: '#e1e3e1' }), label('None', 1), none(1)]));
    const sq = (key: string) => row(host, key).querySelector<HTMLElement>('.sq');
    expect(row(host, HOME).querySelector('svg.home-ic')).not.toBeNull();
    expect(sq(HOME)).toBeNull();
    expect(sq(labelView('Work'))!.style.getPropertyValue('--sw')).toBe('rgb(66, 133, 244)');
    expect(sq(labelView('Plain'))!.style.getPropertyValue('--sw')).toBe('');
    expect(sq(labelView('Hex'))!.style.getPropertyValue('--sw')).toBe('');
    expect(sq(labelView('None'))!.style.getPropertyValue('--sw')).toBe('');
    expect(sq(NO_LABEL)!.style.getPropertyValue('--sw')).toBe('');
  });

  it('names a bundle by the last part of its label, and says the whole path with what is in it on hover', () => {
    expect(tipOf(label('Projects/Alpha', 3, { unread: 1 }))).toBe('Projects/Alpha: 3, 1 unread');
    expect(tipOf(label('News', 2))).toBe('News: 2');
    expect(tipOf(label('Work', 0, { pinned: true }))).toBe('Work');
    const { host } = made(state(ALL));
    expect(row(host, labelView('Projects/Alpha')).querySelector('.name')!.textContent).toBe('Alpha');
    expect(row(host, labelView('Projects/Alpha')).title).toBe('Projects/Alpha: 3, 1 unread');
  });

  it('has the views the user chose at its foot, before the three dots: the one on show is marked and says its name, and there is nothing else', () => {
    const { host, panel, asked } = made(state(ALL, { more: { ...SHUT, views: ['sent', 'drafts'] } }));
    const foot = () => [...root(host).querySelector('.foot')!.children].map((e) => `${(e as HTMLElement).title}${e.classList.contains('on') ? ' (on)' : ''}${e.getAttribute('aria-current') ?? ''}: ${e.textContent}`);
    expect(foot()).toEqual(['Sent: ', 'Drafts: ', 'More: ']);
    const sent = root(host).querySelector<HTMLElement>('.view')!;
    sent.click();
    expect(asked).toEqual(['choose sent']);
    panel.render(state(ALL, { more: { ...SHUT, views: ['sent', 'drafts'], on: 'sent' } }));
    expect(foot()).toEqual(['Sent (on)page: Sent', 'Drafts: ', 'More: ']);
    panel.render(state(ALL, { more: { ...SHUT, views: ['all', 'sent'], on: 'all' } }));
    expect(foot()).toEqual(['All mail (on)page: All mail', 'Sent: ', 'More: ']);
    // (The same button, wherever it goes.)
    expect(root(host).querySelectorAll('.view')[1]).toBe(sent);
    panel.render(state(ALL, { more: { ...SHUT, on: 'all' } }));
    expect(foot()).toEqual(['More: ']);
  });

  it('says which bundle was clicked, wherever in its row, and nothing for a click between the rows', () => {
    const { host, picked } = made(state(ALL));
    const win = host.ownerDocument.defaultView!;
    const click = (el: Element) => el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }) as unknown as Event);
    click(row(host, labelView('Projects/Alpha')).querySelector('.name')!);
    click(row(host, HOME));
    click(root(host).querySelector('.sep')!);
    click(root(host).querySelector('.list')!);
    expect(picked).toEqual([labelView('Projects/Alpha'), HOME]);
  });

  it('folded to its rail is a mark per bundle: the house, a short line, and the colour only of the one on screen', () => {
    const { host, panel } = made(state(ALL, { rail: true, on: labelView('Work') }));
    expect(aside(host).className).toBe('panel rail');
    const marks = rows(host).map((r) => r.firstElementChild!.getAttribute('class'));
    expect(marks).toEqual(['home-ic', 'mark sq', 'mark dash', 'mark dash', 'mark dash']);
    expect(rows(host).every((r) => r.children.length === 1 && !r.querySelector('.name'))).toBe(true);
    const mark = (key: string) => row(host, key).querySelector<HTMLElement>('.mark')!;
    expect(mark(labelView('Work')).style.getPropertyValue('--sw')).toBe('rgb(66, 133, 244)');
    // The lines between the three groups stay, so that each mark is level with its row in the wide panel.
    expect(root(host).querySelectorAll('.sep').length).toBe(2);
    // What a row is called is still there for whoever cannot see the names.
    expect(row(host, labelView('Projects/Alpha')).getAttribute('aria-label')).toBe('Projects/Alpha: 3, 1 unread');
    // Another bundle comes on screen: the colour goes with it.
    panel.render(state(ALL, { rail: true, on: labelView('News') }));
    expect(rows(host).map((r) => r.firstElementChild!.getAttribute('class'))).toEqual(['home-ic', 'mark dash', 'mark dash', 'mark sq', 'mark dash']);
    expect(mark(labelView('News')).style.getPropertyValue('--sw')).toBe('');
    // Unfolded again: the rows are the wide ones.
    panel.render(state(ALL, { on: labelView('News') }));
    expect(listed(host)).toBe('Home:9 - Work:4 - Alpha:3 News:2 No label:1');
    expect(row(host, labelView('News')).hasAttribute('aria-label')).toBe(false);
  });

  it('draws again only what changed: a row that says the same stays the element it was, with what was done to it', () => {
    const { host, panel } = made(state(ALL));
    const before = rows(host);
    before[2]!.setAttribute('data-mine', '1');
    const name = before[2]!.querySelector('.name');
    // One bundle's count moves, another leaves, a new one comes in between.
    panel.render(state([home(8, 3), ALL[1]!, label('Fresh', 1), ALL[2]!, none(1)]));
    expect(listed(host)).toBe('Home:8 - Work:4 - Fresh:1 Alpha:3 No label:1');
    const after = rows(host);
    expect(after[0]).toBe(before[0]);
    expect(after[1]).toBe(before[1]);
    expect(after[3]).toBe(before[2]);
    expect(after[3]!.querySelector('.name')).toBe(name);
    expect(root(host).querySelector(`[${KEY}="${labelView('News')}"]`)).toBeNull();
    // The one that left and comes back is drawn anew.
    panel.render(state(ALL));
    expect(listed(host)).toBe('Home:9 - Work:4 - Alpha:3 News:2 No label:1');
  });

  it('takes its dark colours when Gmail is in a dark theme', () => {
    const { host, panel } = made(state(ALL));
    expect(host.getAttribute('data-theme')).toBe('light');
    panel.render(state(ALL, { dark: true }));
    expect(host.getAttribute('data-theme')).toBe('dark');
    expect(root(host).querySelector('style')!.textContent).toContain(':host([data-theme="dark"])');
  });

  it('has a button in its head that folds it, and says what it does: the way back on the rail', () => {
    const { host, panel, asked, picked } = made(state(ALL));
    const button = () => root(host).querySelector<HTMLElement>('.head > button.icon:last-child')!;
    const says = () => [button().title, button().getAttribute('aria-label'), button().querySelector('path')!.getAttribute('d')];
    expect(says()).toEqual(['Collapse panel (\\)', 'Collapse panel', 'M12 5l-5 5 5 5']);
    const it = button();
    it.click();
    expect([asked, picked]).toEqual([['fold'], []]);
    panel.render(state(ALL, { rail: true }));
    // The same button, so that it is still the one under the mouse.
    expect(button()).toBe(it);
    expect(says()).toEqual(['Expand panel (\\)', 'Expand panel', 'M8 5l5 5-5 5']);
  });

  it('has a Compose button in its head too, before the one that folds it', () => {
    const { host, asked } = made(state(ALL));
    const buttons = [...root(host).querySelectorAll<HTMLElement>('.head > button')];
    expect(buttons.map((b) => [b.className, b.title, b.getAttribute('aria-label')])).toEqual([
      ['icon compose', 'Compose (c)', 'Compose'],
      ['icon', 'Collapse panel (\\)', 'Collapse panel'],
    ]);
    buttons[0]!.click();
    expect(asked).toEqual(['compose']);
  });

  it('has a pin on the row of every label, filled on the pinned ones, and a click on it asks for that alone', () => {
    const { host, panel, asked, picked } = made(state(ALL));
    const pins = () => rows(host).map((r) => r.querySelector<HTMLElement>('button.pin'));
    const says = () => pins().map((b) => b && [b.className, b.title, b.getAttribute('aria-label'), b.querySelector('path')!.getAttribute('fill')].join(', '));
    expect(says()).toEqual([null, 'pin is, Unpin (p), Unpin Work, currentColor', 'pin, Pin (p), Pin Alpha, none', 'pin, Pin (p), Pin News, none', null]);
    pins()[2]!.querySelector('path')!.dispatchEvent(new host.ownerDocument.defaultView!.MouseEvent('click', { bubbles: true }));
    expect([asked, picked]).toEqual([['pin label:Projects/Alpha'], []]);
    panel.render(state(ALL.map((b) => (b.name === 'Work' ? { ...b, pinned: false } : b))));
    expect(says()[1]).toBe('pin, Pin (p), Pin Work, none');
    // On the rail there is no room for them.
    panel.render(state(ALL, { rail: true }));
    expect(pins()).toEqual([null, null, null, null, null]);
  });

  it('says under the bundles when nothing is left in any of them, and when the inbox was not read yet', () => {
    const empty = { total: 0, unread: 0 };
    const { host, panel, picked } = made(state([home(0)], { read: false, inbox: empty }));
    const words = () => root(host).querySelector<HTMLElement>('.list > .words');
    expect(words()!.textContent).toBe('Open your inbox once so bundles can be built from it.Go to Inbox');
    words()!.querySelector('button')!.click();
    expect(picked).toEqual([INBOX]);
    // Some of it is known by now: there is nothing to say yet.
    panel.render(state([home(0)], { read: false }));
    expect(words()).toBeNull();
    // The whole of it is: nothing in any bundle. (What is on Home does not count, nor mail that is in none.)
    panel.render(state([home(0), label('Work', 0, { pinned: true })], { inbox: empty }));
    const zero = words()!;
    expect(zero.textContent).toBe('✓Inbox zeroEvery bundle is clear.');
    panel.render(state([home(3), label('Work', 0, { pinned: true })]));
    // (The same element: it would come up with its motion again.)
    expect(words()).toBe(zero);
    // Not on the rail, and not once there is something again.
    panel.render(state([home(0)], { rail: true }));
    expect(words()).toBeNull();
    panel.render(state([home(0)]));
    expect(words()!.textContent).toBe('✓Inbox zeroEvery bundle is clear.');
    panel.render(state([home(2), label('News', 2)]));
    expect(words()).toBeNull();
  });

  it('folds and unfolds in one step: no colour fades on the way from one look to the other', () => {
    const { host, panel } = made(state(ALL));
    /** What the panel looked like each time the browser was made to work its look out. */
    const looks: string[] = [];
    Object.defineProperty(aside(host), 'offsetWidth', { get: () => (looks.push(`${aside(host).className}, ${rows(host).map((r) => (r.querySelector('.mark') ? 'mark' : 'row')).join(' ')}`), 64) });
    panel.render(state(ALL, { rail: true }));
    expect(looks).toEqual(['panel rail snap, row mark mark mark mark']);
    expect(aside(host).className).toBe('panel rail');
    // Drawn for anything else, colours fade as they do.
    panel.render(state(ALL, { rail: true, focused: true }));
    expect(looks.length).toBe(1);
  });

  it("shows a bundle's name and how much is in it beside its mark on the rail, for as long as the mouse is on it", () => {
    const { host, panel } = made(state([home(9), label('Projects/Alpha', 3, { unread: 1 }), label('News', 0, { pinned: true })], { rail: true }));
    const doc = host.ownerDocument;
    const tip = () => doc.querySelector<HTMLElement>(`[${TIP}]`);
    const mouse = (type: string, key: string) => row(host, key).dispatchEvent(new (doc.defaultView as unknown as { PointerEvent: typeof PointerEvent }).PointerEvent(type));
    row(host, labelView('Projects/Alpha')).getBoundingClientRect = () => ({ right: 64, top: 100, height: 34 }) as DOMRect;
    // (The browser's own tooltip would say it a second time.)
    expect([tip(), row(host, HOME).hasAttribute('title')]).toEqual([null, false]);
    mouse('pointerenter', labelView('Projects/Alpha'));
    expect([tip()!.textContent, tip()!.style.left, tip()!.style.top]).toEqual(['Projects/Alpha · 3', '56px', '117px']);
    // In the page, out of the way of the mouse.
    expect([tip()!.parentElement, tip()!.style.pointerEvents]).toEqual([doc.body, 'none']);
    mouse('pointerleave', labelView('Projects/Alpha'));
    expect(tip()).toBeNull();
    for (const [key, says] of [[HOME, 'Home · 9'], [labelView('News'), 'News · 0']] as const) {
      mouse('pointerenter', key);
      expect(tip()!.textContent).toBe(says);
    }
    // One that comes when the mouse has gone on to the next already leaves that one alone.
    mouse('pointerleave', HOME);
    expect(tip()!.textContent).toBe('News · 0');
    row(host, labelView('News')).click();
    expect(tip()).toBeNull();
    // It goes with its bundle, with the rail, and with the panel.
    const again = (s: PanelState) => {
      panel.render(state(ALL, { rail: true }));
      mouse('pointerenter', labelView('Work'));
      expect(tip()!.textContent).toBe('Work · 4');
      panel.render(s);
      expect(tip()).toBeNull();
    };
    again(state(ALL.slice(2), { rail: true }));
    again(state(ALL));
    // Wide, the panel has the names in its rows.
    mouse('pointerenter', labelView('Work'));
    expect([tip(), row(host, labelView('Work')).title]).toEqual([null, 'Work: 4, 2 unread']);
    panel.render(state(ALL, { rail: true }));
    expect(row(host, labelView('Work')).hasAttribute('title')).toBe(false);
    panel.render(state([home(0)], { rail: true }));
    mouse('pointerenter', HOME);
    expect(tip()!.textContent).toBe('Home');
    panel.stop();
    expect(tip()).toBeNull();
  });

  it('says how far its edge is dragged, from the main button going down on it until it goes up', () => {
    const { host, asked } = made(state(ALL));
    const edge = root(host).querySelector<HTMLElement>('.resize')!;
    const held: number[] = [];
    edge.setPointerCapture = (id) => void held.push(id);
    const win = host.ownerDocument.defaultView as unknown as { PointerEvent: typeof PointerEvent };
    const does = (type: string, clientX: number, button = 0): boolean => edge.dispatchEvent(new win.PointerEvent(type, { bubbles: true, cancelable: true, clientX, button, pointerId: 7 }));
    expect(edge.title).toBe('Drag to resize');
    // The mouse on its way over it, and another button, drag nothing.
    does('pointermove', 250);
    does('pointerdown', 260, 2);
    does('pointermove', 280);
    expect([asked, held]).toEqual([[], []]);
    // (No text gets marked on the way: the browser is told that the press is dealt with. The pointer is the edge's, wherever it goes.)
    expect(does('pointerdown', 260)).toBe(false);
    expect(held).toEqual([7]);
    does('pointermove', 270);
    does('pointermove', 251);
    does('pointerup', 251);
    does('pointermove', 300);
    expect(asked).toEqual(['drag 10', 'drag -9', 'drag null']);
    // The browser takes the pointer away: that ends it too.
    does('pointerdown', 260);
    does('pointercancel', 260);
    does('pointermove', 300);
    expect(asked.slice(3)).toEqual(['drag null']);
  });

  it('has a menu behind the three dots at its foot, with the entry the keys are on and the view on show marked', () => {
    const { host, panel, asked } = made(state(ALL));
    const dots = root(host).querySelector<HTMLElement>('.foot > .dots')!;
    const items = () => [...root(host).querySelectorAll<HTMLElement>('.menu > *')].map((e) => (e.className === 'msep' ? '-' : `${e.textContent}${e.classList.contains('lit') ? '*' : ''}${e.classList.contains('on') ? ' (on)' : ''}`));
    expect([dots.title, dots.getAttribute('aria-expanded'), items()]).toEqual(['More', 'false', []]);
    // (A click of the mouse counts its presses. One the browser makes of a key has none.)
    const click = (detail: number) => dots.dispatchEvent(new (host.ownerDocument.defaultView as unknown as { MouseEvent: typeof MouseEvent }).MouseEvent('click', { bubbles: true, detail }));
    click(1);
    panel.render(state(ALL, { more: { ...SHUT, open: 'menu', on: 'spam', views: ['sent', 'all'] } }));
    expect([dots.getAttribute('aria-expanded'), items()]).toEqual(['true', ['Starred', 'Snoozed', 'Important', 'Scheduled', 'Drafts', 'Spam (on)', 'Trash', '-', 'Manage labels', 'Keyboard shortcuts', 'Settings']]);
    const menu = root(host).querySelector('.menu')!;
    panel.render(state(ALL, { more: { ...SHUT, open: 'menu', lit: 'starred', on: 'spam', views: ['sent', 'all'] } }));
    // (The same menu: a new one would come up with its motion again.)
    expect([root(host).querySelector('.menu') === menu, items()[0]]).toEqual([true, 'Starred*']);
    menu.querySelectorAll<HTMLElement>('.mi')[6]!.click();
    expect(asked).toEqual(['menu', 'choose trash']);
    panel.render(state(ALL));
    expect([items(), dots.getAttribute('aria-expanded')]).toEqual([[], 'false']);
    click(0);
    expect(asked.pop()).toBe('menu by key');
  });

  it('closes what is open at its foot when the mouse goes down anywhere else', () => {
    const { host, panel, asked } = made(state(ALL, { more: { ...SHUT, open: 'menu' } }));
    const down = (on: EventTarget) => on.dispatchEvent(new (host.ownerDocument.defaultView!.Event)('pointerdown', { bubbles: true, composed: true }));
    down(root(host).querySelector('.mi')!);
    // The dots close it by their click.
    down(root(host).querySelector('.dots')!);
    expect(asked).toEqual([]);
    down(host.ownerDocument.body);
    down(root(host).querySelector('.bun')!);
    expect(asked).toEqual(['close', 'close']);
    panel.render(state(ALL));
    down(host.ownerDocument.body);
    expect(asked.length).toBe(2);
  });

  it('shows the sheet of keys it is handed, and a click on it closes it', () => {
    const { host, asked } = made(state(ALL, { more: { ...SHUT, open: 'sheet', rows: [{ what: 'Next, previous', keys: ['↑', '↓'] }, { what: 'Pin', keys: ['p'] }] } }));
    const sheet = root(host).querySelector<HTMLElement>('.sheet')!;
    expect([sheet.getAttribute('role'), sheet.querySelector('h2')!.textContent, sheet.querySelector('.close')!.textContent]).toEqual(['dialog', 'Keyboard', 'Esc or ? closes']);
    expect([...sheet.querySelectorAll('.kr')].map((r) => [r.querySelector('dt')!.textContent, [...r.querySelectorAll('kbd')].map((k) => k.textContent)])).toEqual([['Next, previous', ['↑', '↓']], ['Pin', ['p']]]);
    sheet.click();
    expect(asked).toEqual(['close']);
  });

  it("does not take the browser's focus from where it is when it is clicked", () => {
    const { host } = made(state(ALL));
    const doc = host.ownerDocument;
    /** The mouse goes down on something of the panel's. True: the browser gives it the focus, or takes it from where it is. */
    const down = (on: string): boolean => root(host).querySelector(on)!.dispatchEvent(new doc.defaultView!.MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    const [link, search] = [doc.createElement('button'), doc.createElement('input')];
    doc.body.append(link, search);
    link.focus();
    expect([down('.icon'), down('.pin svg'), doc.activeElement === link]).toEqual([false, false, true]);
    // A field that was typed in is left, by the browser itself where the panel has no button.
    expect(down('.bun')).toBe(true);
    search.focus();
    expect([down('.icon'), doc.activeElement === search]).toEqual([false, false]);
  });

  it('is drawn in a place of its own that Gmail\'s style sheets do not reach, and leaves nothing there when stopped', () => {
    const { host, panel } = made(state(ALL));
    expect(host.children.length).toBe(0);
    expect(root(host).querySelector('aside')).not.toBeNull();
    panel.stop();
    expect(root(host).childNodes.length).toBe(0);
    // Made again in the same place: one panel, not two.
    const again = new Panel(host, { pick: () => {}, fold: () => {}, compose: () => {}, pin: () => {}, drag: () => {}, menu: () => {}, choose: () => {}, close: () => {} });
    again.render(state(ALL));
    expect(root(host).querySelectorAll('aside').length).toBe(1);
    expect(root(host).querySelectorAll('style').length).toBe(1);
  });
});

describe('the note that the counts are of a part of the inbox', () => {
  const note = (host: HTMLElement): HTMLElement | null => root(host).querySelector('.coverage');

  it('says so in words, right under the bundles, over the card about the shortcuts', () => {
    const { host, panel } = made(state(ALL, { keys: 'off', short: { seen: 100, total: 230, most: false } }));
    expect(note(host)!.textContent).toBe('Counting 100 of 230 inbox emails. Refresh to count all.');
    expect([...aside(host).children].map((x) => x.className).slice(1, 5)).toEqual(['list', 'coverage', 'keys-off', 'foot']);
    panel.render(state(ALL, { short: { seen: 99, total: null } }));
    expect(note(host)!.textContent).toBe('Counting 99 of many inbox emails.');
    panel.render(state(ALL, { short: { seen: 500, total: 5000, most: true } }));
    expect(note(host)!.textContent).toBe('Showing 500 of 5000 inbox emails. Open a bundle for its older ones.');
    panel.render(state(ALL));
    expect(note(host)).toBeNull();
  });
});

describe('a panel with more bundles than fit', () => {
  const MANY = [home(9), ...Array.from({ length: 20 }, (_, i) => label(`B${i}`, 2))];
  /** Its list is `high` px high, and a row stands 35px below the one before it, whatever it shows as on the way there (the page has no layout here). */
  function low(high: number) {
    const m = made(state(MANY));
    const list = root(m.host).querySelector<HTMLElement>('.list')!;
    let down = 0;
    const set: number[] = [];
    Object.defineProperty(list, 'clientHeight', { get: () => high });
    Object.defineProperty(list, 'scrollTop', { get: () => down, set: (v: number) => void set.push((down = v)) });
    const proto = m.host.ownerDocument.defaultView!.HTMLElement.prototype;
    Object.defineProperty(proto, 'offsetHeight', { configurable: true, get: () => 34 });
    Object.defineProperty(proto, 'offsetTop', { configurable: true, get(this: HTMLElement) { return 35 * [...root(m.host).querySelectorAll('.bun:not(.leaving)')].indexOf(this); } });
    const to = (n: number, bundles = MANY): void => m.panel.render(state(bundles, { on: bundles[n]!.key, focused: true }));
    return { set, to, scroll: (px: number) => void (down = px), sees: (n: number) => 35 * n >= down && 35 * n + 34 <= down + high };
  }

  it('scrolls its list for the bundle that comes on screen, down and up again, and only where that is out of sight', () => {
    const p = low(200);
    for (const n of [1, 2, 3, 4]) p.to(n);
    expect(p.set).toEqual([]);
    for (let n = 5; n <= 20; n++) p.to(n), expect(p.sees(n), `down to ${n}`).toBe(true);
    const far = p.set.length;
    for (const n of [19, 18, 17, 16]) p.to(n);
    expect(p.set.length).toBe(far);
    for (let n = 15; n >= 0; n--) p.to(n), expect(p.sees(n), `up to ${n}`).toBe(true);
  });

  it('leaves it where the user scrolled it while the same bundle is on screen', () => {
    const p = low(200);
    p.to(12);
    p.scroll(0);
    const { length } = p.set;
    p.to(12, MANY.map((b, i) => (i === 3 ? { ...b, total: 1 } : b)));
    expect(p.set.length).toBe(length);
  });
});
