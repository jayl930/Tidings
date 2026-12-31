/** The header of the bundle on screen as it is drawn. */
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import type { BundleInfo } from '../core/panel';
import { HOME, INBOX, labelView, NO_LABEL } from '../core/types';
import { arrange, plainChip } from './el';
import { freshOf, Header } from './header';
import type { HeaderAsks } from './headerActs';

function place(): HTMLElement {
  const win = new Window();
  const host = win.document.createElement('div');
  win.document.body.append(host);
  return host as unknown as HTMLElement;
}

const NOTHING: HeaderAsks = { clear: () => {}, view: () => {} };
const kinds = (host: HTMLElement): string[] => [...host.shadowRoot!.querySelector('section')!.children].map((el) => el.getAttribute('class') ?? el.tagName.toLowerCase());

const inbox = (total: number, unread = 0): BundleInfo => ({ key: INBOX, kind: 'inbox', name: 'Inbox', total, unread, color: '', pinned: false, done: false });
const work: BundleInfo = { key: labelView('Projects/Work'), kind: 'label', label: 'Projects/Work', name: 'Work', parent: 'Projects', total: 4, unread: 2, color: 'rgb(66, 133, 244)', pinned: true, done: false };
const none: BundleInfo = { key: NO_LABEL, kind: 'nolabel', name: 'No label', total: 1, unread: 0, color: '', pinned: false, done: false };

