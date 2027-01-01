/**
 * A reply being written under the email that is up, and the keys around it
 * (lib/engine/draft.ts, lib/engine/draftCaret.ts): nothing that was typed is
 * lost by a key of ours, and a draft never takes the reading keys away. The
 * page's box loses what was not saved when its email is left
 * (lib/fakepage/replyBox.ts).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Facts, ThreadId } from '../core/types';
import { HOST_ID, PANEL_ID, STAGE } from '../engine/column';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { Draft } from '../engine/draft';
import { longId } from '../engine/token';
import { GOES_MS } from '../engine/stays';
import { mail } from '../sim/world';
import { ROW } from './list';

const t = (n: number): ThreadId => 'thread-f:' + n;
const m = (n: number, labels: string[] = [], more: Partial<Facts> = {}): Facts => mail(t(n), labels, more);
const num = (id: string | null): string => (id ?? 'none').replace('thread-f:', '');
const doc = (w: AppWorld): Document => w.gmail.doc;
const stage = (w: AppWorld): string | null => doc(w).documentElement.getAttribute(STAGE);
const reading = (w: AppWorld): boolean => !!stage(w)?.startsWith('read');
/** What is on show, and the email Gmail has up. */
const at = (w: AppWorld): string => `${reading(w) ? 'the email' : stage(w)!.startsWith('list') ? 'our list' : stage(w)}, ${num(w.gmail.opened)}`;
const cursor = (w: AppWorld): string => num(w.app.core.view.cursor);
/** What was done to mail in Gmail. */
const did = (w: AppWorld): string[] => w.gmail.did.map((d) => `${d.op.type} ${d.ids.map(num).join(' ')}`);
const box = (w: AppWorld) => w.gmail.replies;
const saved = (w: AppWorld, n: number): string | undefined => box(w).saved.get(t(n));

let worlds: AppWorld[] = [];
/** An inbox of five that has been read, at rest, in which replies can be written. */
function up(o: AppWorldOptions = {}, mails = [m(5, ['Work']), m(4), m(3), m(2), m(1)]): AppWorld {
  const w = appWorld(mails, { ...o, quirks: { bySelf: 0, ...o.quirks } });
  worlds.push(w);
  w.gmail.replies.on = true;
  w.sched.advance(10_000);
  return w;
}
afterEach(() => {
  for (const w of worlds.splice(0)) w.dispose();
  return new Promise((done) => setTimeout(done, 0));
});

/** A key goes down and up where the browser's focus is. Returns whether Gmail heard of it. */
function key(w: AppWorld, k: string, o: { shift?: boolean; code?: string } = {}): boolean {
  const win = doc(w).defaultView!;
  let heard = false;
  const gmail = (): void => void (heard = true);
  doc(w).body.addEventListener('keydown', gmail);
  const code = o.code ?? (/^[a-z]$/i.test(k) ? 'Key' + k.toUpperCase() : k);
  for (const type of ['keydown', 'keyup']) (doc(w).activeElement ?? doc(w).body).dispatchEvent(new win.KeyboardEvent(type, { key: k, code, shiftKey: !!o.shift, bubbles: true, cancelable: true }) as unknown as Event);
  doc(w).body.removeEventListener('keydown', gmail);
  return heard;
}
function mouse(w: AppWorld, el: Element, types = ['pointerdown', 'mousedown', 'mouseup', 'click']): void {
  const win = doc(w).defaultView!;
  for (const type of types) el.dispatchEvent(new win.MouseEvent(type, { bubbles: true, cancelable: true, detail: 1, composed: true }) as unknown as Event);
}
/** The user clicks into the box. */
function into(w: AppWorld): HTMLElement {
  const editor = box(w).editor!;
  mouse(w, editor);
  editor.focus();
  return editor;
}
/** The user types where the caret is, a key every 50ms. '<' takes the last letter out again. */
function type(w: AppWorld, text: string): void {
  const win = doc(w).defaultView!;
  for (const c of text) {
    const editor = doc(w).activeElement as HTMLElement;
    expect(editor.getAttribute('contenteditable')).toBe('true');
    expect(key(w, c === '<' ? 'Backspace' : c), c).toBe(true);
    editor.textContent = c === '<' ? editor.textContent!.slice(0, -1) : editor.textContent + c;
    editor.dispatchEvent(new win.Event('input', { bubbles: true }) as unknown as Event);
    w.sched.advance(50);
  }
}
/** The email under the cursor is opened, and is up for a while. */
function open(w: AppWorld, n: number): void {
  w.app.core.open(t(n));
  w.sched.advance(3000);
  expect(at(w)).toBe(`the email, ${n}`);
}
/** The user opens a new box under it, by Gmail's key, and types this. */
function reply(w: AppWorld, text: string, by = 'r'): void {
  expect(key(w, by)).toBe(true);
  w.sched.advance(200);
  expect(doc(w).activeElement).toBe(box(w).editor);
  type(w, text);
}
/** The caret is taken out of the box: Gmail's Escape. */
function out(w: AppWorld): void {
  expect(key(w, 'Escape')).toBe(true);
  expect(doc(w).activeElement).toBe(doc(w).body);
}
/** The caret is taken out of the box by a click beside it: the box stays, also with nothing in it. */
function beside(w: AppWorld): void {
  mouse(w, doc(w).querySelector('h2.hP')!);
  (doc(w).activeElement as HTMLElement).blur();
}
const rowOf = (w: AppWorld, n: number): HTMLElement => doc(w).getElementById(HOST_ID)!.querySelector<HTMLElement>(`[${ROW}="${t(n)}"]`)!;
const panel = (w: AppWorld): ShadowRoot => doc(w).getElementById(PANEL_ID)!.shadowRoot!;
const entry = (w: AppWorld, key: string): HTMLElement => panel(w).querySelector<HTMLElement>(`.bun[data-key="${key}"]`)!;
/** What is on show and up at each moment in which that changed, for `ms`. */
function course(w: AppWorld, ms: number): string[] {
  const seen = [at(w)];
  for (let i = 0; i < ms; i += 10) {
    w.sched.advance(10);
    if (seen[seen.length - 1] !== at(w)) seen.push(at(w));
  }
  return seen;
}
const LAYOUTS = [
  ['alone', false],
  ['beside our list', true],
] as const;

