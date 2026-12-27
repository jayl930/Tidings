/**
 * Emails the user goes to by one of Gmail's own ways, as the user sees it: a
 * tab opened on an email's address, a reload while reading, the browser's
 * Forward, an address typed in. The whole of the new structure on Gmail's
 * page (lib/fakepage), and what is in sight is looked at at every single
 * moment.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { INBOX, type Facts, type ThreadId } from '../core/types';
import { PANEL, PANEL_ID, STAGE } from '../engine/column';
import { AGAIN_MS, FETCH_MS } from '../engine/arrival';
import { COME_MS, FIRST_MS } from '../engine/gmailPort';
import { gmailLongId, legacyOf } from '../fakepage/page';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';
import { KEY } from '../widgets/panel';
import { ROW } from './list';
import { COMES_MS } from './replyKeys';
import { EMAIL_MS } from './stage';

const t = (n: number): ThreadId => 'thread-f:' + n;
const num = (id: string | null): string => (id ?? 'none').replace('thread-f:', '');
const m = (n: number, labels: string[] = [], more: Partial<Facts> = {}): Facts => mail(t(n), labels, { unread: true, ...more });
/** Five in the inbox, and one that was archived. */
const MAILS = [m(9, [], { inbox: false }), m(5), m(4, ['Work']), m(3), m(2, ['Work']), m(1)];
const at = (n: number): string => 'inbox/' + gmailLongId(t(n));

const doc = (w: AppWorld): Document => w.gmail.doc;
const stage = (w: AppWorld): string | null => doc(w).documentElement.getAttribute(STAGE);
const panel = (w: AppWorld): string | null => doc(w).documentElement.getAttribute(PANEL);
/** What the user has in front of them: our list, what of Gmail's stands there, or both. */
function sight(w: AppWorld): string {
  const { gmail } = w;
  const its = gmail.onShow === 'reader' ? `email ${num(gmail.opened)}` : gmail.onShow === null ? 'nothing' : gmail.onShow === 'other' ? 'another view' : "Gmail's list";
  const s = stage(w);
  if (s === 'boot') return gmail.onShow === null ? 'nothing' : `an empty page over ${its}`;
  if (s === 'list' || s === 'list-split') return 'our list';
  return s === 'read-split' ? `our list and ${its}` : its;
}
/** The app in a tab opened on `hash`, with everything the user gets to see, each thing as it comes on show. */
function tab(hash: string, o: AppWorldOptions = {}, mails = MAILS): { w: AppWorld; seen: string[] } {
  const w = appWorld(mails, { ...o, at: hash, quirks: { bySelf: 0, ...o.quirks } });
  const seen: string[] = [];
  let last = '';
  w.sched.onMoment = () => {
    const now = sight(w);
    if (now !== last) seen.push((last = now));
  };
  return { w, seen };
}
/** What came on show since the last time this was asked. */
const since = (seen: string[]): string[] => seen.splice(0);
/** A key, down and up. True: Gmail got to hear of it. */
function key(w: AppWorld, k: string): boolean {
  let heard = false;
  const hear = (): void => void (heard = true);
  const win = doc(w).defaultView!;
  for (const type of ['keydown', 'keypress', 'keyup']) {
    doc(w).body.addEventListener(type, hear);
    doc(w).body.dispatchEvent(new win.KeyboardEvent(type, { key: k, code: k, bubbles: true, cancelable: true }) as unknown as Event);
    doc(w).body.removeEventListener(type, hear);
  }
  return heard;
}
const view = (w: AppWorld): string => {
  const { open, guest, cursor } = w.app.core.view;
  return `reads ${num(open)}, guest ${num(guest)}, cursor ${num(cursor)}`;
};
/** The rows of our list, and the one the cursor is on. */
const rows = (w: AppWorld): string => [...doc(w).querySelectorAll<HTMLElement>(`#tidings-list [${ROW}]`)].map((r) => num(r.getAttribute(ROW)) + (r.classList.contains('btb') ? '*' : '')).join(' ');
/** The entries of the panel. */
const entries = (w: AppWorld): string => [...(doc(w).getElementById(PANEL_ID)?.shadowRoot?.querySelectorAll(`[${KEY}]`) ?? [])].map((r) => r.getAttribute(KEY)).join(' ');

