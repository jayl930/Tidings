/**
 * What waits only because an email is up is told to Gmail while it is up, in
 * a quiet moment: Gmail leaves the email and comes back, and the user sees
 * none of it (the trip in lib/core/runner.ts, lib/engine/quiet.ts,
 * lib/screen/stay.ts).
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { Port } from '../core/port';
import type { Facts, ThreadId } from '../core/types';
import { OURS_LOADS, STAGE } from '../engine/column';
import { STILL_ID } from '../engine/emailStill';
import { isOurs } from '../engine/press';
import { CLICKED_MS, QUIET_MS } from '../engine/quiet';
import { owedIn, owedNotesIn } from '../fakepage/neighbours';
import { gmailLongId } from '../fakepage/page';
import { LONG_MS } from '../screen/reading';
import { REST_MS } from '../screen/stay';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';

/** So long after the head of an email is up a frame with its text was painted, ms: two frames. */
const PAINTS = 35;

const t = (n: number): ThreadId => 'thread-f:' + n;
const num = (id: ThreadId | null): string => id?.slice(9) ?? '-';
const MAILS: Facts[] = [6, 5, 4, 3, 2, 1].map((n) => mail(t(n), n % 2 ? ['Work'] : []));

const worlds: AppWorld[] = [];
afterEach(() => worlds.splice(0).forEach((w) => w.dispose()));
/** The page has no layout: the texts of its emails, and of their pictures, stand 200px down in what scrolls them, and go up with that. */
function scrolling(w: AppWorld): void {
  const proto = w.gmail.doc.defaultView!.HTMLElement.prototype as unknown as HTMLElement;
  const { getBoundingClientRect } = proto;
  proto.getBoundingClientRect = function (this: HTMLElement): DOMRect {
    const by = this.matches('div.a3s') ? this.closest('div.Tm') : null;
    return by ? ({ top: 200 - by.scrollTop, bottom: 3000 - by.scrollTop } as DOMRect) : getBoundingClientRect.call(this);
  };
  worlds.push({ dispose: () => void (proto.getBoundingClientRect = getBoundingClientRect) } as AppWorld);
}
function tab(mails: readonly Facts[] = MAILS, o: AppWorldOptions = {}): AppWorld {
  const w = appWorld(mails, { split: true, quirks: { bySelf: 0 }, ...o });
  worlds.push(w);
  w.sched.advance(10_000);
  return w;
}
function key(w: AppWorld, ...keys: string[]): void {
  const { doc } = w.gmail;
  for (const k of keys) for (const type of ['keydown', 'keyup']) doc.body.dispatchEvent(new (doc.defaultView!.KeyboardEvent)(type, { key: k, code: k, bubbles: true, cancelable: true }) as unknown as Event);
}
const inbox = (w: AppWorld): string => w.gmail.query('inbox').map((f) => num(f.id)).join(' ');
const did = (w: AppWorld): string => w.gmail.did.map((d) => `${d.op.type} ${d.ids.map(num).join(' ')}`).join(', ');
const still = (w: AppWorld): HTMLElement | null => w.gmail.doc.getElementById(STILL_ID);
const ALL = '6 5 4 3 2 1';
/** How much is written down for the next tab. */
const noted = (w: AppWorld): number => owedIn(w.gmail.doc.defaultView!.localStorage).length;

/** Which email the user sees, in Gmail's reader or in the picture of it: each once, over the next `ms`. */
function sees(w: AppWorld, ms: number): string {
  const seen: string[] = [];
  for (let i = 0; i < ms; i += 5) {
    w.sched.advance(5);
    const at = still(w) ? num(w.app.core.rows('inbox').find((id) => still(w)!.textContent!.includes(w.gmail.box.get(id)!.subject)) ?? null) : num(w.app.engine.showing());
    if (seen[seen.length - 1] !== at) seen.push(at);
  }
  return seen.join(' ');
}
/** The email 6 is up, 6 and 5 are archived by e, and brought back by z once Gmail's own Undo for them is gone: 4 is up all the while, and Gmail has both archived. */
function broughtBack(mails: readonly Facts[] = MAILS, o: AppWorldOptions = {}): AppWorld {
  const w = tab(mails, o);
  w.app.core.open(t(6));
  w.sched.advance(1500);
  for (let i = 0; i < 2; i++) {
    key(w, 'e');
    // (Each of them is seen before it goes.)
    w.sched.advance(2500);
  }
  w.sched.advance(60_000);
  key(w, 'z');
  w.sched.advance(100);
  key(w, 'z');
  expect([inbox(w), num(w.gmail.opened), w.app.core.rows('inbox').map(num).join(' ')]).toEqual(['4 3 2 1', '4', ALL]);
  return w;
}

