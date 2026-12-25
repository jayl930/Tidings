/**
 * The browser's focus while our list stands in front of Gmail's: on no row
 * of the one that nobody sees. (hiddenRow.ts)
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { Facts, ThreadId } from '../core/types';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { PICKER_ID } from '../screen/picker';
import { mail } from '../sim/world';
import { STAGE } from './column';

const t = (n: number): ThreadId => 'thread-f:' + n;
const box = (n: number): Facts[] => Array.from({ length: n }, (_, i) => mail(t(n - i), ['Work']));
const doc = (w: AppWorld): Document => w.gmail.doc;
const stage = (w: AppWorld): string | null => doc(w).documentElement.getAttribute(STAGE);
const row = (w: AppWorld, n: number): HTMLElement => {
  const el = w.gmail.homeRow(t(n))!;
  el.tabIndex = -1;
  return el;
};
/** Something of Gmail's beside its list. */
const put = (w: AppWorld, html: string): HTMLElement => {
  doc(w).body.insertAdjacentHTML('beforeend', html);
  return doc(w).body.lastElementChild as HTMLElement;
};
const at = (w: AppWorld): string => {
  const el = doc(w).activeElement;
  return !el || el === doc(w).body ? 'nowhere' : el.closest('tr.zA') ? "a row of Gmail's" : el.id || el.tagName.toLowerCase();
};
const key = (w: AppWorld, k: string): void => {
  const win = doc(w).defaultView!;
  for (const type of ['keydown', 'keyup']) (doc(w).activeElement ?? doc(w).body).dispatchEvent(new win.KeyboardEvent(type, { key: k, code: k, bubbles: true, cancelable: true, composed: true }) as unknown as Event);
};
function up(o: AppWorldOptions = {}): AppWorld {
  const w = appWorld(box(4), { quirks: { bySelf: 0 }, ...o });
  w.sched.advance(10_000);
  expect(stage(w)).toBe('list');
  return w;
}

afterEach(() => new Promise<void>((done) => setTimeout(done, 0)));

describe('the focus, with our list on show', () => {
  it('is nowhere after l and Escape, wherever Gmail had put it before, or puts it meanwhile or a moment later', () => {
    for (const when of ['before', 'meanwhile', 'later']) {
      const w = up();
      if (when === 'before') row(w, 3).focus();
      key(w, 'l');
      w.sched.advance(2000);
      expect(at(w), when).toBe(PICKER_ID);
      if (when === 'meanwhile') row(w, 3).focus();
      w.sched.advance(100);
      key(w, 'Escape');
      if (when === 'later') row(w, 3).focus();
      w.sched.advance(2000);
      expect([when, doc(w).getElementById(PICKER_ID), at(w)]).toEqual([when, null, 'nowhere']);
      w.dispose();
    }
  });

  it('is nowhere when Gmail gives it to a row after a change', () => {
    const w = up();
    key(w, 'e');
    w.sched.advance(1000);
    row(w, 2).focus();
    expect(at(w)).toBe('nowhere');
    w.dispose();
  });

  it("stays in Gmail's search box, where it was put back in the very event Gmail took it away with (caret.ts)", () => {
    const w = up();
    const win = doc(w).defaultView!;
    const field = doc(w).createElement('input');
    field.id = 'field';
    doc(w).body.append(field);
    field.focus();
    const back = (e: unknown): void => void ((e as FocusEvent).target !== field && field.focus());
    win.addEventListener('focusin', back as never, true);
    row(w, 2).focus();
    expect(at(w)).toBe('field');
    win.removeEventListener('focusin', back as never, true);
    w.dispose();
  });

  it.each<[string, (w: AppWorld) => HTMLElement]>([
    ['a search', (w) => put(w, '<input id="field">')],
    ['a message in a window of its own', (w) => put(w, '<div role="dialog"><div class="M9"><div id="field" contenteditable="true" tabindex="0"></div></div></div>').querySelector<HTMLElement>('#field')!],
  ])('goes straight back to %s someone is typing, and the next letters are no keys of our list', (_what, make) => {
    const w = up();
    const field = make(w);
    if (field.tagName === 'DIV') Object.defineProperty(field, 'isContentEditable', { value: true });
    key(w, 'e');
    w.sched.advance(20);
    // The user clicks into it, a moment before Gmail is done with the change.
    field.dispatchEvent(new (doc(w).defaultView!.MouseEvent)('mousedown', { bubbles: true }) as unknown as Event);
    field.focus();
    w.sched.advance(10);
    const heard: string[] = [];
    for (const type of ['blur', 'focus']) field.addEventListener(type, () => heard.push(type));
    row(w, 2).focus();
    expect([at(w), heard]).toEqual(['field', []]);
    for (const k of ['e', 'e', '#']) key(w, k);
    w.sched.advance(5000);
    expect(w.gmail.did.map((d) => `${d.op.type} ${d.ids}`)).toEqual([`archive ${t(4)}`]);
    w.dispose();
  });

  it('is nowhere where the user left the field themselves, in the very step in which Gmail gives it to a row', () => {
    for (const how of ['mousedown', 'keydown']) {
      const w = up();
      put(w, '<input id="field">').focus();
      const win = doc(w).defaultView!;
      doc(w).body.addEventListener(how, () => row(w, 2).focus(), { once: true });
      const e = how === 'keydown' ? new win.KeyboardEvent(how, { key: 'Escape', bubbles: true }) : new win.MouseEvent(how, { bubbles: true });
      (how === 'keydown' ? doc(w).activeElement! : doc(w).body).dispatchEvent(e as unknown as Event);
      expect([how, at(w)]).toEqual([how, 'nowhere']);
      w.dispose();
    }
  });

  it('is not given back to our picker as that closes', () => {
    const w = up();
    key(w, 'l');
    w.sched.advance(2000);
    expect(at(w)).toBe(PICKER_ID);
    // It closes by itself, with no key: the mail it was for is not on screen any more.
    w.app.core.show('home', 'list');
    row(w, 3).focus();
    w.sched.advance(100);
    row(w, 2).focus();
    w.sched.advance(100);
    expect([doc(w).getElementById(PICKER_ID), at(w)]).toEqual([null, 'nowhere']);
    w.dispose();
  });

  it("stays on a row of Gmail's where the user went to it with Tab, and where Gmail's own list is on show", () => {
    const w = up();
    key(w, 'Tab');
    row(w, 2).focus();
    expect(at(w)).toBe("a row of Gmail's");
    (doc(w).activeElement as HTMLElement).blur();
    w.sched.advance(1000);
    w.gmail.visit('sent');
    w.sched.advance(3000);
    expect(stage(w)).toBe('native');
    const own = doc(w).querySelector<HTMLElement>('div[role="main"] tr.zA')!;
    own.tabIndex = -1;
    own.focus();
    expect(at(w)).toBe("a row of Gmail's");
    w.dispose();
  });

  it('stays in the email that comes up, also where that has it before our list has gone', () => {
    const w = up();
    w.app.core.open(t(3));
    w.sched.advance(4000);
    const email = doc(w).querySelector<HTMLElement>('div[role="main"] .adn')!;
    email.tabIndex = -1;
    const root = doc(w).documentElement;
    const was = stage(w)!;
    root.setAttribute(STAGE, 'list');
    email.focus();
    root.setAttribute(STAGE, was);
    expect(doc(w).activeElement === email).toBe(true);
    w.dispose();
  });

  it("is Gmail's own again with bundles switched off", () => {
    const w = up();
    w.app.stop();
    row(w, 2).focus();
    expect(at(w)).toBe("a row of Gmail's");
    w.dispose();
  });
});