describe('the header of the bundle on screen', () => {
  it("says the bundle's name with its colour as a dot, and how much of it is new", () => {
    const host = place();
    new Header(host, NOTHING).render({ bundle: work, dark: false });
    const section = host.shadowRoot!.querySelector('section')!;
    expect(section.className).toBe('bh');
    expect(section.getAttribute('aria-label')).toBe('Bundle Work');
    expect([...section.children].map((el) => el.getAttribute('class') ?? el.tagName.toLowerCase())).toEqual(['bh-dot', 'h1', 'bh-new', 'bh-fill', 'bh-acts']);
    expect(section.querySelector<HTMLElement>('.bh-dot')!.style.getPropertyValue('--sw')).toBe('rgb(66, 133, 244)');
    expect(section.querySelector('h1')!.textContent).toBe('Work');
    // The whole path is there on hover.
    expect(section.querySelector('h1')!.title).toBe('Projects/Work');
    expect(section.querySelector('.bh-new')!.textContent).toBe('2 new');
  });

  it('has the house for Home and for the whole inbox, a plain dot where there is no colour, and says nothing of new mail where there is none', () => {
    const host = place();
    const header = new Header(host, NOTHING);
    header.render({ bundle: inbox(5), dark: false });
    const section = () => host.shadowRoot!.querySelector('section')!;
    expect([...section().children].map((el) => el.getAttribute('class') ?? el.tagName.toLowerCase())).toEqual(['bh-home', 'h1', 'bh-fill']);
    expect(section().querySelector('h1')!.textContent).toBe('Inbox');
    header.render({ bundle: { ...inbox(5, 2), key: HOME, kind: 'home', name: 'Home', pinned: true }, dark: false });
    expect([...section().children].map((el) => el.getAttribute('class') ?? el.tagName.toLowerCase())).toEqual(['bh-home', 'h1', 'bh-new', 'bh-fill']);
    expect([section().querySelector('h1')!.textContent, section().querySelector('.bh-new')!.textContent]).toEqual(['Home', '2 new']);
    header.render({ bundle: none, dark: false });
    expect(section().querySelector<HTMLElement>('.bh-dot')!.style.getPropertyValue('--sw')).toBe('');
    expect(section().querySelector('.bh-new')).toBeNull();
  });

  it('says "All clear" of a bundle with nothing left, whatever is unread in it', () => {
    expect(freshOf({ ...work, done: true })).toBe('All clear');
    expect(freshOf(work)).toBe('2 new');
    expect(freshOf({ ...work, unread: 0 })).toBe('');
    expect(freshOf(inbox(0))).toBe('');
  });

  it('is drawn again only when it says something else, and is gone when no bundle is on screen', () => {
    const host = place();
    const header = new Header(host, NOTHING);
    header.render({ bundle: work, dark: false });
    // The count of the bundle moved, what the header says did not.
    const name = host.shadowRoot!.querySelector('h1');
    header.render({ bundle: { ...work, total: 3 }, dark: false });
    expect(host.shadowRoot!.querySelector('h1')).toBe(name);
    header.render({ bundle: { ...work, unread: 1 }, dark: false });
    expect(host.shadowRoot!.querySelector('h1')).not.toBe(name);
    expect(host.shadowRoot!.querySelectorAll('section').length).toBe(1);
    expect(host.shadowRoot!.querySelector('.bh-new')!.textContent).toBe('1 new');
    header.render({ bundle: null, dark: false });
    expect(host.shadowRoot!.querySelector('section')).toBeNull();
    header.render({ bundle: work, dark: false });
    expect(host.shadowRoot!.querySelector('h1')!.textContent).toBe('Work');
  });

  it("has its two buttons at the right end for a label's bundle with something left in it, and for no other", () => {
    const host = place();
    const asked: string[] = [];
    const header = new Header(host, { ...NOTHING, clear: (how) => void asked.push(how) });
    header.render({ bundle: work, dark: false });
    expect(kinds(host)).toEqual(['bh-dot', 'h1', 'bh-new', 'bh-fill', 'bh-acts']);
    const buttons = (): HTMLElement[] => [...host.shadowRoot!.querySelectorAll<HTMLElement>('.bh-acts > button')];
    expect(buttons().map((b) => [b.className, b.getAttribute('aria-label'), b.getAttribute('data-tip')])).toEqual([
      ['bh-icon', 'Archive all', 'Archive all'],
      ['bh-icon', 'Trash all', 'Trash all'],
    ]);
    for (const b of buttons()) b.click();
    expect(asked).toEqual(['archive', 'trash']);
    for (const bundle of [inbox(5), none, { ...work, done: true }]) {
      header.render({ bundle, dark: false });
      expect(buttons(), bundle.name).toEqual([]);
      header.render({ bundle: work, dark: false });
      expect([kinds(host).pop(), buttons().length], bundle.name).toEqual(['bh-acts', 2]);
    }
  });

  it('keeps the very same buttons on the page while it says one bundle after the other, and the focus stays where it was', () => {
    const host = place();
    const header = new Header(host, NOTHING);
    header.render({ bundle: work, dark: false });
    const acts = host.shadowRoot!.querySelector('.bh-acts')!;
    let taken = 0;
    acts.remove = () => void taken++;
    for (const bundle of [{ ...work, unread: 0 }, { ...work, name: 'News', color: '', unread: 0 }]) {
      header.render({ bundle, dark: false });
      expect(host.shadowRoot!.querySelector('h1')!.textContent).toBe(bundle.name);
      expect(host.shadowRoot!.querySelector('.bh-acts')).toBe(acts);
      expect(kinds(host)).toEqual(['bh-dot', 'h1', 'bh-fill', 'bh-acts']);
    }
    expect(taken).toBe(0);
    // The mouse going down on one gives it no focus.
    const win = host.ownerDocument.defaultView!;
    const down = new win.MouseEvent('mousedown', { bubbles: true, cancelable: true });
    acts.querySelector('button')!.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
  });

  it('has Inbox, Sent and All right after the name of a pinned bundle, the one on show lit. They stay the same elements, and with one of the last two nothing is said of what is new and the bundle cannot be cleared', () => {
    const host = place();
    const asked: string[] = [];
    const header = new Header(host, { ...NOTHING, view: (part) => void asked.push(part) });
    const tabs = (): HTMLElement[] => [...host.shadowRoot!.querySelectorAll<HTMLElement>('.bh-tab')];
    const lit = (): string => tabs().map((b) => (b.classList.contains('on') && b.getAttribute('aria-pressed') === 'true' ? `[${b.textContent}]` : b.textContent)).join(' ');
    const parts = { sent: '⇧v', all: 'v' };
    header.render({ bundle: work, dark: false, parts });
    expect([kinds(host), lit(), tabs().map((b) => b.getAttribute('data-tip'))]).toEqual([
      ['bh-dot', 'h1', 'bh-tabs', 'bh-new', 'bh-fill', 'bh-acts'],
      '[Inbox] Sent All',
      ['Inbox mail', 'Conversations you wrote in (⇧v)', 'All mail, archived too (v)'],
    ]);
    const were = tabs();
    const box = were[0]!.parentElement!;
    let taken = 0;
    box.remove = () => void taken++;
    for (const b of were) b.click();
    expect(asked).toEqual(['inbox', 'sent', 'all']);
    header.render({ bundle: work, dark: false, parts, part: 'sent' });
    expect([kinds(host), lit()]).toEqual([['bh-dot', 'h1', 'bh-tabs', 'bh-fill'], 'Inbox [Sent] All']);
    // With the keys turned off nothing is said of them.
    header.render({ bundle: work, dark: false, parts: {}, part: 'all' });
    expect([kinds(host), lit(), tabs()[2]!.getAttribute('data-tip')]).toEqual([['bh-dot', 'h1', 'bh-tabs', 'bh-fill'], 'Inbox Sent [All]', 'All mail, archived too']);
    header.render({ bundle: { ...work, total: 0, unread: 0, done: true }, dark: false, parts });
    expect([kinds(host), lit()]).toEqual([['bh-dot', 'h1', 'bh-tabs', 'bh-new', 'bh-fill'], '[Inbox] Sent All']);
    expect([tabs().every((b, i) => b === were[i]), taken]).toEqual([true, 0]);
    // Its pin taken off with one of them on screen: there is nothing to choose any more, and what is there is said in words.
    delete (box as Partial<HTMLElement>).remove;
    for (const [part, says] of [['all', 'All mail'], ['sent', 'Sent mail']] as const) {
      header.render({ bundle: { ...work, pinned: false }, dark: false, parts: null, part });
      expect([kinds(host), host.shadowRoot!.querySelector('.bh-new')!.textContent]).toEqual([['bh-dot', 'h1', 'bh-new', 'bh-fill'], says]);
    }
  });

  it('has its name, its tabs and its buttons again after a moment with no bundle on screen', () => {
    const host = place();
    const header = new Header(host, NOTHING);
    for (const bundle of [work, null, work]) header.render({ bundle, dark: false, parts: bundle && {} });
    expect(kinds(host)).toEqual(['bh-dot', 'h1', 'bh-tabs', 'bh-new', 'bh-fill', 'bh-acts']);
  });

  it('leads back to the inbox with a click on the one that is lit, where there is no room for the others', () => {
    const host = place();
    const asked: string[] = [];
    const header = new Header(host, { ...NOTHING, view: (part) => void asked.push(part) });
    header.render({ bundle: work, dark: false, parts: {}, part: 'all' });
    const tabs = [...host.shadowRoot!.querySelectorAll<HTMLElement>('.bh-tab')];
    tabs[2]!.click();
    for (const b of tabs.slice(0, 2)) b.style.display = 'none';
    tabs[2]!.click();
    expect(asked).toEqual(['all', 'inbox']);
  });

  it('takes its dark colours when Gmail is in a dark theme, and leaves nothing in its place when stopped', () => {
    const host = place();
    const header = new Header(host, NOTHING);
    header.render({ bundle: work, dark: true });
    expect(host.getAttribute('data-theme')).toBe('dark');
    header.render({ bundle: work, dark: false });
    expect(host.getAttribute('data-theme')).toBe('light');
    header.stop();
    expect(host.shadowRoot!.childNodes.length).toBe(0);
    // Drawn again after that, in the same place.
    const again = new Header(host, NOTHING);
    again.render({ bundle: work, dark: false });
    expect(host.shadowRoot!.querySelectorAll('section').length).toBe(1);
  });
});