afterEach(() => new Promise<void>((done) => setTimeout(done, 0)));

describe.each([
  ['alone on show', false],
  ['in the split layout', true],
])("a tab opened on an email's address, %s", (_, split) => {
  const EMPTY = 'an empty page over ';
  /** What the user gets to see until email `n` is in its place: in the split layout our list comes with it, and not before. */
  const comes = (n: number): string[] => ['nothing', `${EMPTY}email ${n}`, `${EMPTY}Gmail's list`, split ? `our list and email ${n}` : `email ${n}`];

  it.each([['its own id', at(2)], ['the short id of a link', 'inbox/' + legacyOf(t(2))]])('by %s: that email, the one being read, in the place an email has, with the cursor on its row, and nothing of Gmail\'s before', (_, hash) => {
    const { w, seen } = tab(hash, { split });
    w.sched.advance(60_000);
    expect(since(seen)).toEqual(comes(2));
    expect([view(w), rows(w), entries(w)]).toEqual(['reads 2, guest none, cursor 2', '5 4 3 2* 1', 'home label:Work nolabel']);
    // Nothing was asked of Gmail but its own pages, and the browser's Back leads where it led.
    expect([w.gmail.address, w.gmail.did, w.app.engine.broken]).toEqual([at(2), [], false]);
    if (hash === at(2)) expect(w.gmail.history.length).toBe(1);
    w.dispose();
  });

  it('it is there half a second after Gmail had it up', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const { w } = tab(at(2), { split, seed });
      let [up, there] = [0, 0];
      // (Its text comes to its place 107ms later, the longest seen live. The page has no layout to say so.)
      const text = w.gmail.doc.defaultView!.HTMLElement.prototype as unknown as HTMLElement;
      const own = text.getBoundingClientRect;
      text.getBoundingClientRect = function (this: HTMLElement): DOMRect {
        return this.matches('div.a3s') ? ({ top: up && w.sched.now - up >= 107 ? 200 : 112, bottom: 1000 } as DOMRect) : own.call(this);
      };
      const look = w.sched.onMoment!;
      w.sched.onMoment = () => {
        look();
        if (!up && w.gmail.onShow === 'reader') up = w.sched.now;
        if (!there && sight(w).endsWith('email 2') && !sight(w).startsWith(EMPTY)) there = w.sched.now;
      };
      w.sched.advance(10_000);
      text.getBoundingClientRect = own;
      expect([up > 0, there - up < 700], `seed ${seed}: ${up}, ${there}`).toEqual([true, true]);
      w.dispose();
    }
  });

  it.each(['Escape', 'u', 'ArrowLeft'])("is closed by %s at once: our list, whole, the cursor on its row, with no list of Gmail's and no empty page in between", (by) => {
    const { w, seen } = tab(at(2), { split });
    w.sched.advance(5_000);
    since(seen);
    expect([key(w, by), sight(w)]).toEqual([false, 'our list']);
    w.sched.advance(10_000);
    expect([since(seen), rows(w), view(w)]).toEqual([['our list'], '5 4 3 2* 1', 'reads none, guest none, cursor 2']);
    expect([w.gmail.address, w.app.runner.idle(), w.app.engine.broken]).toEqual(['inbox', true, false]);
    // Gmail marked it read, as any email it shows. It does not come up again.
    expect([w.app.core.facts(t(2))!.unread, w.app.core.facts(t(3))!.unread]).toEqual([false, true]);
    w.sched.advance(200_000);
    expect(since(seen)).toEqual([]);
    w.dispose();
  });

  it('j and k go on from it, e archives it, and z has it back', () => {
    const { w } = tab(at(3), { split });
    w.sched.advance(5_000);
    key(w, 'j');
    w.sched.advance(3_000);
    expect(view(w)).toBe('reads 2, guest none, cursor 2');
    for (const k of ['k', 'k']) {
      key(w, k);
      w.sched.advance(3_000);
    }
    expect(view(w)).toBe('reads 4, guest none, cursor 4');
    key(w, 'e');
    w.sched.advance(5_000);
    expect([w.gmail.box.get(t(4))!.inbox, view(w)]).toEqual([false, split ? 'reads 3, guest none, cursor 3' : 'reads none, guest none, cursor 3']);
    key(w, 'z');
    w.sched.advance(10_000);
    expect(w.gmail.box.get(t(4))!.inbox).toBe(true);
    w.dispose();
  });

  it('no key gets to Gmail while its list is fetched, and one that is about the email is done to it', () => {
    const { w, seen } = tab(at(3), { split });
    while (w.app.engine.arriving !== 'now') w.sched.advance(1);
    expect(['e', 'j', 'Enter', 'u'].map((k) => key(w, k))).toEqual([false, false, false, false]);
    while (w.app.core.view.open === null) w.sched.advance(1);
    // (Our list waits for the email. What is pressed is done all the same.)
    expect(sight(w)).toBe("an empty page over Gmail's list");
    expect(key(w, 'j')).toBe(false);
    w.sched.advance(10_000);
    expect([view(w), since(seen).pop(), w.gmail.box.get(t(3))!.inbox]).toEqual(['reads 2, guest none, cursor 2', split ? 'our list and email 2' : 'email 2', true]);
    w.dispose();
  });

  it('a bundle asked for meanwhile is the later word: our list, and the email does not come up any more', () => {
    for (const ms of [0, 50, 400, 1200, 1500, 1700, 1800, 1900, 2000, 2100]) {
      const { w, seen } = tab(at(2), { split });
      w.sched.advance(ms);
      const [was, up] = [w.app.engine.arriving, w.app.core.view.open];
      w.app.core.show('label:Work' as never, 'panel');
      w.app.engine.goHome();
      since(seen);
      w.sched.advance(20_000);
      const when = `${ms}ms, ${was}, ${num(up)}`;
      expect([view(w).split(',').slice(0, 2).join(), w.app.core.view.key, sight(w), w.gmail.address, w.app.runner.idle()], when).toEqual(['reads none, guest none', 'label:Work', 'our list', 'inbox', true]);
      expect(seen.filter((s) => /^email|and email/.test(s)), when).toEqual([]);
      w.dispose();
    }
  });

  it('the user takes Gmail to something else meanwhile: that is on show, and nothing takes Gmail back', () => {
    const { w } = tab(at(2), { split });
    while (w.app.engine.arriving !== 'now') w.sched.advance(1);
    w.gmail.visit('sent');
    w.sched.advance(20_000);
    expect([w.gmail.address, sight(w), w.app.engine.arriving]).toEqual(['sent', 'another view', null]);
    w.dispose();
  });

  it("where Gmail's list does not come the email is there all the same, as Gmail has it", () => {
    const { w, seen } = tab(at(2), { split });
    w.gmail.listAfter = null;
    w.sched.advance(FETCH_MS + 10_000);
    expect([since(seen), view(w), w.gmail.address]).toEqual([['nothing', `${EMPTY}email 2`, 'email 2'], 'reads none, guest 2, cursor none', at(2)]);
    w.dispose();
  });

  it('an email that takes its time to come back does not keep our list from the user for longer than a moment', () => {
    const { w, seen } = tab(at(2), { split });
    w.gmail.againAfter = 1_500;
    while (w.app.core.view.open === null) w.sched.advance(1);
    const from = w.sched.now;
    w.sched.advance(EMAIL_MS - 5);
    const held = sight(w);
    w.sched.advance(10);
    expect([held, sight(w)]).toEqual([`${EMPTY}Gmail's list`, split ? 'our list' : `${EMPTY}Gmail's list`]);
    // Its row is marked, the keys go by it, and the place beside our list is kept for it.
    if (split) expect([rows(w), stage(w), panel(w)]).toEqual(['5 4 3 2* 1', 'list-split', 'rail']);
    w.sched.advance(from + 1_480 - w.sched.now);
    expect(seen.pop()).toBe(split ? 'our list' : `${EMPTY}Gmail's list`);
    w.sched.advance(5_000);
    expect([since(seen).pop(), view(w)]).toEqual([split ? 'our list and email 2' : 'email 2', 'reads 2, guest none, cursor 2']);
    w.dispose();
  });

  it('a key that goes on to the next email while our list waits for the one the tab was opened on: our list at once, as it stands beside an email', () => {
    const { w, seen } = tab(at(3), { split });
    while (w.app.core.view.open === null) w.sched.advance(1);
    w.sched.advance(20);
    since(seen);
    const heard = key(w, 'j');
    w.sched.advance(5);
    expect([heard, stage(w), panel(w), rows(w)]).toEqual([false, split ? 'list-split' : 'list', split ? 'rail' : 'wide', '5 4 3 2* 1']);
    w.sched.advance(10_000);
    expect([since(seen).filter((s) => /email 3/.test(s)), view(w), panel(w)]).toEqual([[], 'reads 2, guest none, cursor 2', split ? 'rail' : 'wide']);
    w.dispose();
  });

  it('where the email does not come back our list is there, with nothing being read', () => {
    const { w, seen } = tab(at(2), { split });
    while (w.app.engine.arriving !== 'now') w.sched.advance(1);
    w.gmail.quirks = { ...w.gmail.quirks, refused: 1 };
    w.sched.advance(AGAIN_MS + 5_000);
    expect([since(seen).pop(), view(w), w.gmail.address, w.app.runner.idle()]).toEqual(['our list', 'reads none, guest none, cursor 2', 'inbox', true]);
    w.dispose();
  });

  it("that is not in the inbox is a view of Gmail's own, our panel beside it, until the user leaves it", () => {
    const { w, seen } = tab(at(9), { split });
    w.sched.advance(200_000);
    expect(since(seen)).toEqual(['nothing', `${EMPTY}email 9`, `${EMPTY}Gmail's list`, 'email 9']);
    expect([view(w).split(',').slice(0, 2).join(), panel(w), stage(w)]).toEqual(['reads none, guest 9', 'wide', 'native']);
    key(w, 'Escape');
    w.sched.advance(10_000);
    expect([since(seen).pop(), rows(w)]).toEqual(['our list', '5* 4 3 2 1']);
    w.dispose();
  });

  it('that Gmail does not know: its list is asked for in the end, and is ours', () => {
    const { w, seen } = tab('inbox/FMfcgzNothingAtAll', { split });
    w.sched.advance(FIRST_MS + 5_000);
    expect(since(seen).pop()).toBe('our list');
    expect([w.gmail.address, rows(w), w.app.runner.idle(), w.app.engine.broken]).toEqual(['inbox', '5* 4 3 2 1', true, false]);
    w.dispose();
  });
});