const HEAD = 'div[role="main"] h2.hP';
const click = (w: AppWorld, at: string): void => {
  for (const type of ['mousedown', 'mouseup', 'click']) w.gmail.doc.querySelector(at)!.dispatchEvent(new (w.gmail.doc.defaultView!.MouseEvent)(type, { bubbles: true }) as unknown as Event);
};
/** The page is told to have changed. */
const touched = (w: AppWorld): void => (w.gmail as unknown as { touch(el: Node): void }).touch(w.gmail.doc.body);
/** The message that is up is folded, or unfolded. */
const folds = (w: AppWorld, on: boolean): void => void (w.gmail.doc.querySelector<HTMLElement>('div[role="main"] div.a3s')!.style.display = on ? 'none' : '');

describe('what waits because an email is up', () => {
  it('goes to Gmail in a quiet moment, all of it in one go, and the email stays to be seen', () => {
    const w = broughtBack();
    w.sched.advance(QUIET_MS - 50);
    expect([inbox(w), w.gmail.opened]).toEqual(['4 3 2 1', t(4)]);
    const opened: string[] = [];
    for (let i = 0; i < 4000; i += 5) {
      w.sched.advance(5);
      const at = num(w.gmail.opened);
      if (opened[opened.length - 1] !== at) opened.push(at);
      expect(still(w) !== null || w.app.engine.showing() === t(4), `at ${i}`).toBe(true);
    }
    expect([inbox(w), num(w.gmail.opened), num(w.app.core.view.open), still(w)]).toEqual([ALL, '4', '4', null]);
    // (Never back at the email in between.)
    expect(opened.filter((at) => at === '4')).toHaveLength(2);
    expect(did(w)).toBe('archive 6, archive 5, inbox 5, inbox 6');
    w.sched.advance(20_000);
    expect([w.app.runner.away, noted(w), w.gmail.did.length]).toEqual([false, 0, 4]);
  });

  it('mail nobody has read is unread afterwards, and the email that is up is read', () => {
    const w = tab(MAILS.map((f) => ({ ...f, unread: true })));
    w.app.core.actOn([t(3)], { type: 'archive' });
    w.sched.advance(3000);
    w.app.core.open(t(6));
    w.sched.advance(4000);
    w.app.core.undo();
    expect(inbox(w)).toBe('6 5 4 2 1');
    w.app.runner.quiet(true);
    expect(sees(w, 6000)).toBe('6');
    expect([inbox(w), w.gmail.box.get(t(3))!.unread, w.app.core.facts(t(3))!.unread, w.gmail.box.get(t(6))!.unread]).toEqual([ALL, true, true, false]);
  });

  it('at once in a tab nobody looks at', () => {
    const w = broughtBack();
    w.sight(false);
    w.sched.advance(700);
    expect(inbox(w)).not.toBe('4 3 2 1');
    w.sched.advance(2500);
    expect([inbox(w), num(w.gmail.opened)]).toEqual([ALL, '4']);
  });

  it.each([
    ['j', '5 4 3 2 1 6'],
    ['e', '3'],
    ['Escape', '-'],
    ['z', '4'],
  ])('%s in the middle of it counts at once, and what Gmail was not told goes later', (k) => {
    const took: number[] = [];
    for (const after of [20, 250, 500]) {
      const w = broughtBack();
      for (let i = 0; i < 3000 && !still(w); i += 5) w.sched.advance(5);
      expect(still(w)).not.toBeNull();
      w.sched.advance(after);
      const was = w.app.core.view.open;
      key(w, k);
      if (k === 'z') expect(w.app.core.view.open).toBe(was);
      else expect([k, w.app.core.view.open === was]).toEqual([k, false]);
      const { open } = w.app.core.view;
      let ms = 0;
      while (w.gmail.opened !== open && ms < 3000) (w.sched.advance(10), (ms += 10));
      took.push(ms);
      w.sched.advance(8000);
      expect([after, inbox(w).includes('6'), inbox(w).includes('5'), num(w.gmail.opened), still(w)]).toEqual([after, true, true, num(open), null]);
      expect(inbox(w).includes('4')).toBe(k !== 'e');
      w.dispose();
      worlds.pop();
    }
    expect(Math.max(...took), JSON.stringify(took)).toBeLessThan(1000);
  });

  /** What stands in the place of the email at this moment: the one Gmail has up, a picture of one (pale: on its way out), or nothing. */
  function place(w: AppWorld): string {
    const { doc } = w.gmail;
    if (doc.documentElement.getAttribute(STAGE) !== 'read-split') return 'nothing';
    const el = still(w);
    if (!el) return num(w.gmail.opened);
    const parts = [...el.querySelectorAll<HTMLElement>('*')];
    return `${num(MAILS.find((f) => el.textContent!.includes(f.subject))?.id ?? null)}${parts.some((x) => x.style.opacity === '0.4') ? ' pale' : ' as it is'}`;
  }
  const clickRow = (w: AppWorld, id: ThreadId): void => {
    const { doc } = w.gmail;
    const row = doc.querySelector<HTMLElement>(`#tidings-list [data-tidings-row="${id}"]`)!;
    for (const type of ['mousedown', 'mouseup', 'click']) row.dispatchEvent(new (doc.defaultView!.MouseEvent)(type, { bubbles: true, cancelable: true }) as unknown as Event);
  };

  // (What e does is told in Gmail's list, which it is on its way to at the first of these moments: 0.11 to 0.39s.)
  it.each<[string, (w: AppWorld) => void, number]>([
    ['j', (w) => key(w, 'j'), 100],
    ['e', (w) => key(w, 'e'), 450],
    ['a click', (w) => clickRow(w, t(3)), 100],
  ])('%s in the middle of it: the email stays until the next one can be read, pale once that takes long, and Gmail goes there at once', (_, does, soon) => {
    // (On its way to its list, there, at the first of the two, and on its way back.)
    for (const after of [0, 60, 250, 450, 700]) {
      const w = broughtBack();
      for (let i = 0; i < 3000 && !still(w); i += 5) w.sched.advance(5);
      w.sched.advance(after);
      if (!still(w)) continue;
      const { port } = w.app.runner as unknown as { port: Port };
      const [open, asked]: [Port['open'], string[]] = [port.open.bind(port), []];
      port.open = (id, ...more) => (asked.push(num(id)), open(id, ...more));
      does(w);
      expect([after, num(w.app.core.view.open), place(w)]).toEqual([after, '3', '4 as it is']);
      const [seen, went]: [string[], string[]] = [[place(w)], []];
      let [sent, full] = [0, 0];
      for (let ms = 0; ms < 1500 && seen.at(-1) !== '3'; ms += 2) {
        w.sched.advance(2);
        if (seen.at(-1) !== place(w)) seen.push(place(w));
        if (place(w) === '4 as it is') full = ms + 2;
        const at = w.gmail.address;
        if (went.at(-1) !== at) went.push(at);
        if (!sent && at === `inbox/${gmailLongId(t(3))}`) sent = ms;
      }
      expect([after, seen]).toEqual([after, ['4 as it is', ...(seen.length > 2 ? ['4 pale'] : []), '3']]);
      expect(full, `${after}`).toBeLessThanOrEqual(LONG_MS);
      expect(went, `${after}`).not.toContain(`inbox/${gmailLongId(t(4))}`);
      expect(asked, `${after}`).not.toContain('4');
      expect(sent, `${after}: ${went.join(', ')}`).toBeLessThan(soon);
      w.dispose();
      worlds.pop();
    }
  });

  it('a click a moment after the mouse moved, with Gmail told of the change and not done with it: it never goes back to the email they leave', () => {
    const w = broughtBack();
    for (let i = 0; i < 3000 && !still(w); i += 5) w.sched.advance(5);
    const n = w.gmail.did.length;
    while (w.gmail.did.length === n) w.sched.advance(1);
    expect(w.gmail.address).toMatch(/^all/);
    w.app.runner.quiet(false);
    w.sched.advance(10);
    clickRow(w, t(3));
    const went = new Set<string>();
    while (w.gmail.opened !== t(3)) (w.sched.advance(1), went.add(w.gmail.address));
    expect([...went]).not.toContain(`inbox/${gmailLongId(t(4))}`);
    // (A frame with its text is painted.)
    w.sched.advance(PAINTS);
    expect(place(w)).toBe('3');
  });

  it("Gmail's sign that it loads is out of sight all the while: the email is on show, and nobody waits for what Gmail loads", () => {
    const w = broughtBack();
    let away = false;
    for (let i = 0; i < QUIET_MS + 4000; i += 5) {
      w.sched.advance(5);
      away ||= w.app.runner.away;
      expect(w.gmail.doc.documentElement.hasAttribute(OURS_LOADS), `at ${i}`).toBe(true);
    }
    expect([away, inbox(w)]).toEqual([true, ALL]);
    w.dispose();
  });

  it('what is left of it waits until the next email was up for a while, and goes in one trip then', () => {
    const w = broughtBack();
    for (let i = 0; i < 3000 && !still(w); i += 5) w.sched.advance(5);
    key(w, 'j');
    let ms = 0;
    while (w.gmail.opened !== t(3)) (w.sched.advance(5), (ms += 5));
    const n = w.gmail.did.length;
    // (The email is there, and nothing stands over it once a frame with its text was painted.)
    w.sched.advance(PAINTS);
    expect(sees(w, REST_MS - 100 - PAINTS)).toBe('3');
    expect([still(w), w.gmail.did.length, w.gmail.opened]).toEqual([null, n, t(3)]);
    w.sched.advance(400);
    expect(still(w)).not.toBeNull();
    const opened = new Set<string>();
    for (let i = 0; i < 4000; i += 5) (w.sched.advance(5), opened.add(num(w.gmail.opened)));
    expect([inbox(w), num(w.gmail.opened), still(w)]).toEqual([ALL, '3', null]);
    expect(sees(w, 10_000)).toBe('3');
  });

  it('in a tab nobody looks at it does not wait for that', () => {
    const w = broughtBack();
    for (let i = 0; i < 3000 && !still(w); i += 5) w.sched.advance(5);
    key(w, 'j');
    while (w.gmail.opened !== t(3)) w.sched.advance(5);
    w.sight(false);
    w.sched.advance(2500);
    expect(inbox(w)).toBe(ALL);
  });

  it('while Gmail is away the links of the email open, its text can be selected, and it stays for as long as that takes', () => {
    const w = broughtBack();
    const { doc } = w.gmail;
    const text = doc.querySelector('div[role="main"] h2.hP')!.closest('div.Tm')!.querySelector('div.a3s')!;
    text.innerHTML = '<p>words</p><a href="https://example.com/" target="_blank">page</a><a href="mailto:someone@example.com" target="_blank">mail</a>';
    for (let i = 0; i < 3000 && !still(w); i += 5) w.sched.advance(5);
    const { MouseEvent } = doc.defaultView!;
    let past = 0;
    doc.addEventListener('click', () => past++);
    /** Whether the browser does what a press there does by itself. */
    const goes = (what: string, type: string): boolean => still(w)!.querySelector(what)!.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true }) as unknown as Event);
    expect([goes('div.a3s a[href^="https"]', 'click'), goes('div.a3s a[href^="mailto"]', 'click'), goes('h2.hP', 'click'), past]).toEqual([true, false, false, 0]);
    expect([goes('div.a3s p', 'mousedown'), goes('h2.hP', 'mousedown')]).toEqual([true, false]);
    w.app.runner.quiet(false);
    w.sched.advance(3000);
    expect([still(w) !== null, num(w.gmail.opened)]).toEqual([true, '4']);
    doc.getSelection()!.selectAllChildren(still(w)!.querySelector('div.a3s p')!);
    doc.body.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }) as unknown as Event);
    w.sched.advance(3000);
    expect(still(w)).not.toBeNull();
    // (A press beside it drops it.)
    goes('h2.hP', 'mousedown');
    doc.getSelection()!.removeAllRanges();
    doc.dispatchEvent(new (doc.defaultView!.Event)('selectionchange') as unknown as Event);
    doc.body.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }) as unknown as Event);
    w.sched.advance(1000);
    expect([still(w), num(w.gmail.opened)]).toEqual([null, '4']);
  });

  /** The user's mouse on the picture. False: the browser is not to do anything of its own. */
  const pressStill = (w: AppWorld, at: string): boolean => {
    const { MouseEvent } = w.gmail.doc.defaultView!;
    return ['mousedown', 'mouseup', 'click'].map((type) => still(w)!.querySelector(at)!.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true }) as unknown as Event)).at(-1)!;
  };
  const toPicture = (w: AppWorld): void => {
    for (let i = 0; i < 6000 && !(still(w) && w.app.engine.showing() !== t(4)); i += 5) w.sched.advance(5);
    expect([still(w) !== null, num(w.app.engine.showing()) === '4']).toEqual([true, false]);
  };

  it('what is pressed meanwhile that only Gmail can answer for is pressed in the email once that is there again: Reply, a button over it, an address', () => {
    const w = broughtBack();
    const { doc } = w.gmail;
    w.gmail.replies.on = true;
    // (Up once more, with the buttons under it. An address the picture has no answer for.)
    key(w, 'j');
    w.sched.advance(2000);
    key(w, 'k');
    w.sched.advance(2000);
    const heard: string[] = [];
    doc.addEventListener('click', (e) => void heard.push(`${(e.target as Element).textContent} in ${num(w.gmail.opened)}`));
    toPicture(w);
    expect(pressStill(w, '.ams.bkH')).toBe(false);
    expect([w.gmail.replies.editor, heard]).toEqual([null, []]);
    w.sched.advance(3000);
    expect([still(w), num(w.gmail.opened), num(w.app.core.view.open), heard, w.gmail.replies.editor !== null]).toEqual([null, '4', '4', ['Reply in 4'], true]);
    // (What the trip was for waits until they are done with the reply.)
    expect(w.app.core.failures()).toEqual([]);
  });

  it('nor does it go to another email: the user has gone on by then', () => {
    for (const on of [(w: AppWorld) => key(w, 'j'), (w: AppWorld) => key(w, 'e'), (w: AppWorld) => key(w, 'Escape')]) {
      const w = broughtBack();
      const { doc } = w.gmail;
      toPicture(w);
      const archives = 'div.aeH .T-I[title="Archive"]';
      pressStill(w, archives);
      let heard = 0;
      doc.addEventListener('mousedown', (e) => void ((e.target as Element).closest('[act="7"]') && !isOurs(e) && heard++));
      on(w);
      w.sched.advance(9000);
      expect(heard).toBe(0);
    }
  });

  it('Archive over the picture archives that email, and Space reads on in it', () => {
    const w = broughtBack();
    toPicture(w);
    const { HTMLElement: El } = w.gmail.doc.defaultView as unknown as { HTMLElement: typeof HTMLElement };
    const told: string[] = [];
    El.prototype.scrollBy = function (this: HTMLElement) {
      told.push(still(w)?.contains(this) ? 'the picture' : 'something else');
    } as typeof El.prototype.scrollBy;
    try {
      key(w, ' ');
      expect(told).toEqual(['the picture']);
      pressStill(w, 'div.aeH .T-I[title="Archive"]');
      w.sched.advance(20_000);
      expect([inbox(w), num(w.app.core.view.open), num(w.gmail.opened)]).toEqual(['6 5 3 2 1', '3', '3']);
      // (Not in one they have gone on from.)
      key(w, 'j');
      w.sched.advance(30);
      key(w, ' ');
      expect(told).toHaveLength(1);
    } finally {
      Reflect.deleteProperty(El.prototype, 'scrollBy');
    }
  });

  it('not while the user has something going on in the email: it goes once that is left', () => {
    const busy: [string, (w: AppWorld) => void][] = [
      ['a message was folded there', (w) => (click(w, HEAD), folds(w, true))],
      ['text is selected', (w) => w.gmail.doc.getSelection()!.selectAllChildren(w.gmail.doc.querySelector('div[role="main"] h2.hP')!)],
      ['the caret is in a field', (w) => {
        const field = w.gmail.doc.body.appendChild(w.gmail.doc.createElement('input'));
        field.focus();
      }],
      ['a reply is open', (w) => {
        const el = w.gmail.doc.createElement('div');
        el.className = 'M9';
        el.innerHTML = '<div contenteditable="true"></div>';
        w.gmail.doc.querySelector('div[role="main"] h2.hP')!.parentElement!.append(el);
      }],
    ];
    for (const [what, does] of busy) {
      const w = broughtBack();
      does(w);
      w.sched.advance(8000);
      expect([what, inbox(w), num(w.gmail.opened)]).toEqual([what, '4 3 2 1', '4']);
      w.gmail.doc.querySelector('.M9')?.remove();
      (w.gmail.doc.activeElement as HTMLElement | null)?.blur();
      key(w, 'Escape');
      w.sched.advance(8000);
      expect([what, inbox(w)]).toEqual([what, ALL]);
    }
  });

  it('nor while a button of the mouse is down in it, however long: what they hold stays under their hand', () => {
    const w = broughtBack();
    const press = (type: string): void => void w.gmail.doc.querySelector('div[role="main"] div.a3s')!.dispatchEvent(new (w.gmail.doc.defaultView!.MouseEvent)(type, { bubbles: true }) as unknown as Event);
    press('mousedown');
    for (let i = 0; i < 10_000; i += 5) {
      w.sched.advance(5);
      expect([num(w.gmail.opened), still(w)], `at ${i}`).toEqual(['4', null]);
    }
    press('mouseup');
    w.sched.advance(CLICKED_MS + 4000);
    expect([inbox(w), num(w.gmail.opened), still(w)]).toEqual([ALL, '4', null]);
  });

  it('what the user did there and is over is no reason to wait: a click, a reply given up, a message folded and unfolded', () => {
    const over: [string, (w: AppWorld) => void, number][] = [
      ['a click', (w) => click(w, HEAD), CLICKED_MS],
      ['a reply given up', (w) => {
        w.gmail.replies.on = true;
        key(w, 'r');
        w.sched.advance(5000);
        expect(w.gmail.doc.querySelector('div[role="main"] .M9')).not.toBeNull();
        expect(inbox(w)).toBe('4 3 2 1');
        for (const type of ['mousedown', 'mouseup', 'click']) w.gmail.doc.querySelector('.M9 .oh')!.dispatchEvent(new (w.gmail.doc.defaultView!.MouseEvent)(type, { bubbles: true }) as unknown as Event);
      }, CLICKED_MS],
      ['folded, and unfolded again', (w) => (click(w, HEAD), folds(w, true), click(w, HEAD), folds(w, false)), CLICKED_MS],
      ['a key that Gmail does nothing at', (w) => key(w, 'n'), QUIET_MS],
    ];
    for (const [what, does, ms] of over) {
      const w = broughtBack();
      does(w);
      w.sched.advance(ms - 50);
      expect([what, inbox(w), still(w)]).toEqual([what, '4 3 2 1', null]);
      w.sched.advance(3000);
      expect([what, inbox(w), num(w.gmail.opened), num(w.app.core.view.open), noted(w)]).toEqual([what, ALL, '4', '4', 0]);
    }
  });

  it('it is asked again as soon as the reason is gone, also where nobody touched anything for that', () => {
    const reasons: [string, (w: AppWorld) => void, (w: AppWorld) => void][] = [
      ['selected text', (w) => w.gmail.doc.getSelection()!.selectAllChildren(w.gmail.doc.querySelector(HEAD)!), (w) => {
        w.gmail.doc.getSelection()!.removeAllRanges();
        w.gmail.doc.dispatchEvent(new (w.gmail.doc.defaultView!.Event)('selectionchange') as unknown as Event);
      }],
      ['the caret', (w) => w.gmail.doc.body.appendChild(w.gmail.doc.createElement('input')).focus(), (w) => (w.gmail.doc.activeElement as HTMLElement).blur()],
      ['a box of a reply', (w) => {
        w.gmail.doc.querySelector(HEAD)!.parentElement!.insertAdjacentHTML('beforeend', '<div class="M9"><div contenteditable="true"></div></div>');
      }, (w) => (w.gmail.doc.querySelector('.M9')!.remove(), touched(w))],
      ['a message that is folded', (w) => (click(w, HEAD), folds(w, true)), (w) => (folds(w, false), touched(w))],
    ];
    for (const [what, begins, ends] of reasons) {
      const w = broughtBack();
      begins(w);
      w.sched.advance(8000);
      expect([what, inbox(w), num(w.gmail.opened)]).toEqual([what, '4 3 2 1', '4']);
      ends(w);
      w.sched.advance(1500);
      expect([what, inbox(w)]).toEqual([what, ALL]);
      w.sched.advance(1500);
      expect([what, num(w.gmail.opened), noted(w)]).toEqual([what, '4', 0]);
    }
  });

  it('until then a change to the page has that one reason asked for, and nothing else', () => {
    const w = broughtBack();
    click(w, HEAD);
    folds(w, true);
    w.sched.advance(8000);
    const { doc } = w.gmail;
    const real = doc.getSelection.bind(doc);
    let asked = 0;
    doc.getSelection = () => (asked++, real());
    for (let i = 0; i < 20; i++) {
      touched(w);
      w.sched.advance(1);
    }
    expect([asked, inbox(w)]).toEqual([0, '4 3 2 1']);
    // (Another one has come meanwhile: that is what it waits for then.)
    real()!.selectAllChildren(doc.querySelector(HEAD)!);
    folds(w, false);
    touched(w);
    w.sched.advance(3000);
    expect([asked > 0, inbox(w)]).toEqual([true, '4 3 2 1']);
    real()!.removeAllRanges();
    doc.dispatchEvent(new (doc.defaultView!.Event)('selectionchange') as unknown as Event);
    w.sched.advance(3000);
    expect(inbox(w)).toBe(ALL);
  });

  it('how the messages stand is looked at with the first key in an email, and with the next ones only for what has come since', () => {
    const w = broughtBack();
    const win = w.gmail.doc.defaultView!;
    const real = win.getComputedStyle.bind(win);
    let looks = 0;
    win.getComputedStyle = ((...a: Parameters<typeof real>) => ((looks += Number(a[0].matches('[data-legacy-message-id]'))), real(...a))) as typeof win.getComputedStyle;
    const at = (k: string): number => {
      looks = 0;
      key(w, k);
      return looks;
    };
    at('n');
    expect(at('n')).toBe(0);
    const message = w.gmail.doc.querySelector('div[role="main"] [data-legacy-message-id]')!;
    const next = message.cloneNode(true) as Element;
    next.setAttribute('data-legacy-message-id', 'new');
    message.after(next);
    expect([at('n') > 0, at('n')]).toEqual([true, 0]);
  });

  it('nor where the email has the page to itself', () => {
    const w = tab(MAILS, { split: false });
    w.app.core.actOn([t(6)], { type: 'archive' });
    w.sched.advance(60_000);
    w.app.core.open(t(4));
    w.sched.advance(3000);
    w.app.core.undo();
    expect(sees(w, 8000)).toBe('4');
    expect(inbox(w)).toBe('5 4 3 2 1');
    key(w, 'Escape');
    w.sched.advance(5000);
    expect(inbox(w)).toBe(ALL);
  });

  it('the email that was archived and goes on being read has no part in it', () => {
    const w = tab(MAILS.map((f) => ({ ...f, starred: true })));
    w.app.core.show('home', 'list');
    w.sched.advance(1500);
    w.app.core.actOn([t(3)], { type: 'archive' });
    w.sched.advance(3000);
    w.app.core.open(t(6));
    w.sched.advance(1500);
    w.app.core.undo();
    key(w, 'e');
    const { open } = w.app.core.view;
    if (open !== t(6)) return;
    expect(sees(w, 8000)).toBe('6');
    expect(inbox(w)).toBe(ALL);
    key(w, 'Escape');
    w.sched.advance(5000);
    expect(inbox(w)).toBe('5 4 3 2 1');
  });

  it('the email is as far down after it as it was read', () => {
    const w = broughtBack();
    scrolling(w);
    const scrolls = (): HTMLElement => w.gmail.doc.querySelector<HTMLElement>('div[role="main"] h2.hP')!.closest<HTMLElement>('div.Tm')!;
    scrolls().scrollTop = 300;
    for (let i = 0; i < 3000 && !still(w); i += 5) w.sched.advance(5);
    expect(still(w)!.querySelector<HTMLElement>('div.Tm')!.scrollTop).toBe(300);
    // (The picture scrolls as well.)
    still(w)!.querySelector<HTMLElement>('div.Tm')!.scrollTop = 340;
    w.sched.advance(4000);
    expect([still(w), scrolls().scrollTop, inbox(w)]).toEqual([null, 340, ALL]);
  });

  it('nor does it move where Gmail builds it anew: after its own Undo for the first z, and after the trip for the second', () => {
    const w = tab();
    scrolling(w);
    w.app.core.open(t(6));
    w.sched.advance(1500);
    for (let i = 0; i < 2; i++) {
      key(w, 'e');
      w.sched.advance(2000);
    }
    const scrolls = (): HTMLElement => w.gmail.doc.querySelector<HTMLElement>('div[role="main"] h2.hP')!.closest<HTMLElement>('div.Tm')!;
    scrolls().scrollTop = 300;
    scrolls().dispatchEvent(new (w.gmail.doc.defaultView!.Event)('scroll') as unknown as Event);
    w.sched.advance(1000);
    const { times } = w.gmail.rebuilds;
    /** Where the user sees it, at each moment: each place once. */
    const places = (ms: number): number[] => {
      const seen = new Set<number>();
      for (let i = 0; i < ms; i++) {
        w.sched.advance(1);
        seen.add((still(w)?.querySelector<HTMLElement>('div.Tm') ?? scrolls()).scrollTop);
      }
      return [...seen];
    };
    key(w, 'z');
    expect([places(500), w.gmail.rebuilds.times - times]).toEqual([[300], 1]);
    key(w, 'z');
    expect(places(8000)).toEqual([300]);
    expect([inbox(w), num(w.gmail.opened), w.gmail.rebuilds.times - times > 1]).toEqual([ALL, '4', true]);
  });

  it('the picture that stands there as Gmail leaves is the one the user goes on seeing: the email behind it is not whole yet', () => {
    const w = tab();
    w.app.core.open(t(6));
    w.sched.advance(1500);
    for (let i = 0; i < 2; i++) {
      key(w, 'e');
      w.sched.advance(2000);
    }
    w.sched.advance(4000);
    w.gmail.rebuilds.gone = 1500;
    key(w, 'z');
    w.sched.advance(130);
    key(w, 'z');
    const pictures = new Set<HTMLElement>();
    let [away, both] = [false, false];
    for (let i = 0; i < 6000; i += 5) {
      w.sched.advance(5);
      const is = still(w);
      if (is) pictures.add(is);
      else if (pictures.size) break;
      const left = w.app.engine.showing() !== t(4);
      if (is && left && !away) both = pictures.size === 1;
      away ||= left;
    }
    expect([away, both, pictures.size, w.app.core.view.open, inbox(w)]).toEqual([true, true, 1, t(4), ALL]);
  });

  it('nor is there a moment without its text: Gmail takes that out as it builds the email anew after its own Undo', () => {
    for (const about of ['another mail', 'another mail, and it takes a while', 'the email itself']) {
      const w = tab(MAILS.map((f) => (f.id === t(1) ? { ...f, labels: ['One'] } : f)));
      if (about.endsWith('while')) w.gmail.rebuilds.gone = 500;
      w.app.core.open(t(6));
      w.sched.advance(1500);
      key(w, 'e');
      w.sched.advance(2000);
      const open = w.app.core.view.open!;
      // (By a change to the email that is up as well: a picture would show it as it was before that.)
      if (about === 'the email itself') (w.app.core.actOn([open], { type: 'label', label: 'One', on: true }), w.sched.advance(3000), expect(w.gmail.box.get(open)!.labels).toContain('One'));
      const { times } = w.gmail.rebuilds;
      key(w, 'z');
      let [bare, pictured] = [0, 0];
      for (let i = 0; i < 1500; i++) {
        w.sched.advance(1);
        const text = (still(w) ?? w.gmail.doc.querySelector('div[role="main"]'))?.querySelector('div.a3s');
        if (!text) bare++;
        if (still(w)) pictured++;
      }
      expect([w.gmail.rebuilds.times - times, num(w.gmail.opened)], about).toEqual([1, num(open)]);
      if (about === 'the email itself') expect(pictured).toBe(0);
      else expect([bare, pictured - w.gmail.rebuilds.gone >= 50 && pictured - w.gmail.rebuilds.gone < 200], about).toEqual([0, true]);
      expect(still(w)).toBeNull();
      w.dispose();
    }
  });

  it.each([['z, and Space right behind it', true], ['Space, and z in the middle of its way', false]])('%s: the email goes down by it, and no picture stands in the way', (_, first) => {
    const w = tab();
    w.app.core.open(t(6));
    w.sched.advance(1500);
    key(w, 'e');
    w.sched.advance(2000);
    w.gmail.rebuilds.when.undo = [900, 900];
    scrolling(w);
    const el = w.gmail.doc.querySelector<HTMLElement>('div[role="main"] div.a3s')!.closest<HTMLElement>('div.Tm')!;
    if (first) (key(w, 'z'), w.sched.advance(50));
    key(w, ' ');
    for (let i = 1; i <= 45; i++) {
      w.sched.advance(16);
      if (!first && i === 4) key(w, 'z');
      el.scrollTop = i * 16;
      el.dispatchEvent(new (w.gmail.doc.defaultView!.Event)('scroll') as unknown as Event);
      expect([i, still(w), el.scrollTop]).toEqual([i, null, i * 16]);
    }
    expect(w.gmail.doc.getElementById('link_undo')).toBeNull();
  });

  it('loaded anew on that very email, the next tab does it while it is up', () => {
    const before = broughtBack();
    const stored = owedNotesIn(before.gmail.doc.defaultView!.localStorage);
    const w = tab(before.gmail.order.map((id) => ({ ...before.gmail.box.get(id)! })), { stored, home: false, at: `inbox/${gmailLongId(t(4))}` });
    w.sched.advance(8000);
    expect([w.app.core.view.open, w.app.core.view.guest]).toEqual([t(4), null]);
    expect([inbox(w), num(w.gmail.opened), noted(w)]).toEqual([ALL, '4', 0]);
  });
});

describe('mail archived and brought back at once, before Gmail took its row out', () => {
  it('owes Gmail nothing after that: a star put on and taken off again is with Gmail though the next email is up', () => {
    // (Live tool on the stand-in, seed 41, round 24: "star off" was owed for as long as the email was up, and one Escape cleared it.)
    for (let seed = 1; seed <= 6; seed++) {
      const w = tab(MAILS.map((f) => ({ ...f, unread: false })), { seed });
      Object.assign(w.gmail, { noticeMs: [20, 30], rowsMs: [200, 250] });
      key(w, 'e');
      w.sched.advance(5);
      key(w, 'z');
      w.sched.advance(1_500);
      for (const k of ['s', 's']) (key(w, k), w.sched.advance(6));
      w.sched.advance(600);
      for (const k of ['j', 'Enter']) (key(w, k), w.sched.advance(6));
      w.sched.advance(8_000);
      expect([noted(w), num(w.gmail.opened), w.gmail.box.get(t(6))!.starred, inbox(w)], `seed ${seed}`).toEqual([0, '5', false, ALL]);
    }
  });
});