describe('what every widget is made with', () => {
  it('puts the elements of a list in the order asked for, leaving alone what stands where it should', () => {
    const win = new Window();
    const doc = win.document as unknown as Document;
    const list = doc.createElement('div');
    const el = (name: string): HTMLElement => {
      const node = doc.createElement('i');
      node.id = name;
      return node;
    };
    const [a, b, c, d, e] = ['a', 'b', 'c', 'd', 'e'].map(el) as [HTMLElement, HTMLElement, HTMLElement, HTMLElement, HTMLElement];
    const order = (): string => [...list.children].map((n) => n.id).join('');
    arrange(list, [a, b, c]);
    expect(order()).toBe('abc');
    // One goes, one comes in the middle, two change places.
    arrange(list, [c, d, a]);
    expect(order()).toBe('cda');
    arrange(list, [e, c, d, a, b]);
    expect(order()).toBe('ecdab');
    arrange(list, []);
    expect(order()).toBe('');
    // Nothing is touched when everything stands where it should.
    arrange(list, [a, b]);
    let moved = 0;
    const insert = list.insertBefore.bind(list);
    list.insertBefore = ((node: Node, ref: Node | null) => (moved++, insert(node, ref))) as typeof list.insertBefore;
    arrange(list, [a, b]);
    expect(moved).toBe(0);
  });

  it("tells Gmail's plain grey chip from a label's own colour", () => {
    expect(plainChip('rgb(231, 231, 231)')).toBe(true);
    expect(plainChip('rgba(240, 240, 240, 1)')).toBe(true);
    // (As it is written on the chip itself.)
    for (const grey of ['#ddd', '#e1e3e1', '#E7E7E7']) expect(plainChip(grey), grey).toBe(true);
    for (const own of ['#fcdec8', '#fce', '#787878', '#eeeeee80']) expect(plainChip(own), own).toBe(false);
    // A pastel, a dark grey, no colour at all.
    expect(plainChip('rgb(252, 222, 200)')).toBe(false);
    expect(plainChip('rgb(120, 120, 120)')).toBe(false);
    expect(plainChip('rgb(201, 205, 200)')).toBe(false);
    expect(plainChip('')).toBe(false);
  });
});
