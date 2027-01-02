/**
 * Gmail stands on the list the user looks at, and loads its mail ahead
 * (ahead.ts, lib/core/ahead.ts): the whole of it, screen and all, on the page
 * made for tests, which loads ahead as real Gmail does (lib/fakepage/ahead.ts).
 */
import { afterEach, describe, expect, it } from 'vitest';
import { allView, INBOX, labelView, NO_LABEL, type Facts, type ThreadId } from '../core/types';
import { gmailLongId } from '../fakepage/page';
import { appWorld, pageStarted, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';
import { endErrand, ERRAND_NOTE } from '../app/errand';
import { BEHIND, stageOf } from './column';
import { FIRST_MS, REST_MS, SOON_MS, STEP_MS } from './ahead';

const t = (n: number): ThreadId => 'thread-f:' + n;
/** 60 mails on pages of 20. "Far" is on the second page, "Near" on the first, and the third page has no label at all. */
const MAILS: Facts[] = Array.from({ length: 60 }, (_, i) => 60 - i).map((n) => mail(t(n), n > 50 ? ['Near'] : n > 20 && n <= 32 ? ['Far'] : n > 32 ? ['Other'] : []));
const FAR = 'search/in%3Ainbox+label%3Afar';
const NONE = 'search/in%3Ainbox+has%3Anouserlabels';

const worlds: AppWorld[] = [];
afterEach(() => worlds.splice(0).forEach((w) => w.dispose()));
function tab(o: AppWorldOptions = {}, mails: readonly Facts[] = MAILS): AppWorld {
  const w = appWorld(mails, { page: 20, split: true, quirks: { bySelf: 0 }, ...o });
  worlds.push(w);
  Object.assign(w.gmail, { loadsAhead: true, newAfter: [550, 550], allAfter: [250, 250], onAfter: [400, 400], againAfter: 125, noticeMs: [60, 180] });
  w.sched.advance(20_000);
  expect(w.gmail.address).toBe('inbox');
  return w;
}
function key(w: AppWorld, ...keys: string[]): void {
  const { doc } = w.gmail;
  for (const k of keys) for (const type of ['keydown', 'keyup']) doc.body.dispatchEvent(new (doc.defaultView!.KeyboardEvent)(type, { key: k, code: k, bubbles: true, cancelable: true }) as unknown as Event);
}
/** The user goes to that screen of ours, by a hand on the page. */
function goTo(w: AppWorld, view: string): void {
  key(w, 'Shift');
  w.app.core.show(view, 'list');
}
/** Every address Gmail was at over the next `ms`, and whether our list was in front all the while. */
function watch(w: AppWorld, ms: number): string[] {
  const at: string[] = [];
  for (let i = 0; i < ms; i += 5) {
    if (at[at.length - 1] !== w.gmail.address) at.push(w.gmail.address);
    w.sched.advance(5);
  }
  if (at[at.length - 1] !== w.gmail.address) at.push(w.gmail.address);
  return at;
}
const up = (w: AppWorld, id: ThreadId, most = 5000): number => {
  let ms = 0;
  for (; w.gmail.opened !== id && ms < most; ms += 5) w.sched.advance(5);
  return ms;
};
const ours = (w: AppWorld): boolean => ['list', 'list-split'].includes(stageOf(w.gmail.doc) ?? '');
const inbox = (n: number): string => 'inbox/' + gmailLongId(t(n));

describe('where Gmail stands while the user looks at a list', () => {
  it('where no frame comes to say that ours is painted, it goes all the same', () => {
    const w = tab();
    w.gmail.env.frame = () => () => {};
    goTo(w, labelView('Far'));
    expect(watch(w, SOON_MS - 10)).toEqual(['inbox']);
    expect(watch(w, 30)).toEqual(['inbox', FAR]);
  });

  it('a bundle whose mail is on a further page: at its search, in the step after our list of it was painted, and it stays', () => {
    const w = tab();
    goTo(w, labelView('Far'));
    let there = '';
    w.gmail.env.frame(() => (there = w.gmail.address));
    while (!there) w.sched.advance(1);
    expect([there, w.gmail.address]).toEqual(['inbox', FAR]);
    expect(watch(w, 60_000)).toEqual([FAR]);
    expect([ours(w), w.app.core.view.key, w.app.engine.atHome()]).toEqual([true, labelView('Far'), true]);
    expect(w.gmail.preload.has(t(32))).toBe(true);
  });

  it('not while anything the user did is owed, whatever that waits for: it comes back to its inbox, and goes there again once nothing is', () => {
    const w = tab();
    goTo(w, labelView('Far'));
    w.sched.advance(6000);
    expect(w.gmail.address).toBe(FAR);
    // (Something that is asked of Gmail at no moment: nothing else would bring it home.)
    const { owes } = w.app.engine;
    w.app.engine.owes = () => true;
    w.app.engine.ahead.look();
    w.sched.advance(2000);
    expect(w.gmail.address).toBe('inbox');
    expect(watch(w, 5000)).toEqual(['inbox']);
    w.app.engine.owes = owes;
    w.app.engine.ahead.look();
    w.sched.advance(3000);
    expect(w.gmail.address).toBe(FAR);
  });

  it('two brought back on the third page and the email closed (live round 25): Gmail stands nowhere ahead before both are back, and nothing is owed for long', () => {
    // (After that Gmail goes to the second page and the third all the same, and home again: that is a read of the inbox.)
    const w = tab();
    const { core, engine } = w.app;
    goTo(w, INBOX);
    core.point(t(15));
    w.sched.advance(4000);
    expect(w.gmail.address).toBe('inbox/p3');
    key(w, 'e', 'e', 'Enter');
    // (Till Gmail has archived one of them.)
    w.sched.advance(4000);
    expect([15, 14].map((n) => w.gmail.box.get(t(n))!.inbox)).toEqual([false, true]);
    key(w, 'z', 'z', 'Escape');
    expect(core.owes()).toBe(true);
    let owed = 0;
    for (let ms = 0; ms < 20_000; ms += 5) {
      w.sched.advance(5);
      if (!core.owes()) continue;
      owed = ms;
      expect(engine.ahead.rests, `after ${ms} ms, at ${w.gmail.address}`).toBe(false);
    }
    expect(owed).toBeLessThan(5000);
    expect([15, 14].map((n) => w.gmail.box.get(t(n))!.inbox)).toEqual([true, true]);
  });

  it('Enter goes from there straight to the email, which Gmail has by then', () => {
    const w = tab();
    goTo(w, labelView('Far'));
    w.sched.advance(6000);
    key(w, 'Enter');
    const at = watch(w, 60);
    expect(at).toEqual([FAR, inbox(32)]);
    expect(up(w, t(32))).toBeLessThan(120);
    // And on from it to the next ones.
    w.sched.advance(1000);
    key(w, 'j');
    expect(up(w, t(31))).toBeLessThan(200);
    w.sched.advance(5000);
    key(w, 'Escape');
    expect(watch(w, 3000)).toEqual([inbox(31), 'inbox', FAR]);
  });

  it('mail without a label at its own search, and mail of the whole inbox at the page of it', () => {
    const w = tab();
    goTo(w, NO_LABEL);
    expect(watch(w, 3000)).toEqual(['inbox', 'search/in%3Ainbox+has%3Anouserlabels']);
    goTo(w, INBOX);
    // (At its top there is no need: that is where Gmail is anyway.)
    expect(watch(w, 3000)).toEqual(['search/in%3Ainbox+has%3Anouserlabels', 'inbox']);
    w.app.core.open(t(15));
    w.sched.advance(2000);
    key(w, 'Escape');
    expect(watch(w, 4000).slice(-2)).toEqual(['inbox', 'inbox/p3']);
    expect([ours(w), w.app.core.view.key, w.app.core.rows().length]).toEqual([true, INBOX, 60]);
  });

  it('at its inbox for a bundle whose next mails are all on the first page, and with nothing done in the tab', () => {
    const w = tab();
    expect(watch(w, 60_000)).toEqual(['inbox']);
    goTo(w, labelView('Near'));
    expect(watch(w, 60_000)).toEqual(['inbox']);
  });

  it('at its inbox once every mail of the bundle was opened, for then Gmail has them', () => {
    const w = tab({}, MAILS.map((f) => (f.id === t(31) || f.id === t(32) ? { ...f, labels: ['Two'] } : f)));
    goTo(w, labelView('Two'));
    key(w, 'Enter');
    w.sched.advance(2000);
    key(w, 'j');
    w.sched.advance(2000);
    key(w, 'Escape');
    expect(w.app.core.view.key).toBe(labelView('Two'));
    expect(watch(w, 20_000)).toEqual([inbox(31), 'inbox']);
  });

  it('not before Gmail has loaded its first page, in a tab in which nobody has done anything yet', () => {
    const w = appWorld(MAILS, { page: 20, split: true, quirks: { bySelf: 0 } });
    worlds.push(w);
    w.sched.advance(8000);
    expect(w.gmail.address).toBe('inbox');
    w.app.core.show(labelView('Far'), 'list');
    expect(watch(w, FIRST_MS - 8000)).toEqual(['inbox']);
    expect(watch(w, 15_000)).toEqual(['inbox', FAR]);
  });

  it('"View all" at the search it is made of, and once the user is back in the bundle at the list for that', () => {
    const w = tab({}, [...MAILS, ...[902, 901].map((n) => mail(t(n), ['Far'], { inbox: false }))]);
    goTo(w, allView('Far'));
    expect(watch(w, 10_000).slice(-1)).toEqual(['search/label%3Afar']);
    expect(ours(w)).toBe(true);
    goTo(w, labelView('Far'));
    expect(watch(w, 10_000).slice(-1)).toEqual([FAR]);
  });

  it('keys that only move hold nothing up, and from one bundle it goes to the next without its inbox in between', () => {
    const w = tab();
    goTo(w, labelView('Far'));
    const at: string[] = [];
    for (let i = 0; i < 6; i++) {
      key(w, i === 5 ? 'k' : 'j');
      at.push(...watch(w, 30));
    }
    expect([...new Set(at)]).toEqual(['inbox', FAR]);
    expect(w.app.core.view.cursor).toBe(t(28));
    w.sched.advance(3000);
    const steps = w.gmail.history.length;
    goTo(w, NO_LABEL);
    expect(watch(w, 5000)).toEqual([FAR, NONE]);
    // (The one step is the bundle's, which the user went to: lib/app/steps.ts.)
    expect(w.gmail.history.length).toBe(steps + 1);
  });

  it('an email that is opened right after the click goes first: from the inbox, or from the way to the search', () => {
    const w = tab();
    goTo(w, labelView('Far'));
    w.sched.advance(10);
    key(w, 'Enter');
    expect(watch(w, 3000)).toEqual(['inbox', inbox(32)]);
    const v = tab();
    const steps = v.gmail.history.length;
    goTo(v, labelView('Far'));
    v.sched.advance(200);
    key(v, 'j', 'Enter');
    expect(watch(v, 3000)).toEqual([FAR, inbox(31)]);
    // (One step for the bundle and one for the email, both the user's: lib/app/steps.ts. None for Gmail's way.)
    expect([v.gmail.opened, v.gmail.history.length]).toEqual([t(31), steps + 2]);
  });

  it('a bundle the user steps over in the panel is none they have come to: only the one they stay on', () => {
    const w = tab({}, MAILS.map((f, i) => ({ ...f, labels: i < 20 ? [] : [['Aa', 'Bb', 'Cc', 'Dd'][i % 4]!] })));
    goTo(w, INBOX);
    key(w, 'ArrowLeft');
    const at: string[] = [];
    const over: string[] = [];
    for (let i = 0; i < 5; i++) {
      key(w, 'ArrowDown');
      over.push(w.app.core.view.key);
      at.push(...watch(w, STEP_MS - 20));
    }
    expect([new Set(over).size, [...new Set(at)]]).toEqual([5, ['inbox']]);
    expect(watch(w, 5000)).toHaveLength(2);
    // Enter on it: they have come to it.
    key(w, 'ArrowUp');
    w.sched.advance(20);
    key(w, 'Enter');
    const from = w.gmail.address;
    expect(watch(w, SOON_MS + 10)[0]).toBe(from);
    expect(w.gmail.address).not.toBe(from);
  });

  it('several clicks in a row: Gmail makes the search it was sent to first, and then the last one only', () => {
    const w = tab({}, MAILS.map((f, i) => ({ ...f, labels: i < 20 ? [] : [['Aa', 'Bb', 'Cc', 'Dd'][i % 4]!] })));
    const at: string[] = [];
    for (const label of ['Aa', 'Bb', 'Cc', 'Dd']) {
      goTo(w, labelView(label));
      at.push(...watch(w, 100));
    }
    at.push(...watch(w, 5000));
    expect([...new Set(at)]).toEqual(['inbox', 'search/in%3Ainbox+label%3Aaa', 'search/in%3Ainbox+label%3Add']);
  });

  it('a bundle whose next ten are there, and not those after them: at its search half a second later, and not where one is opened first', () => {
    const mails = MAILS.map((f, i) => ({ ...f, labels: i < 14 || (i >= 25 && i < 30) ? ['Both'] : [] }));
    const w = tab({}, mails);
    goTo(w, labelView('Both'));
    expect(watch(w, REST_MS - 100)).toEqual(['inbox']);
    // (By a move of the cursor it is not put off.)
    key(w, 'j');
    expect(watch(w, 150)).toEqual(['inbox', 'search/in%3Ainbox+label%3Aboth']);
    const v = tab({}, mails);
    goTo(v, labelView('Both'));
    v.sched.advance(300);
    key(v, 'Enter');
    expect(watch(v, 100)).toEqual(['inbox', inbox(60)]);
    expect(up(v, t(60))).toBeLessThan(100);
  });

  it('in the first seconds of a tab the mail of the first page counts as missing too, as far as Gmail has not loaded it', () => {
    const begun = (ms: number): AppWorld => {
      const w = appWorld(MAILS.map((f, i) => ({ ...f, labels: i >= 8 && i < 18 ? ['Top'] : f.labels })), { page: 20, split: true, quirks: { bySelf: 0 } });
      worlds.push(w);
      w.gmail.loadsAhead = true;
      w.sched.advance(ms);
      goTo(w, labelView('Top'));
      return w;
    };
    expect(watch(begun(5000), 10_000).at(-1)).toBe('search/in%3Ainbox+label%3Atop');
    expect(watch(begun(20_000), 10_000)).toEqual(['inbox']);
  });

  it('so does what is below the 50th row of a page: Gmail loads no more than that ahead', () => {
    const w = tab({ page: 100 }, MAILS.map((f, i) => ({ ...f, labels: i >= 52 ? ['Low'] : i < 5 ? ['High'] : [] })));
    goTo(w, labelView('High'));
    expect(watch(w, 5000)).toEqual(['inbox']);
    goTo(w, labelView('Low'));
    expect(watch(w, 5000)).toEqual(['inbox', 'search/in%3Ainbox+label%3Alow']);
  });
});

describe('what the user does while it stands there', () => {
  it('e on a mail of a further page: from there straight to it, and there again once Gmail has no Undo on offer', () => {
    const w = tab({}, MAILS.map((f) => ({ ...f, unread: false })));
    goTo(w, labelView('Far'));
    w.sched.advance(5000);
    key(w, 'e');
    expect(w.app.core.rows().includes(t(32))).toBe(false);
    expect(watch(w, 5000)).toEqual([FAR, 'all/' + gmailLongId(t(32)), 'inbox']);
    expect([w.gmail.box.get(t(32))!.inbox, w.app.runner.idle()]).toEqual([false, true]);
    expect(watch(w, 15_000)).toEqual(['inbox', FAR]);
    expect(w.gmail.box.get(t(31))!.inbox).toBe(true);
  });

  it("a menu of Gmail's for two rows: ticked and pressed where such a menu is always asked for, and nothing else is ticked", () => {
    const w = tab();
    w.gmail.keys = w.gmail.moves = true;
    goTo(w, labelView('Far'));
    w.sched.advance(5000);
    for (const k of ['x', 'j', 'x', 'v']) key(w, k), w.sched.advance(30);
    const menu = (): boolean => [...w.gmail.doc.querySelectorAll<HTMLElement>('body > [role="menu"]')].some((m) => m.style.display !== 'none' && m.style.visibility !== 'hidden');
    let ms = 0;
    for (; !menu() && ms < 8000; ms += 5) w.sched.advance(5);
    expect(ms).toBeLessThan(8000);
    expect([...w.gmail.ticks()].sort()).toEqual([t(31), t(32)]);
    // However long they look at it, Gmail stays where that is.
    const { address } = w.gmail;
    expect(watch(w, 20_000)).toEqual([address]);
    expect(menu()).toBe(true);
  });

  it('s, s, s or e, e, e on rows of the first page, with mail to load further down: Gmail does not leave between two of them', () => {
    const w = tab({}, MAILS.map((f, i) => ({ ...f, unread: false, labels: i < 6 || (i >= 25 && i < 30) ? ['Both'] : [] })));
    const both = 'search/in%3Ainbox+label%3Aboth';
    goTo(w, labelView('Both'));
    w.sched.advance(5000);
    expect(w.gmail.address).toBe(both);
    // (After e its Undo keeps Gmail there. A star has none.)
    for (const press of ['s', 'e']) {
      const at: string[] = [];
      for (let i = 0; i < 3; i++) {
        key(w, press);
        if (press === 's') key(w, 'j');
        for (const a of watch(w, 450)) if (at.at(-1) !== a) at.push(a);
      }
      expect([press, ...at]).toEqual([press, both, 'inbox']);
      expect(watch(w, 20_000).at(-1)).toBe(both);
    }
  });

  it('a bundle is cleared, and the next one comes: Gmail goes on to it once the change is made, with its Undo still on offer, and z finds that', () => {
    const w = tab({}, MAILS.map((f, i) => ({ ...f, unread: false, labels: i < 3 ? ['Aa'] : f.labels })));
    goTo(w, labelView('Aa'));
    key(w, 'ArrowLeft');
    w.sched.advance(300);
    key(w, 'e');
    expect(w.app.core.view.key).toBe(NO_LABEL);
    let ms = 0;
    for (; w.gmail.address === 'inbox' && ms < 5000; ms += 5) w.sched.advance(5);
    expect([w.gmail.address, w.app.runner.idle(), [60, 59, 58].map((n) => w.gmail.box.get(t(n))!.inbox)]).toEqual([NONE, true, [false, false, false]]);
    expect(ms).toBeLessThan(1000);
    w.sched.advance(2000);
    const did = w.gmail.did.length;
    key(w, 'z');
    w.sched.advance(3000);
    expect([[60, 59, 58].map((n) => w.gmail.box.get(t(n))!.inbox), w.app.runner.idle()]).toEqual([[true, true, true], true]);
    // (By Gmail's own Undo, in one press.)
    expect(w.gmail.did.slice(did).map(({ cmd, op }) => [cmd, op.type])).toEqual([[0, 'inbox']]);
  });

  it("not before the mail has left Gmail's list, whatever its notice says", () => {
    const w = tab({}, MAILS.map((f, i) => ({ ...f, unread: false, labels: i < 3 ? ['Aa'] : f.labels })));
    const { gmail } = w;
    gmail.noticeMs = [20, 20];
    const follow = (gmail as unknown as { rowsFollow(ids: ThreadId[], ms?: number): void }).rowsFollow;
    (gmail as unknown as { rowsFollow(ids: ThreadId[], ms?: number): void }).rowsFollow = (ids) => follow.call(gmail, ids, 1500);
    goTo(w, labelView('Aa'));
    key(w, 'ArrowLeft');
    w.sched.advance(300);
    key(w, 'e');
    expect(watch(w, 1400)).toEqual(['inbox']);
    expect(watch(w, 1000)).toEqual(['inbox', NONE]);
  });

  it('they write something: Gmail is not sent anywhere until they are done', () => {
    const w = tab();
    const { doc } = w.gmail;
    const box = doc.createElement('textarea');
    doc.body.append(box);
    goTo(w, labelView('Far'));
    box.focus();
    expect(watch(w, 20_000)).toEqual(['inbox']);
    box.blur();
    box.remove();
    expect(watch(w, 3000)).toEqual(['inbox', FAR]);
  });

  it('e on a row of the first page: made at the inbox, by its row', () => {
    const w = tab({}, MAILS.map((f) => (f.id === t(55) ? { ...f, labels: ['Far'] } : f)));
    goTo(w, labelView('Far'));
    w.sched.advance(5000);
    expect([w.gmail.address, w.app.core.view.cursor]).toEqual([FAR, t(55)]);
    key(w, 'e');
    expect(watch(w, 3000)).toEqual([FAR, 'inbox']);
    expect(w.gmail.box.get(t(55))!.inbox).toBe(false);
    key(w, 'z');
    w.sched.advance(3000);
    expect([w.gmail.box.get(t(55))!.inbox, w.app.runner.idle()]).toEqual([true, true]);
  });

  it("the browser's Back: our list shows the screen of before, and Gmail goes on to the list of whichever screen is on show, without a step of its own", () => {
    const w = tab();
    const before = w.app.core.view.key;
    goTo(w, labelView('Far'));
    w.sched.advance(3000);
    goTo(w, NO_LABEL);
    w.sched.advance(3000);
    const { step } = w.gmail;
    // Nobody touches anything but the browser's two buttons from here on.
    for (const [press, key, to, by] of [['browserBack', labelView('Far'), FAR, -1], ['browserForward', NO_LABEL, NONE, 0], ['browserBack', labelView('Far'), FAR, -1], ['browserBack', before, 'inbox', -2], ['browserForward', labelView('Far'), FAR, -1]] as const) {
      w.gmail[press]();
      expect(watch(w, 20_000).slice(-1), `${press} to ${key}`).toEqual([to]);
      expect([ours(w), w.app.core.view.key, w.gmail.step, w.gmail.history.length]).toEqual([true, key, step + by, step + 1]);
    }
  });

  it("a click in Gmail's menu: it is their Gmail at once, with nothing of ours in the search box", () => {
    const w = tab();
    goTo(w, labelView('Far'));
    w.sched.advance(3000);
    w.gmail.visit('starred');
    expect(watch(w, 60_000)).toEqual(['starred']);
    expect([stageOf(w.gmail.doc), w.gmail.search.input.value, w.app.engine.atHome()]).toEqual(['native', '', false]);
    w.app.engine.goHome(true);
    goTo(w, labelView('Far'));
    expect(watch(w, 3000)).toEqual(['inbox', FAR]);
  });

  it("they come into Gmail's search box: Gmail goes home, and what they type stays", () => {
    const w = tab();
    goTo(w, labelView('Far'));
    w.sched.advance(3000);
    const { input } = w.gmail.search;
    expect(input.value).toContain('far');
    input.focus();
    w.sched.advance(20);
    expect(input.value).toBe('');
    input.value = 'plan';
    input.dispatchEvent(new (w.gmail.doc.defaultView!.Event)('input', { bubbles: true }) as unknown as Event);
    expect(watch(w, 20_000).slice(-1)).toEqual(['inbox']);
    expect([input.value, w.gmail.doc.activeElement === (input as unknown)]).toEqual(['plan', true]);
  });

  it('the tab goes out of sight: Gmail is at its inbox, and there again when it is looked at', () => {
    const w = tab();
    goTo(w, labelView('Far'));
    w.sched.advance(3000);
    const { sessionStorage } = w.gmail.doc.defaultView!;
    expect([w.app.engine.errand, sessionStorage.getItem(ERRAND_NOTE)]).toEqual([FAR, FAR]);
    w.sight(false);
    // (At once, for a tab that is out of sight can be gone the next moment.)
    expect(watch(w, 30_000)).toEqual(['inbox']);
    expect([w.app.engine.errand, sessionStorage.getItem(ERRAND_NOTE)]).toEqual([null, null]);
    w.sight(true);
    expect(watch(w, 5000)).toEqual(['inbox', FAR]);
  });

  it('the tab is loaded again there: it begins at the inbox', () => {
    const w = tab();
    goTo(w, labelView('Far'));
    w.sched.advance(3000);
    const { sessionStorage } = w.gmail.doc.defaultView!;
    let to = '';
    endErrand(() => sessionStorage, { hash: '#' + w.gmail.address, replace: (url: string) => void (to = url) } as unknown as Location);
    expect([to, sessionStorage.getItem(ERRAND_NOTE)]).toEqual(['#inbox', null]);
  });

  it('an email is up: Gmail stays with it, and is not sent there before our list is on show again', () => {
    const w = tab();
    goTo(w, labelView('Far'));
    w.sched.advance(200);
    key(w, 'Enter');
    w.sched.advance(3000);
    expect(watch(w, 60_000)).toEqual([inbox(32)]);
    key(w, 'Escape');
    expect(watch(w, 5000)).toEqual([inbox(32), 'inbox', FAR]);
  });

  it('bundles are switched off, or our code goes: Gmail is at its inbox', () => {
    const w = tab();
    goTo(w, labelView('Far'));
    w.sched.advance(3000);
    let left = false;
    w.app.leave(false, () => (left = true));
    w.sched.advance(1500);
    expect([left, w.gmail.address, w.gmail.doc.documentElement.hasAttribute(BEHIND)]).toEqual([true, 'inbox', false]);
    const v = tab();
    goTo(v, labelView('Far'));
    v.sched.advance(3000);
    v.app.stop();
    v.sched.advance(1000);
    expect([v.gmail.address, v.gmail.doc.documentElement.hasAttribute(BEHIND)]).toEqual(['inbox', false]);
  });
});

describe('what Gmail does while it stands there', () => {
  it('a message is open in a window at the corner, made small: Gmail goes there and back, and the window stays with its words', () => {
    const w = tab();
    const { message } = w.gmail;
    message.open();
    message.text!.textContent = 'half a message';
    message.small(true);
    goTo(w, labelView('Far'));
    expect(watch(w, 20_000)).toEqual(['inbox?compose=new', FAR, FAR + '?compose=new']);
    expect([message.text?.textContent, ours(w), w.gmail.preload.has(t(32))]).toEqual(['half a message', true, true]);
    // An email from there, and back to the list, and to another one for which it is at its inbox.
    key(w, 'Enter');
    expect(up(w, t(32))).toBeLessThan(200);
    w.sched.advance(3000);
    key(w, 'Escape');
    expect(watch(w, 5000).at(-1)).toBe(FAR + '?compose=new');
    goTo(w, labelView('Near'));
    expect(watch(w, 5000).at(-1)).toBe('inbox?compose=new');
    expect([message.text?.textContent, message.twice]).toEqual(['half a message', []]);
  });

  it('it is in front with the caret in it: Gmail stays where it is as they write, and what brings it home takes neither the caret nor a word', () => {
    const w = tab();
    const { gmail } = w;
    const { message, doc } = gmail;
    gmail.titles = true;
    gmail.menuSays('');
    gmail.retitle('Inbox - someone@example.com - Gmail');
    message.open();
    const field = message.text!;
    w.app.core.show(labelView('Far'), 'list');
    expect(watch(w, 20_000)).toEqual(['inbox?compose=new']);
    // They look at the list, and Gmail goes there. Then they write on.
    field.blur();
    expect(watch(w, 3000)).toEqual(['inbox?compose=new', FAR, FAR + '?compose=new']);
    // (Gmail would have the caret in it by itself there, and their next key with it.)
    expect(doc.activeElement).toBe(doc.body);
    field.dispatchEvent(new (doc.defaultView!.MouseEvent)('mousedown', { bubbles: true }));
    field.focus();
    field.textContent = 'and on';
    expect(watch(w, 20_000)).toEqual([FAR + '?compose=new']);
    // New mail: it is wanted at its inbox, and gives the focus to what it opens there.
    gmail.arrive(mail(t(99), ['Far'], { unread: true }));
    gmail.menuSays('1');
    w.sched.advance(300);
    (gmail as unknown as { touch(el: Node): void }).touch(doc.head);
    const at = new Set<Element | null>();
    for (let i = 0; i < 8000; i += 5) {
      w.sched.advance(5);
      at.add(doc.activeElement);
    }
    expect([...at]).toEqual([field]);
    expect([w.app.core.rows()[0], gmail.address, field.isConnected, field.textContent, message.twice]).toEqual([t(99), 'inbox?compose=new', true, 'and on', []]);
    field.blur();
    expect(watch(w, 3000).at(-1)).toBe(FAR + '?compose=new');
  });

  it('a reply is half written as they go back to the list: it is saved before Gmail goes there, and is there again', () => {
    const w = tab();
    const { replies } = w.gmail;
    replies.on = true;
    goTo(w, labelView('Far'));
    w.sched.advance(6000);
    key(w, 'Enter');
    expect(up(w, t(32))).toBeLessThan(200);
    w.sched.advance(1500);
    key(w, 'r');
    w.sched.advance(500);
    const editor = replies.editor!;
    expect(w.gmail.doc.activeElement).toBe(editor);
    const { Event: Told, KeyboardEvent: Key } = w.gmail.doc.defaultView! as unknown as { Event: typeof Event; KeyboardEvent: typeof KeyboardEvent };
    editor.dispatchEvent(new Key('keydown', { key: 'y', bubbles: true, cancelable: true }));
    editor.textContent = 'half a reply';
    editor.dispatchEvent(new Told('input', { bubbles: true }));
    // As long as they write Gmail stays with the email.
    expect(watch(w, 1000)).toEqual([inbox(32)]);
    // Escape takes the caret out of the box, and the next one closes the email.
    editor.dispatchEvent(new Key('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    w.sched.advance(50);
    key(w, 'Escape');
    expect(watch(w, 12_000).at(-1)).toBe(FAR);
    expect([ours(w), replies.lost, replies.blank, replies.saved.get(t(32))]).toEqual([true, [], 0, 'half a reply']);
    key(w, 'Enter');
    w.sched.advance(2000);
    expect([w.gmail.opened, replies.text]).toEqual([t(32), 'half a reply']);
  });

  it('new mail: the number in its menu brings it home, the inbox is loaded afresh, and it stands there again', () => {
    const w = tab();
    w.gmail.titles = true;
    w.gmail.menuSays('');
    w.gmail.retitle('Inbox - someone@example.com - Gmail');
    goTo(w, labelView('Far'));
    w.sched.advance(20_000);
    expect([w.gmail.address, w.gmail.doc.title.split(' - ')[0]]).toEqual([FAR, 'Inbox']);
    w.gmail.arrive(mail(t(99), ['Far'], { unread: true }));
    w.gmail.menuSays('1');
    // (In a browser whoever watches the title hears of what we write there ourselves. This page tells of what it is told of.)
    w.sched.advance(300);
    (w.gmail as unknown as { touch(el: Node): void }).touch(w.gmail.doc.head);
    expect(watch(w, 5000)).toEqual([FAR, 'inbox', FAR]);
    expect(w.app.core.rows()[0]).toBe(t(99));
    expect(w.gmail.doc.title.split(' - ')[0]).toBe('Inbox (1)');
  });

  it('it goes off to its list of all mail by itself: it is sent back, and nobody sees it', () => {
    const w = tab();
    goTo(w, labelView('Far'));
    w.sched.advance(8000);
    (w.gmail as unknown as { go(hash: string, push: boolean, ours: boolean): void }).go('all', true, false);
    w.sched.advance(400);
    expect([w.gmail.address, ours(w)]).toEqual([FAR, true]);
    expect(watch(w, 10_000)).toEqual([FAR]);
  });

  it('the list does not come: Gmail is home after a while, and is not sent there over and over', () => {
    const w = tab();
    w.gmail.quirks = { ...w.gmail.quirks, stalls: 1 };
    goTo(w, labelView('Far'));
    expect(watch(w, 60_000)).toEqual(['inbox', FAR, 'inbox']);
    expect(ours(w)).toBe(true);
  });

  it('an inbox that Gmail splits has no further pages: Gmail stays there for the whole inbox, and goes to the search for a bundle', () => {
    const w = tab({ divided: 'tabs' });
    goTo(w, INBOX);
    w.app.core.open(t(5));
    w.sched.advance(2000);
    key(w, 'Escape');
    // (The whole of it is read by a search now and then.)
    const at = watch(w, 20_000);
    expect([at.filter((a) => a.startsWith('inbox/p')), at.slice(-1)]).toEqual([[], ['inbox']]);
    goTo(w, labelView('Far'));
    expect(watch(w, 10_000).slice(-1)).toEqual([FAR]);
  });

  it('two tabs: each stands on the list of its own screen, and a change made in one moves nothing in the other', () => {
    const a = tab({}, MAILS.map((f) => ({ ...f, unread: false })));
    const b = tab({ beside: a }, []);
    goTo(a, labelView('Far'));
    goTo(b, NO_LABEL);
    a.sched.advance(3000);
    expect([a.gmail.address, b.gmail.address]).toEqual([FAR, NONE]);
    key(a, 'e');
    expect(watch(b, 5000)).toEqual([NONE]);
    expect([a.gmail.box.get(t(32))!.inbox, b.gmail.did, ours(b), b.app.core.view.key]).toEqual([false, [], true, NO_LABEL]);
  });

  it('nothing is looked at over and over while it stands', () => {
    const w = tab();
    goTo(w, labelView('Far'));
    w.sched.advance(20_000);
    let asked = 0;
    const { env } = w.gmail;
    const { hash, frame } = env;
    let frames = 0;
    env.hash = () => (asked++, hash.call(env));
    env.frame = (fn) => (frames++, frame.call(env, fn));
    w.sched.advance(10_000);
    // (Four times a second, for the number in the title.)
    expect(asked).toBeLessThan(200);
    expect(frames).toBeLessThan(10);
  });
});

describe('random use with ",ahead" (lib/fakepage/random.test.ts)', () => {
  it('has Gmail stand there, too', () => {
    const w = pageStarted(MAILS, { page: 5, standsAhead: true });
    w.sched.advance(FIRST_MS + 5000);
    expect(w.gmail.address).toBe('inbox/p2');
    w.dispose();
  });
});
