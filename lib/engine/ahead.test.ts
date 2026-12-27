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
import { FIRST_MS, REST_MS } from './ahead';

const t = (n: number): ThreadId => 'thread-f:' + n;
/** 60 mails on pages of 20. "Far" is on the second page, "Near" on the first, and the third page has no label at all. */
const MAILS: Facts[] = Array.from({ length: 60 }, (_, i) => 60 - i).map((n) => mail(t(n), n > 50 ? ['Near'] : n > 20 && n <= 32 ? ['Far'] : n > 32 ? ['Other'] : []));
const FAR = 'search/in%3Ainbox+label%3Afar';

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
  it('a bundle whose mail is on a further page: at its search, half a second after the click, and it stays', () => {
    const w = tab();
    goTo(w, labelView('Far'));
    expect(watch(w, REST_MS - 20)).toEqual(['inbox']);
    expect(watch(w, 60_000)).toEqual(['inbox', FAR]);
    expect([ours(w), w.app.core.view.key, w.app.engine.atHome()]).toEqual([true, labelView('Far'), true]);
    expect(w.gmail.preload.has(t(32))).toBe(true);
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

  it('it goes there once the hands are off, and from one bundle to the next without its inbox in between', () => {
    const w = tab();
    goTo(w, labelView('Far'));
    for (let i = 0; i < 10; i++) {
      expect(watch(w, 300)).toEqual(['inbox']);
      key(w, 'Shift');
    }
    expect(watch(w, 5000)).toEqual(['inbox', FAR]);
    const steps = w.gmail.history.length;
    goTo(w, NO_LABEL);
    expect(watch(w, 5000)).toEqual([FAR, 'search/in%3Ainbox+has%3Anouserlabels']);
    expect(w.gmail.history.length).toBe(steps);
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

  it("the browser's Back: Gmail is at its inbox, our list stays, and it is not sent there again before they do something", () => {
    const w = tab();
    goTo(w, labelView('Far'));
    w.sched.advance(3000);
    const { step } = w.gmail;
    w.gmail.browserBack();
    expect(watch(w, 60_000)).toEqual(['inbox']);
    expect([ours(w), w.gmail.step, w.app.core.view.key]).toEqual([true, step - 1, labelView('Far')]);
    key(w, 'j');
    expect(watch(w, 3000)).toEqual(['inbox', FAR]);
    expect(w.gmail.history.length).toBe(step + 1);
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
    const NONE = 'search/in%3Ainbox+has%3Anouserlabels';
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