describe.each([
  ['alone on show', false, true],
  ['in the split layout, should Gmail load its list beside it', true, true],
  ['in the split layout', true, false],
])('bundles switched on in a tab that has been on an email\'s address so far, %s', (_, split, comes) => {
  const open = (hash: string, mails = MAILS) => {
    const it = tab(hash, { split, byHand: true }, mails);
    it.w.gmail.listComes = comes;
    return it;
  };
  const beside = split && comes;

  it('shows that email from the moment Gmail does, and nothing else until it is closed', () => {
    const { w, seen } = open(at(2));
    w.sched.advance(60_000);
    expect(since(seen)).toEqual(beside ? ['nothing', 'email 2', 'our list and email 2'] : ['nothing', 'email 2']);
    expect(view(w)).toBe(beside ? 'reads 2, guest none, cursor 2' : 'reads none, guest 2, cursor none');
    expect([panel(w) !== null, w.gmail.address]).toEqual([true, at(2)]);
    // Nothing was asked of Gmail but its own page.
    expect(w.gmail.did).toEqual([]);
    w.dispose();
  });

  it.each(['Escape', 'u', 'ArrowLeft'])('is closed by %s: our list, whole, the cursor on its row, with no list of Gmail\'s and no empty page in between', (by) => {
    const { w, seen } = open(at(2));
    w.sched.advance(5_000);
    since(seen);
    expect(key(w, by)).toBe(false);
    w.sched.advance(10_000);
    expect(since(seen)).toEqual(['our list']);
    expect([rows(w), view(w)]).toEqual(['5 4 3 2* 1', 'reads none, guest none, cursor 2']);
    expect([entries(w), w.gmail.address, w.app.runner.idle(), w.app.engine.broken]).toEqual(['home label:Work nolabel', 'inbox', true, false]);
    // Gmail marked it read, as any email it shows. It does not come up again.
    expect([w.app.core.facts(t(2))!.unread, w.app.core.facts(t(3))!.unread]).toEqual([false, true]);
    w.sched.advance(200_000);
    expect(since(seen)).toEqual([]);
    w.dispose();
  });

  it('that is not in the inbox stays a view of Gmail\'s own, our panel beside it, until the user leaves it', () => {
    const { w, seen } = open(at(9));
    w.sched.advance(200_000);
    expect(since(seen)).toEqual(['nothing', 'email 9']);
    expect([view(w).split(',').slice(0, 2).join(), panel(w)]).toEqual(['reads none, guest 9', 'wide']);
    key(w, 'Escape');
    w.sched.advance(10_000);
    expect([since(seen).pop(), rows(w)]).toEqual(['our list', '5* 4 3 2 1']);
    w.dispose();
  });

  it('that Gmail does not know: its list is asked for in the end, and is ours', () => {
    const { w, seen } = open('inbox/FMfcgzNothingAtAll');
    w.sched.advance(FIRST_MS + 5_000);
    expect(since(seen)).toEqual(['nothing', 'our list']);
    expect([w.gmail.address, rows(w), w.app.runner.idle(), w.app.engine.broken]).toEqual(['inbox', '5* 4 3 2 1', true, false]);
    w.dispose();
  });

  it('by the short id of a link: the same, whatever Gmail makes of the address', () => {
    const { w, seen } = open('inbox/' + legacyOf(t(2)));
    w.sched.advance(10_000);
    expect(since(seen)).toEqual(beside ? ['nothing', 'email 2', 'our list and email 2'] : ['nothing', 'email 2']);
    expect(w.gmail.address).toBe(at(2));
    w.dispose();
  });

  it('closed and left by Gmail\'s own Back is over as well', () => {
    const { w, seen } = open(at(2));
    w.sched.advance(5_000);
    since(seen);
    w.gmail.visit('inbox');
    w.sched.advance(10_000);
    expect(since(seen)).toEqual(['our list']);
    expect(view(w)).toBe('reads none, guest none, cursor 2');
    w.dispose();
  });
});