describe.each(LAYOUTS)('an email with a reply that is not saved yet, %s', (_name, split) => {
  it.each([
    ['Escape', {}],
    ['ArrowLeft', {}],
    ['u', {}],
  ])('closes by %s once Gmail has saved it, and stays on show until then', (k) => {
    const w = up({ split });
    open(w, 4);
    reply(w, 'thanks');
    out(w);
    expect(key(w, k)).toBe(false);
    // The last key was 50ms ago: it is saved 2.06s after that one.
    const steps = course(w, 5000);
    expect(steps[0]).toBe('the email, 4');
    expect(steps.slice(1)).toEqual(['our list, 4', 'our list, none']);
    expect([saved(w, 4), box(w).lost, box(w).blank, box(w).discarded]).toEqual(['thanks', [], 0, []]);
    expect(cursor(w)).toBe('4');
  });

  it.each([
    ['j', '3'],
    ['k', '5'],
  ])('is left for the next one by %s once it is saved: the cursor is there at once', (k, next) => {
    const w = up({ split });
    open(w, 4);
    reply(w, 'thanks');
    out(w);
    expect(key(w, k)).toBe(false);
    expect([at(w), cursor(w)]).toEqual(['the email, 4', next]);
    w.sched.advance(1500);
    expect(at(w)).toBe('the email, 4');
    expect(course(w, 3000)).toEqual(['the email, 4', `the email, ${next}`]);
    expect([saved(w, 4), box(w).lost, box(w).blank]).toEqual(['thanks', [], 0]);
  });

  it.each([
    ['e', false, 'archive 4', split ? 'the email, 3' : 'our list, none'],
    ['d', false, 'trash 4', split ? 'the email, 3' : 'our list, none'],
    ['u', true, 'read 4', 'our list, none'],
  ])('%s (Shift: %s) waits for it, and is made then', (k, shift, change, then) => {
    const w = up({ split });
    open(w, 4);
    reply(w, 'thanks');
    out(w);
    expect(key(w, k, { shift })).toBe(false);
    expect(course(w, 1500)).toEqual(['the email, 4']);
    expect(did(w)).toEqual([]);
    const steps = course(w, 4000);
    // (Our list does not wait for Gmail to leave the email once it is saved.)
    if (then === 'our list, none') expect(steps).toEqual(['the email, 4', 'our list, 4', 'our list, none']);
    expect([did(w), at(w), saved(w, 4), box(w).lost, box(w).blank]).toEqual([[change], then, 'thanks', [], 0]);
  });

  it('a bundle or Home chosen in the panel waits for it', () => {
    for (const to of ['label:Work', 'home']) {
      const w = up({ split });
      open(w, 4);
      reply(w, 'thanks');
      mouse(w, entry(w, to));
      expect(w.app.core.view.key).toBe(to);
      expect(course(w, 1500)).toEqual(['the email, 4']);
      w.sched.advance(3000);
      expect([at(w), w.app.core.view.key, saved(w, 4), box(w).lost, box(w).blank]).toEqual(['our list, none', to, 'thanks', [], 0]);
    }
  });

  it.each([
    ["at once, by the Undo in Gmail's notice", 2500],
    ['by its id, once that notice is gone', 20_000],
  ])('z brings another mail back %s, and nothing happens to it', (_how, ms) => {
    const w = up({ split });
    open(w, 4);
    key(w, 'e');
    w.sched.advance(3000);
    if (!split) w.app.core.open(t(3));
    w.sched.advance(ms);
    expect([did(w), at(w)]).toEqual([['archive 4'], 'the email, 3']);
    reply(w, 'thanks');
    out(w);
    expect(key(w, 'z')).toBe(false);
    // (What Gmail does with its reader then is not known.)
    w.sched.advance(1500);
    expect(did(w)).toEqual(['archive 4']);
    expect(course(w, 30_000)).toEqual(['the email, 3']);
    expect([saved(w, 3), box(w).lost, box(w).blank]).toEqual(['thanks', [], 0]);
    key(w, 'Escape');
    w.sched.advance(10_000);
    expect([did(w), at(w), saved(w, 3), box(w).lost]).toEqual([['archive 4', 'inbox 4'], 'our list, none', 'thanks', []]);
  });

  it("Turn on, on the card that says that Gmail's shortcuts are off, waits for it", () => {
    const w = up({ split });
    open(w, 4);
    reply(w, 'thanks');
    out(w);
    mouse(w, panel(w).querySelector('.keys-off button')!);
    w.sched.advance(1000);
    expect([at(w), w.gmail.keys]).toEqual(['the email, 4', false]);
    // (They are turned on in Gmail's settings, and that leaves the email.)
    w.sched.advance(4000);
    expect([w.gmail.opened, w.gmail.keys, saved(w, 4), box(w).lost, box(w).blank]).toEqual([null, true, 'thanks', [], 0]);
  });

  it('z does nothing to it where Gmail never saves it, and is not lost', () => {
    const w = up({ split });
    open(w, 4);
    key(w, 'e');
    w.sched.advance(3000);
    if (!split) w.app.core.open(t(3));
    w.sched.advance(2500);
    box(w).online = false;
    reply(w, 'thanks');
    out(w);
    key(w, 'z');
    w.sched.advance(20_000);
    expect([did(w), at(w), box(w).text, box(w).lost, w.app.notice.told.length]).toEqual([['archive 4'], 'the email, 3', 'thanks', [], 0]);
    box(w).online = true;
    into(w);
    type(w, '!');
    out(w);
    key(w, 'Escape');
    w.sched.advance(20_000);
    expect([did(w), at(w), saved(w, 3), box(w).lost]).toEqual([['archive 4', 'inbox 4'], 'our list, none', 'thanks!', []]);
  });

  it('a Refresh, a star on it and a label leave it where it is', () => {
    const w = up({ split });
    open(w, 4);
    reply(w, 'thanks');
    out(w);
    key(w, 's');
    w.app.runner.refresh();
    w.sched.advance(1000);
    expect([did(w), at(w), box(w).text]).toEqual([['star 4'], 'the email, 4', 'thanks']);
    w.sched.advance(20_000);
    expect([at(w), saved(w, 4), box(w).lost]).toEqual(['the email, 4', 'thanks', []]);
  });

  it('is given up where Gmail never saves it: the email stays, with what was written in it, and the user goes on', () => {
    for (const k of ['Escape', 'j', 'k', 'home']) {
      const w = up({ split });
      open(w, 4);
      box(w).online = false;
      reply(w, 'thanks');
      out(w);
      if (k === 'home') mouse(w, entry(w, k));
      else key(w, k);
      w.sched.advance(3000);
      expect(at(w), k).toBe('the email, 4');
      w.sched.advance(20_000);
      expect([at(w), box(w).text, box(w).lost, box(w).discarded, w.app.core.view.open, cursor(w)], k).toEqual(['the email, 4', 'thanks', [], [], t(4), '4']);
      // The keys do what they always do. The next press waits for it once more.
      key(w, 's');
      w.sched.advance(1000);
      expect(did(w), k).toEqual(['star 4']);
      key(w, 'j');
      w.sched.advance(1000);
      expect(at(w), k).toBe('the email, 4');
      // The network is back: whatever is typed next is saved, with all of it.
      box(w).online = true;
      into(w);
      type(w, '!');
      out(w);
      key(w, 'Escape');
      w.sched.advance(5000);
      expect([at(w), saved(w, 4), box(w).lost], k).toEqual(['our list, none', 'thanks!', []]);
    }
  });

  it('a change to it that is given up is said to have failed, and is not made later', () => {
    for (const [k, words] of [['e', "Couldn't archive the conversation."], ['d', "Couldn't delete the conversation."]] as const) {
      const w = up({ split });
      open(w, 4);
      box(w).online = false;
      reply(w, 'thanks');
      out(w);
      key(w, k);
      w.sched.advance(4500);
      expect([did(w), at(w), box(w).text, w.app.core.view.open, w.app.notice.told.map((x) => x.words)], k).toEqual([[], 'the email, 4', 'thanks', t(4), [words]]);
      expect(rowOf(w, 4), k).toBeTruthy();
      box(w).online = true;
      into(w);
      type(w, '!');
      out(w);
      key(w, 'Escape');
      w.sched.advance(30_000);
      expect([did(w), at(w), box(w).lost], k).toEqual([[], 'our list, none', []]);
    }
  });

  it('typing on in the box gives the key up at once: whoever does that is not done with it', () => {
    for (const k of ['Escape', 'j']) {
      const w = up({ split });
      open(w, 4);
      reply(w, 'thanks');
      out(w);
      key(w, k);
      w.sched.advance(1000);
      into(w);
      type(w, ' a lot');
      expect([at(w), w.app.core.view.open], k).toEqual(['the email, 4', t(4)]);
      w.sched.advance(20_000);
      expect([at(w), saved(w, 4), box(w).lost], k).toEqual(['the email, 4', 'thanks a lot', []]);
    }
  });

  it('a save that began before the last key does not count', () => {
    const w = up({ split });
    box(w).savingMs = 400;
    open(w, 4);
    reply(w, 'thanks');
    w.sched.advance(2300);
    // "Draft saving…" is up for what was typed until then.
    expect(doc(w).querySelector('.oG')!.textContent).toBe('Draft saving\u2026');
    type(w, '!');
    out(w);
    key(w, 'Escape');
    w.sched.advance(1500);
    expect([at(w), saved(w, 4)]).toEqual(['the email, 4', 'thanks']);
    w.sched.advance(2500);
    expect([at(w), saved(w, 4), box(w).lost]).toEqual(['our list, none', 'thanks!', []]);
  });

  it('a save that takes long is waited for while Gmail says that it is on its way', () => {
    const w = up({ split });
    box(w).savingMs = 5000;
    open(w, 4);
    reply(w, 'thanks');
    out(w);
    key(w, 'Escape');
    w.sched.advance(6500);
    expect(at(w)).toBe('the email, 4');
    w.sched.advance(2000);
    expect([at(w), saved(w, 4), box(w).lost]).toEqual(['our list, none', 'thanks', []]);
  });

  it('a change to another mail that waits for the email to be left is not lost where it stays', () => {
    const w = up({ split: true });
    open(w, 4);
    box(w).online = false;
    reply(w, 'thanks');
    out(w);
    w.app.core.actOn([t(2)], { type: 'star', on: true });
    w.sched.advance(1000);
    for (let i = 0; i < 3; i++) {
      key(w, 'Escape');
      w.sched.advance(8000);
      expect([did(w), at(w), box(w).lost, w.app.notice.told.length]).toEqual([[], 'the email, 4', [], 0]);
    }
    box(w).online = true;
    into(w);
    type(w, '!');
    out(w);
    key(w, 'Escape');
    w.sched.advance(8000);
    expect([did(w), at(w), saved(w, 4), box(w).lost]).toEqual([['star 2'], 'our list, none', 'thanks!', []]);
  });

  it('the user who leaves it by one of Gmail\'s own ways meanwhile has the last word', () => {
    const w = up({ split });
    open(w, 4);
    reply(w, 'thanks');
    w.sched.advance(100);
    out(w);
    key(w, 'j');
    w.sched.advance(500);
    w.gmail.visit('inbox');
    w.sched.advance(6000);
    expect(at(w)).toBe('our list, none');
  });

  it.each([
    ['its list', 'inbox', ['the email, 4', 'our list, 4', 'our list, none']],
    ['another email', 'inbox/' + longId(t(3)), ['the email, 4', 'the email, 3']],
  ])("sent to %s by one of Gmail's own ways, Gmail stays with it, whatever its address says: so do we, and it goes there once it is saved", (_what, to, steps) => {
    const w = up({ split });
    open(w, 4);
    const own = w.gmail.address;
    reply(w, 'thanks');
    w.gmail.visit(to);
    expect(course(w, GOES_MS - 10)).toEqual(['the email, 4']);
    expect([w.gmail.address, w.app.core.view.open, box(w).text]).toEqual([to, t(4), 'thanks']);
    // (The address is the email's again before anything else is asked of Gmail.)
    w.sched.advance(30);
    expect(w.gmail.address).toBe(own);
    expect(course(w, 6000)).toEqual(steps);
    expect([w.gmail.address, saved(w, 4), box(w).lost, box(w).blank, did(w)]).toEqual([to, 'thanks', [], 0, []]);
  });

  it('the same where Gmail never saves it, or the user writes on: the email stays, its address is its own again, and keys work as ever', () => {
    for (const how of ['offline', 'writes on']) {
      const w = up({ split });
      open(w, 4);
      const own = w.gmail.address;
      box(w).online = how !== 'offline';
      reply(w, 'thanks');
      w.gmail.visit('inbox');
      if (how === 'offline') w.sched.advance(12_000);
      else for (let i = 0; i < 12; i++) type(w, '!!');
      expect([how, at(w), w.gmail.address, w.app.core.view.open, box(w).lost]).toEqual([how, 'the email, 4', own, t(4), []]);
      expect(box(w).text).toBe(how === 'offline' ? 'thanks' : 'thanks' + '!'.repeat(24));
      box(w).online = true;
      into(w);
      type(w, '.');
      out(w);
      key(w, 'e');
      w.sched.advance(6000);
      expect([did(w), at(w), box(w).lost]).toEqual([['archive 4'], split ? 'the email, 3' : 'our list, none', []]);
    }
  });
});