describe('the moment after such an email was closed, until the list is there', () => {
  it('no key gets to the email that is still up in Gmail', () => {
    const { w, seen } = tab(at(2), { byHand: true });
    w.sched.advance(5_000);
    // (Gmail's own keys are about the email while it is on show. "a" last: what is typed behind it is for the reply, for a moment, replyKeys.ts.)
    expect([key(w, 'e'), key(w, 'j'), key(w, 'a')]).toEqual([true, true, true]);
    w.sched.advance(COMES_MS);
    since(seen);
    key(w, 'Escape');
    w.sched.advance(100);
    expect([seen, w.gmail.onShow]).toEqual([[], 'reader']);
    expect([key(w, 'e'), key(w, 'a'), key(w, 'j'), key(w, 'Escape')]).toEqual([false, false, false, false]);
    w.sched.advance(5_000);
    expect(w.gmail.box.get(t(2))!.inbox).toBe(true);
    w.dispose();
  });

  it('a bundle clicked in the panel before the list was there leaves the email too', () => {
    const { w, seen } = tab(at(2), { byHand: true });
    w.sched.advance(5_000);
    since(seen);
    w.app.core.show(INBOX, 'panel');
    w.sched.advance(10_000);
    expect([seen, w.gmail.address]).toEqual([['our list'], 'inbox']);
    w.dispose();
  });
});

describe.each([['alone on show', false], ['in the split layout', true]])('with our list there, %s', (_, split) => {
  const up = () => {
    const it = tab('inbox', { split });
    it.w.sched.advance(10_000);
    since(it.seen);
    return it;
  };
  const reading = (n: number): string => (split ? `our list and email ${n}` : `email ${n}`);

  it("the browser's Forward after its Back brings the email back up as the one being read: j, Esc and the rest go on from there", () => {
    const { w, seen } = up();
    w.app.core.open(t(3));
    w.sched.advance(5_000);
    w.gmail.browserBack();
    w.sched.advance(5_000);
    expect([since(seen), view(w)]).toEqual([[reading(3), 'our list'], 'reads none, guest none, cursor 3']);
    w.gmail.browserForward();
    w.sched.advance(60_000);
    expect([since(seen), view(w)]).toEqual([[reading(3)], 'reads 3, guest none, cursor 3']);
    key(w, 'j');
    w.sched.advance(5_000);
    expect([since(seen), view(w)]).toEqual([[reading(2)], 'reads 2, guest none, cursor 2']);
    key(w, 'Escape');
    w.sched.advance(60_000);
    expect([since(seen), view(w), w.gmail.address]).toEqual([['our list'], 'reads none, guest none, cursor 2', 'inbox']);
    w.dispose();
  });

  it('Forward right after Back, with Gmail still on its way: the email is up', () => {
    const { w, seen } = up();
    w.app.core.open(t(3));
    w.sched.advance(5_000);
    w.gmail.browserBack();
    w.sched.advance(30);
    w.gmail.browserForward();
    w.sched.advance(10_000);
    expect([since(seen).pop(), view(w)]).toEqual([reading(3), 'reads 3, guest none, cursor 3']);
    w.dispose();
  });

  it("the address of another email typed in while one is read: that one is read, the cursor on its row, and no email comes up in between", () => {
    const { w, seen } = up();
    w.app.core.show('label:Work' as never);
    w.app.core.open(t(4));
    w.sched.advance(5_000);
    since(seen);
    w.gmail.visit(at(2));
    w.sched.advance(5_000);
    // On the screen that has its row.
    expect([since(seen), view(w), w.app.core.view.key]).toEqual([[reading(2)], 'reads 2, guest none, cursor 2', 'label:Work']);
    w.gmail.visit(at(5));
    w.sched.advance(5_000);
    expect([since(seen), view(w), w.app.core.view.key]).toEqual([[reading(5)], 'reads 5, guest none, cursor 5', INBOX]);
    w.dispose();
  });

  it('typed in while an email of ours is on its way: the last word counts', () => {
    const { w, seen } = up();
    w.app.core.open(t(4));
    w.sched.advance(20);
    w.gmail.visit(at(2));
    w.sched.advance(20_000);
    expect([since(seen), view(w), w.app.runner.idle()]).toEqual([[reading(2)], 'reads 2, guest none, cursor 2', true]);
    w.app.core.close();
    w.sched.advance(20);
    w.gmail.visit(at(1));
    w.sched.advance(20_000);
    expect([since(seen), view(w), w.app.runner.idle()]).toEqual([['our list', reading(1)], 'reads 1, guest none, cursor 1', true]);
    w.dispose();
  });

  it("the address of mail that is not in the inbox: Gmail's own view of it, with our panel, and it is not closed; Esc brings our list, as it was", () => {
    const { w, seen } = up();
    w.app.core.point(t(3));
    w.gmail.visit(at(9));
    w.sched.advance(200_000);
    expect([since(seen), view(w), panel(w)]).toEqual([['email 9'], 'reads none, guest 9, cursor 3', 'wide']);
    expect([key(w, 'j'), key(w, 'e'), key(w, 'Escape')]).toEqual([true, true, false]);
    w.sched.advance(10_000);
    expect([since(seen), view(w), w.gmail.address]).toEqual([['our list'], 'reads none, guest none, cursor 3', 'inbox']);
    w.dispose();
  });

  it('a bundle cleared as such an email comes up: the email stays, and once it is left Gmail has made the change, and z has that bundle on screen again', () => {
    for (const ms of [0, 60, 150, 400]) {
      const { w, seen } = up();
      w.app.core.show('label:Work', 'panel');
      expect([key(w, 'e'), w.app.core.view.key]).toEqual([false, 'nolabel']);
      w.sched.advance(ms);
      w.gmail.visit(at(9));
      w.sched.advance(60_000);
      expect([since(seen).at(-1), w.app.core.view.guest, w.app.core.view.key], `${ms}ms`).toEqual(['email 9', t(9), 'nolabel']);
      // (Every key but a few is Gmail's there: this one too.)
      expect([key(w, 'z'), w.app.core.view.key], `${ms}ms`).toEqual([true, 'nolabel']);
      key(w, 'Escape');
      w.sched.advance(10_000);
      // (The keys are with the panel still: no row is marked.)
      expect([since(seen), rows(w)], `${ms}ms`).toEqual([['our list'], '5 3 1']);
      expect([4, 2].map((n) => w.gmail.box.get(t(n))!.inbox), `${ms}ms`).toEqual([false, false]);
      key(w, 'z');
      expect([w.app.core.view.key, rows(w)], `${ms}ms`).toEqual(['label:Work', '4 2']);
      w.sched.advance(20_000);
      expect([4, 2].map((n) => w.gmail.box.get(t(n))!.inbox), `${ms}ms`).toEqual([true, true]);
      w.dispose();
    }
  });

  it('an id Gmail does not know: our list stays, and works on as before once the address is put right', () => {
    const { w, seen } = up();
    w.gmail.visit('inbox/FMfcgzNothingAtAll');
    w.sched.advance(COME_MS - 1_000);
    expect(w.gmail.address).toBe('inbox/FMfcgzNothingAtAll');
    w.sched.advance(2_000);
    expect(w.gmail.address).toBe('inbox');
    w.gmail.arrive(m(6));
    w.wake();
    w.sched.advance(10_000);
    expect([since(seen), rows(w)]).toEqual([[], '6 5* 4 3 2 1']);
    w.dispose();
  });

  it('an email on its way out is not taken for one that was opened: the next address is another email', () => {
    const { w, seen } = up();
    const heard: string[] = [];
    const { runner } = w.app;
    const handle = runner.handle.bind(runner);
    runner.handle = (ev) => {
      if (ev.type === 'entered' || ev.type === 'left') heard.push(ev.type === 'left' ? 'left' : `entered ${num(ev.id)}`);
      handle(ev);
    };
    w.app.core.open(t(3));
    w.sched.advance(5_000);
    since(seen);
    w.gmail.visit('inbox');
    w.sched.advance(20);
    w.gmail.visit(at(1));
    w.sched.advance(10_000);
    expect([heard, since(seen), view(w)]).toEqual([['left', 'entered 1'], ['our list', reading(1)], 'reads 1, guest none, cursor 1']);
    w.dispose();
  });
});

describe('a reload while an email is read', () => {
  it.each([false, true])('comes back with that email on show (split layout: %s)', (split) => {
    const { w } = tab('inbox', { split });
    w.sched.advance(10_000);
    w.app.core.open(t(4));
    w.sched.advance(5_000);
    const { address } = w.gmail;
    w.dispose();
    const next = tab(address, { split });
    next.w.sched.advance(30_000);
    expect(next.seen.pop()).toBe(split ? 'our list and email 4' : 'email 4');
    expect(next.seen.filter((s) => s !== 'nothing' && s !== 'our list' && !s.startsWith('an empty page'))).toEqual([]);
    expect(view(next.w)).toBe('reads 4, guest none, cursor 4');
    next.w.dispose();
  });
});