it('a letter costs no look at Gmail, and what the line under the box says does', () => {
  const w = up();
  open(w, 5);
  reply(w, 'a');
  // (Saved once: the line is there from then on.)
  w.sched.advance(5000);
  const looks = vi.spyOn(Draft.prototype, 'tend');
  type(w, 'nd so on');
  expect(looks).toHaveBeenCalledTimes(0);
  w.sched.advance(5000);
  expect(looks).toHaveBeenCalled();
  looks.mockRestore();
  expect(saved(w, 5)).toBe('and so on');
});

describe('a box that was just opened, with nothing typed in it', () => {
  it.each([
    ['r', 'Escape'],
    ['a', 'ArrowLeft'],
    ['f', 'u'],
  ])('is taken away by its own Discard button, and the email closes at once (%s, %s)', (by, k) => {
    for (const split of [false, true]) {
      const w = up({ split });
      open(w, 4);
      reply(w, '', by);
      if (by === 'f') expect(box(w).text).toContain('Forwarded');
      beside(w);
      key(w, k);
      expect(at(w)).toBe('our list, 4');
      w.sched.advance(3000);
      expect([at(w), box(w).blank, box(w).lost, box(w).discarded]).toEqual(['our list, none', 0, [], [{ id: t(4), text: '' }]]);
    }
  });

  it("also one opened by Gmail's own buttons, and by whichever key leaves the email", () => {
    for (const [k, then] of [['j', 'the email, 3'], ['e', 'our list, none']] as const) {
      const w = up();
      open(w, 4);
      mouse(w, doc(w).querySelector('.ams')!);
      w.sched.advance(300);
      beside(w);
      key(w, k);
      w.sched.advance(6000);
      expect([at(w), box(w).blank, box(w).lost, box(w).discarded.length]).toEqual([then, 0, [], 1]);
    }
  });

  it('with nothing in it Gmail says nothing of it, and nothing is waited for: the change is made once it is gone', () => {
    const w = up({ split: true });
    open(w, 4);
    reply(w, '');
    beside(w);
    key(w, 'e');
    w.sched.advance(120);
    expect([did(w), box(w).discarded.length]).toEqual([['archive 4'], 1]);
    w.sched.advance(1000);
    key(w, 'z');
    w.sched.advance(4000);
    expect(did(w)).toEqual(['archive 4', 'inbox 4']);
  });

  it("Gmail says that it discarded it, with an Undo: z after e is not that one's", () => {
    const w = up({ split: true });
    Object.assign(w.gmail.quirks, { noNotice: 1 });
    box(w).says = 250;
    open(w, 4);
    // (One with nothing in it at all goes without a word: a forward has the email in it.)
    reply(w, '', 'f');
    beside(w);
    key(w, 'e');
    w.sched.advance(1500);
    expect([did(w), box(w).discarded.length]).toEqual([['archive 4'], 1]);
    key(w, 'z');
    w.sched.advance(4000);
    // (Gmail has no Undo for that archive here: it is taken back by the mail's id, once its list is there.)
    key(w, 'Escape');
    w.sched.advance(20_000);
    expect([did(w), w.gmail.box.get(t(4))!.inbox]).toEqual([['archive 4', 'inbox 4'], true]);
  });

  it('nor is it where the email was only closed: z takes back the e before it, and the box stays away', () => {
    const w = up({ split: true });
    open(w, 4);
    key(w, 'e');
    w.sched.advance(3000);
    expect([did(w), at(w)]).toEqual([['archive 4'], 'the email, 3']);
    reply(w, '', 'f');
    beside(w);
    key(w, 'Escape');
    w.sched.advance(1500);
    expect([at(w), box(w).discarded.length]).toEqual(['our list, none', 1]);
    key(w, 'z');
    w.sched.advance(20_000);
    expect([did(w), box(w).text]).toEqual([['archive 4', 'inbox 4'], null]);
  });

  it('Escape in it takes it away, where one can see it, and the next Escape closes the email', () => {
    for (const split of [false, true])
      for (const by of ['r', 'f']) {
        const w = up({ split });
        open(w, 4);
        reply(w, '', by);
        expect(key(w, 'Escape')).toBe(false);
        w.sched.advance(40);
        expect([box(w).text, box(w).discarded, at(w), doc(w).activeElement === doc(w).body]).toEqual([null, [{ id: t(4), text: '' }], 'the email, 4', true]);
        w.sched.advance(2000);
        expect(at(w)).toBe('the email, 4');
        key(w, 'Escape');
        w.sched.advance(3000);
        expect([at(w), box(w).blank, box(w).discarded.length]).toEqual(['our list, none', 0, 1]);
      }
  });

  it('two in a row, however fast: the box goes once, and the email closes', () => {
    const w = up();
    open(w, 4);
    reply(w, '');
    key(w, 'Escape');
    key(w, 'Escape');
    w.sched.advance(3000);
    expect([at(w), box(w).discarded.length, box(w).blank]).toEqual(['our list, none', 1, 0]);
  });

  it("Escape in it is for a menu of Gmail's that is open first, and for the box with the next", () => {
    const w = up();
    open(w, 4);
    reply(w, '');
    doc(w).body.insertAdjacentHTML('beforeend', '<div role="listbox" id="names">x</div>');
    doc(w).getElementById('names')!.getBoundingClientRect = () => ({ width: 100, height: 100, left: 0, right: 100, top: 0, bottom: 100 }) as DOMRect;
    expect(key(w, 'Escape')).toBe(true);
    w.sched.advance(500);
    expect(box(w).text).toBe('');
  });

  it('stays while the user does something else: z', () => {
    const w = up({ split: true });
    open(w, 4);
    key(w, 'e');
    w.sched.advance(5000);
    expect(at(w)).toBe('the email, 3');
    reply(w, '');
    beside(w);
    key(w, 'z');
    w.sched.advance(1000);
    expect([did(w), at(w), box(w).text, box(w).discarded]).toEqual([['archive 4', 'inbox 4'], 'the email, 3', '', []]);
  });

  it('something was typed in it and taken out again: the same', () => {
    const w = up();
    open(w, 4);
    reply(w, 'no<<');
    out(w);
    key(w, 'Escape');
    w.sched.advance(1000);
    expect([at(w), box(w).blank, box(w).discarded.map((x) => x.text)]).toEqual(['our list, none', 0, ['']]);
  });

  it('is left alone where anything else was done in it, and once Gmail had any of it', () => {
    const w = up();
    open(w, 4);
    reply(w, '');
    mouse(w, doc(w).querySelector('.ajR')!);
    into(w);
    out(w);
    key(w, 'Escape');
    w.sched.advance(3000);
    expect([at(w), box(w).discarded]).toEqual(['our list, none', []]);
    open(w, 3);
    reply(w, 'no');
    w.sched.advance(4000);
    type(w, '<<');
    out(w);
    key(w, 'Escape');
    w.sched.advance(1000);
    expect(at(w)).toBe('the email, 3');
    w.sched.advance(4000);
    expect([at(w), box(w).discarded, box(w).lost]).toEqual(['our list, none', [], []]);
  });

  it.each([
    ['is something of the user\'s, and waited for until it is saved', true],
    ['holds nothing up for good where Gmail does not take it', false],
  ])('a file that is put to it %s', (_what, takes) => {
    const w = up();
    box(w).takesFiles = takes;
    open(w, 4);
    reply(w, '');
    const drop = new (doc(w).defaultView!.Event)('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(drop, 'dataTransfer', { value: { files: [{}] } });
    box(w).editor!.dispatchEvent(drop as unknown as Event);
    out(w);
    key(w, 'Escape');
    expect(course(w, 1500)).toEqual(['the email, 4']);
    w.sched.advance(4000);
    if (!takes) {
      expect(at(w)).toBe('the email, 4');
      w.sched.advance(26_000);
      key(w, 'Escape');
      w.sched.advance(1000);
    }
    expect([at(w), saved(w, 4), box(w).lost, box(w).discarded]).toEqual(['our list, none', takes ? '' : undefined, [], []]);
  });
});

describe('a saved draft that comes with its email', () => {
  const drafted = (o: AppWorldOptions = {}, mails?: Facts[]): AppWorld => {
    const w = up(o, mails);
    for (const n of [4, 3, 2]) box(w).saved.set(t(n), `Draft ${n}`);
    return w;
  };

  it('is never discarded, and holds nothing up', () => {
    for (const k of ['Escape', 'u', 'ArrowLeft']) {
      const w = drafted();
      open(w, 4);
      key(w, k);
      expect(at(w)).toBe('our list, 4');
      w.sched.advance(1000);
      expect([at(w), saved(w, 4), box(w).discarded, box(w).lost, box(w).blank]).toEqual(['our list, none', 'Draft 4', [], [], 0]);
    }
    // Also where r was pressed before it was there: that is Gmail's key for the box there is.
    const w = drafted();
    w.app.core.open(t(4));
    while (w.gmail.opened !== t(4)) w.sched.advance(10);
    key(w, 'r');
    w.sched.advance(1000);
    expect(doc(w).activeElement).toBe(box(w).editor);
    out(w);
    key(w, 'Escape');
    w.sched.advance(1000);
    expect([at(w), saved(w, 4), box(w).discarded]).toEqual(['our list, none', 'Draft 4', []]);
  });

  it('clicked into before Gmail puts the caret in it, it has the caret where the click put it', () => {
    const w = drafted();
    w.app.core.open(t(4));
    while (!box(w).editor) w.sched.advance(10);
    const editor = box(w).editor!;
    mouse(w, editor);
    editor.focus();
    doc(w).getSelection()!.collapse(editor.firstChild!, 5);
    w.sched.advance(1000);
    const { focusNode, focusOffset } = doc(w).getSelection()!;
    expect([doc(w).activeElement === editor, focusNode === editor.firstChild, focusOffset]).toEqual([true, true, 5]);
  });

  it('does not take the keys, whichever way of ours its email came up', () => {
    for (const split of [false, true]) {
      // (z never brings an email up: one that is up stays.)
      for (const [how, n] of [['Enter', 4], ['j', 3], ['e', 3], ['d', 3]] as const) {
        if (!split && how !== 'Enter' && how !== 'j') continue;
        const w = drafted({ split });
        w.app.core.show('inbox');
        w.app.core.move(1);
        key(w, 'Enter');
        w.sched.advance(4000);
        if (how !== 'Enter') key(w, how);
        // The caret goes into the draft some 150ms after it is up, and is back in the same step.
        for (let i = 0; i < 300; i++) {
          w.sched.advance(10);
          expect(doc(w).activeElement, how).not.toBe(box(w).editor ?? undefined);
        }
        expect(at(w), how).toBe(`the email, ${n}`);
        expect(key(w, 'j'), how).toBe(false);
        w.sched.advance(3000);
        expect([at(w), box(w).lost, saved(w, n)], how).toEqual([`the email, ${n - 1}`, [], `Draft ${n}`]);
      }
    }
  });

  it('has the caret as before once the user clicks into it, or presses any key that does not only read', () => {
    const w = drafted();
    open(w, 4);
    key(w, 'Escape');
    w.sched.advance(1000);
    w.app.core.open(t(4));
    while (!box(w).editor) w.sched.advance(10);
    into(w);
    type(w, ' more');
    expect(box(w).text).toBe('Draft 4 more');
    out(w);
    key(w, 'j');
    w.sched.advance(5000);
    expect([at(w), saved(w, 4)]).toEqual(['the email, 3', 'Draft 4 more']);
    key(w, 'Escape');
    w.sched.advance(1000);
    // r is Gmail's: the caret goes into the box there is, right after the email came up.
    w.app.core.open(t(2));
    while (!box(w).editor) w.sched.advance(10);
    expect(key(w, 'r')).toBe(true);
    w.sched.advance(130);
    expect(doc(w).activeElement).toBe(box(w).editor);
    type(w, '!');
    expect(box(w).text).toBe('Draft 2!');
  });

  it('Gmail puts the caret there long after its email came up: that is as Gmail has it', () => {
    const w = drafted();
    box(w).caretMs = 5000;
    open(w, 4);
    w.sched.advance(3000);
    expect(doc(w).activeElement).toBe(box(w).editor);
  });

  it('never has the caret out of sight: the keys are those of our list in front of it', () => {
    const w = drafted();
    box(w).caretMs = 60;
    w.app.core.show('inbox');
    w.app.core.move(1);
    // Enter, and Esc before it is up: it comes up behind our list.
    key(w, 'Enter');
    w.sched.advance(10);
    key(w, 'Escape');
    for (let i = 0; i < 300; i++) {
      w.sched.advance(10);
      expect([stage(w), doc(w).activeElement === box(w).editor && !!box(w).editor]).toEqual(['list', false]);
    }
    expect(key(w, 'j')).toBe(false);
    expect(cursor(w)).toBe('3');
  });

  it('nor in an email that is opened behind our list for a change to it', () => {
    const w = drafted({}, [m(5), m(4, [], { unread: false }), m(3)]);
    w.app.core.show('inbox');
    w.app.core.actOn([t(4)], { type: 'archive' });
    w.sched.advance(12_000);
    expect(did(w)).toEqual(['archive 4']);
    // (Gmail's own Undo is gone by now: it is brought back by its id.)
    expect(key(w, 'z')).toBe(false);
    let was = false;
    for (let i = 0; i < 500; i++) {
      w.sched.advance(10);
      was ||= w.gmail.visited === t(4) && !!box(w).editor;
      expect(doc(w).activeElement === box(w).editor && !!box(w).editor).toBe(false);
    }
    expect([was, did(w), box(w).discarded, saved(w, 4)]).toEqual([true, ['archive 4', 'inbox 4'], [], 'Draft 4']);
  });
});

describe("in a view of Gmail's own", () => {
  /** An email of Sent is up, with a reply just typed and the caret out of it. */
  function sent(): AppWorld {
    const w = up({}, [m(9, [], { inbox: false }), m(8, [], { inbox: false }), m(4, ['Work']), m(3)]);
    w.gmail.visit('sent');
    w.sched.advance(3000);
    mouse(w, doc(w).querySelector('div[role="main"] tr.zA .bog')!);
    w.sched.advance(3000);
    expect(at(w)).toBe('native, 9');
    reply(w, 'thanks');
    out(w);
    return w;
  }
  it.each<[string, (w: AppWorld) => void, string, string[]]>([
    ['Escape', (w) => key(w, 'Escape'), 'sent', []],
    ['the left arrow', (w) => key(w, 'ArrowLeft'), 'sent', []],
    ['d', (w) => key(w, 'd'), 'sent', ['trash 9']],
    ['a bundle in the panel', (w) => mouse(w, entry(w, 'label:Work')), 'inbox', []],
    ['g and i', (w) => (key(w, 'g'), key(w, 'i')), 'inbox', []],
    [
      'the More menu',
      (w) => {
        mouse(w, panel(w).querySelector('.dots')!);
        key(w, 'ArrowDown');
        key(w, 'Enter');
      },
      'starred',
      [],
    ],
    ["the view's own icon at the panel's foot", (w) => mouse(w, panel(w).querySelector('.view')!), 'sent', []],
  ])('%s leaves the email once Gmail has saved it', (_how, go, to, changes) => {
    const w = sent();
    go(w);
    w.sched.advance(1500);
    expect([w.gmail.opened, did(w), box(w).blank]).toEqual([t(9), [], 0]);
    w.sched.advance(4000);
    expect([w.gmail.opened, w.gmail.address, did(w), saved(w, 9), box(w).lost, box(w).blank]).toEqual([null, to, changes, 'thanks', [], 0]);
  });

  it('nothing leaves it where Gmail never saves it, and the next key goes about it anew', () => {
    const w = sent();
    box(w).online = false;
    key(w, 'Escape');
    w.sched.advance(20_000);
    expect([at(w), box(w).text, box(w).lost, box(w).blank]).toEqual(['native, 9', 'thanks', [], 0]);
    box(w).online = true;
    into(w);
    type(w, '!');
    out(w);
    key(w, 'Escape');
    w.sched.advance(5000);
    expect([at(w), saved(w, 9), box(w).lost]).toEqual(['native, none', 'thanks!', []]);
  });

  it('in the pane beside its list: the arrow down goes to the next email once it is saved', () => {
    const w = up({ split: true }, [m(9, [], { inbox: false }), m(8, [], { inbox: false }), m(4), m(3)]);
    w.gmail.keys = true;
    w.gmail.visit('sent');
    w.sched.advance(3000);
    const inPane = (): string => num(doc(w).querySelector('div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id') ?? null);
    key(w, 'ArrowRight');
    w.sched.advance(3000);
    expect(inPane()).toBe('9');
    // (The page has no box there of its own.)
    doc(w).querySelector('div[role="main"] h2.hP')!.insertAdjacentHTML('afterend', '<div class="M9"><div contenteditable="true"></div><span class="oG"></span></div>');
    const line = doc(w).querySelector('.oG')!;
    const editor = doc(w).querySelector<HTMLElement>('.M9 [contenteditable]')!;
    mouse(w, editor);
    editor.focus();
    type(w, 'thanks');
    editor.blur();
    key(w, 'ArrowDown');
    w.sched.advance(1000);
    expect(inPane()).toBe('9');
    line.textContent = 'Draft saving\u2026';
    w.sched.advance(200);
    line.textContent = 'Draft saved';
    w.sched.advance(1000);
    expect(inPane()).toBe('8');
  });

  it('one the user has left meanwhile is not left a second time', () => {
    const w = sent();
    mouse(w, entry(w, 'label:Work'));
    w.sched.advance(500);
    w.gmail.visit('starred');
    w.sched.advance(6000);
    expect(w.gmail.address).toBe('starred');
  });

  it('in that pane, the user clicks another email while the arrow down waits: that one stays', () => {
    const w = up({ split: true }, [9, 8, 7, 6].map((n) => m(n, [], { inbox: false })).concat(m(4), m(3)));
    w.gmail.keys = true;
    w.gmail.visit('sent');
    w.sched.advance(3000);
    const inPane = (): string => num(doc(w).querySelector('div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id') ?? null);
    key(w, 'ArrowRight');
    w.sched.advance(3000);
    doc(w).querySelector('div[role="main"] h2.hP')!.insertAdjacentHTML('afterend', '<div class="M9"><div contenteditable="true"></div><span class="oG"></span></div>');
    const editor = doc(w).querySelector<HTMLElement>('.M9 [contenteditable]')!;
    mouse(w, editor);
    editor.focus();
    type(w, 'thanks');
    editor.blur();
    key(w, 'ArrowDown');
    w.sched.advance(500);
    expect(inPane()).toBe('9');
    mouse(w, doc(w).querySelectorAll('div[role="main"] tr.zA .bog')[2]!);
    w.sched.advance(6000);
    expect(inPane()).toBe('7');
  });
});

describe('a new message in a window at the corner', () => {
  /** Gmail's window for it, with something typed in it that nobody says is saved. */
  function compose(w: AppWorld): HTMLElement {
    doc(w).body.insertAdjacentHTML('beforeend', '<div role="dialog" class="AD"><div class="M9"><input name="subjectbox"><div role="textbox" contenteditable="true"></div></div></div>');
    const el = doc(w).body.lastElementChild as HTMLElement;
    el.getBoundingClientRect = () => ({ height: 400, width: 500 }) as DOMRect;
    const editor = el.querySelector<HTMLElement>('[contenteditable]')!;
    mouse(w, editor);
    editor.focus();
    type(w, 'je<k');
    return editor;
  }

  it.each(LAYOUTS)('keys in it are Gmail\'s, keys outside it are ours, and it stays from email to email (%s)', (_how, split) => {
    const w = up({ split });
    open(w, 4);
    const editor = compose(w);
    expect(key(w, 'Escape')).toBe(true);
    w.sched.advance(3000);
    expect([at(w), did(w), editor.textContent]).toEqual(['the email, 4', [], 'jk']);
    // The user clicks into the email and reads on.
    editor.blur();
    // (Nothing is waited for on its account.)
    expect(key(w, 'j')).toBe(false);
    w.sched.advance(1500);
    expect(at(w)).toBe('the email, 3');
    key(w, 'e');
    w.sched.advance(6000);
    expect(did(w)).toEqual(['archive 3']);
    w.app.core.open(t(2));
    w.sched.advance(3000);
    expect(key(w, 'Escape')).toBe(false);
    w.sched.advance(1500);
    expect([at(w), editor.isConnected, editor.textContent, box(w).discarded]).toEqual(['our list, none', true, 'jk', []]);
  });

  it('keeps the caret while the user types in it and an email with a saved draft comes up', () => {
    const w = up();
    for (const n of [4, 3]) box(w).saved.set(t(n), 'Draft');
    const editor = compose(w);
    w.app.core.open(t(4));
    for (let i = 0; i < 400; i++) {
      w.sched.advance(10);
      expect(doc(w).activeElement).toBe(editor);
    }
    expect([at(w), box(w).editor?.isConnected]).toEqual(['the email, 4', true]);
    type(w, '!');
    expect([editor.textContent, box(w).text]).toEqual(['jk!', 'Draft']);
  });
});

describe('Escape in a box with something in it', () => {
  it('takes the caret out of all of it, whatever part of it Gmail leaves the focus on, and the next one closes the email', () => {
    for (const lingers of [false, true]) {
      const w = up();
      box(w).lingers = lingers;
      open(w, 4);
      reply(w, 'words');
      w.sched.advance(5000);
      expect(key(w, 'Escape')).toBe(true);
      w.sched.advance(10);
      expect([doc(w).activeElement === doc(w).body, box(w).text, at(w)]).toEqual([true, 'words', 'the email, 4']);
      key(w, 'Escape');
      w.sched.advance(3000);
      expect([at(w), saved(w, 4)]).toEqual(['our list, none', 'words']);
    }
  });
});
