/**
 * One conversation by its id (peek.ts, act/byId.ts): a look at it, and a
 * change to it, wherever it is, on the page made for tests. First the
 * engine alone, then with the core in it and our screen in front.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_GROUPING } from '../core/bundles';
import type { PortEvent } from '../core/port';
import { byId, INBOX, type Facts, type Op, type ThreadId } from '../core/types';
import { NO_QUIRKS, type Quirks } from '../fakepage/page';
import { TestPage } from '../fakepage/testPage';
import { pageStarted, type PageWorld } from '../fakepage/world';
import { rng, Sched } from '../sim/sched';
import { mail } from '../sim/world';
import { BAR_MS, ROW_MS } from './act/byId';
import { FRESH_MS } from './act/reader';
import { HEAD_MS } from './act/star';
import { HEARD_MS } from './answers';
import { ANSWER_MS, HOLD_MS } from './away';
import { mainView } from './dom';
import { GmailPort, OPEN_MS, START_MS } from './gmailPort';
import { longId } from './token';

const t = (n: number): string => 'thread-f:' + n;
const SEEDS = Array.from({ length: 12 }, (_, i) => i + 1);
const ARCHIVE: Op = { type: 'archive' };
const BACK: Op = { type: 'inbox', from: 'archive' };
const READ: Op = { type: 'read', on: true };
const UNREAD: Op = { type: 'read', on: false };
const STAR = { type: 'star', on: true } as const;
const UNSTAR = { type: 'star', on: false } as const;
/** Five of the inbox (the last two stand on its second page where that is of three), one archived, one in Trash. */
const MAILS = [mail(t(7)), mail(t(6), ['A']), mail(t(5)), mail(t(4), ['A', 'C/x']), mail(t(3)), mail(t(2), ['B'], { inbox: false }), mail(t(1), [], { inbox: false, trash: true })];

const nums = (ids: readonly ThreadId[]): string => ids.map((id) => id.replace(/\D/g, '')).join(' ');
function short(ev: PortEvent): string {
  switch (ev.type) {
    case 'rows':
      return `${ev.asked ? 'answer' : 'rows'} of ${ev.list === INBOX ? INBOX : nums(ev.rows.map((r) => r.id)) || 'nothing'}`;
    case 'page':
    case 'news':
      return `${ev.type}: ${nums(ev.rows.map((r) => r.id))}`;
    case 'peeked':
      return `peeked ${nums([ev.id])}`;
    case 'opened':
      return `opened ${ev.id === null ? 'none' : nums([ev.id])}`;
    case 'acked':
      return `acked ${ev.cmd}${ev.undo ? ' with Undo' : ''}`;
    case 'told':
    case 'refused':
    case 'silent':
      return `${ev.type} ${ev.cmd}`;
    case 'gone':
      return `gone: ${nums(ev.ids)}`;
    default:
      return ev.type;
  }
}

function scene(o: { seed?: number; quirks?: Partial<Quirks>; page?: number; mails?: readonly Facts[] } = {}) {
  const sched = new Sched();
  const gmail = new TestPage(sched, rng(o.seed ?? 1), { ...NO_QUIRKS, bySelf: 0, ...o.quirks }, DEFAULT_GROUPING, o.page);
  for (const f of o.mails ?? MAILS) {
    gmail.box.set(f.id, f);
    gmail.order.push(f.id);
  }
  const events: PortEvent[] = [];
  let stamp = 0;
  const engine = new GmailPort(gmail.env, (ev) => events.push(ev), () => ++stamp);
  gmail.start();
  engine.start();
  engine.read(INBOX, ++stamp);
  sched.drain();
  let from = events.length;
  /** Every address Gmail was at since the scene began. */
  const been: string[] = [];
  const seen = (): void => {
    if (been.at(-1) !== gmail.address) been.push(gmail.address);
    if (!engine.atHome()) throw new Error('our screen gave way');
    if (engine.showing() !== null) throw new Error('what is behind our list is told as on show');
  };
  seen();
  const s = {
    sched,
    gmail,
    engine,
    events,
    been,
    home: engine.homeView()!,
    /** What was said since this was last asked. */
    more: () => events.slice(from, (from = events.length)).map(short),
    /** The same, without what Gmail draws in its list by itself (what was opened by its id turns read there). */
    calm: () => s.more().filter((x) => !/^(page|news)/.test(x)),
    /** A look at one, as the runner asks for it. */
    look: (n: number) => engine.read(byId([t(n)]), 50),
    act(cmd: number, op: Op, ...ns: number[]): void {
      gmail.cmd = cmd;
      engine.act(cmd, op, ns.map(t), 60 + cmd);
    },
    /** The rows a look, or a change by id, told of the conversation, the last ones. */
    row: (): Facts | undefined => events.flatMap((ev) => (ev.type === 'rows' && ev.list !== INBOX ? ev.rows : [])).at(-1),
    /** Time passes, one ms after the other, with our screen in front at every one of them. */
    pass(ms: number): void {
      for (let i = 0; i < ms; i++) {
        sched.advance(1);
        seen();
      }
    },
    /** The same, until `what` was said. How long that took. */
    hears(what: string): number {
      const at = sched.now;
      while (!events.slice(from).some((ev) => short(ev) === what)) {
        if (sched.now - at > 60_000) throw new Error(`never said: ${what}`);
        s.pass(1);
      }
      return sched.now - at;
    },
    /** Gmail is at its inbox's list, and nothing more is on its way. */
    isHome: () => gmail.address === 'inbox' && mainView(gmail.doc) === s.home,
    rows: () => [...mainView(gmail.doc)!.querySelectorAll('tr.zA [data-thread-id]')].map((r) => Number(r.getAttribute('data-thread-id')!.replace(/\D/g, ''))),
    /** Going back in the browser, however far, never leads to anything done behind our list. */
    below: () => gmail.history.slice(0, gmail.step).map((h) => h.hash),
  };
  return s;
}

afterEach(() => new Promise<void>((done) => setTimeout(done, 0)));

describe('a look at one conversation by its id', () => {
  it('says where it is and which labels it has: in the inbox, archived, in Trash', () => {
    const s = scene();
    for (const [n, place] of [[4, { inbox: true, trash: false, labels: ['A', 'C/x'] }], [2, { inbox: false, trash: false, labels: ['B'] }], [1, { inbox: false, trash: true, labels: [] }]] as const) {
      s.look(n);
      s.hears(`answer of ${n}`);
      // First that Gmail has it up, which makes it read there.
      expect(s.more()).toEqual([`peeked ${n}`, `answer of ${n}`]);
      expect(s.row()).toMatchObject({ id: t(n), ...place });
      expect(s.events.at(-1)).toMatchObject({ stamp: 50, complete: false, asked: true });
      s.pass(3000);
      expect([s.isHome(), s.calm(), s.below()]).toEqual([true, [], ['inbox']]);
    }
    // By the id Gmail writes itself, and nowhere else: there is a view of Trash with a button that deletes for good.
    expect(s.been.filter((a) => a !== 'inbox')).toEqual([4, 2, 1].map((n) => 'all/' + longId(t(n))));
  });

  it('has the rest as its row was when it was last read, and of one that never had a row what its head says', () => {
    const s = scene({ mails: [mail(t(2), ['A'], { subject: 'Lunch', senders: ['Someone'], starred: true }), mail(t(1), ['B'], { subject: 'Supper', inbox: false })] });
    s.look(2);
    s.hears('answer of 2');
    expect(s.row()).toMatchObject({ subject: 'Lunch', senders: ['Someone'], starred: true, labels: ['A'] });
    s.pass(1000);
    s.look(1);
    s.hears('answer of 1');
    expect(s.row()).toMatchObject({ subject: 'Supper', labels: ['B'], inbox: false });
  });

  it('one Gmail does not know, or does not show: no row, and Gmail is back', () => {
    const gone = scene();
    gone.gmail.vanish(t(2));
    const { tab } = gone.gmail;
    const [go, back, asked] = [tab.go.bind(tab), tab.takeBack.bind(tab), [] as string[]];
    tab.go = (hash, push, ours, door) => (asked.push(hash), go(hash, push, ours, door));
    // (Over a step Gmail had added for that it is asked for by going back over it.)
    tab.takeBack = (hash, step) => back(hash, step) && !!asked.push(hash);
    gone.look(2);
    // Gmail goes to all mail at once: that is all it says.
    expect(gone.hears('answer of nothing')).toBeLessThan(300);
    // (Once more it is asked for: Gmail can go there by itself as well.)
    expect(asked.filter((hash) => hash.startsWith('all/')).length).toBe(2);
    gone.pass(3000);
    expect([gone.isHome(), gone.more(), gone.below().filter((a) => a !== 'inbox')]).toEqual([true, ['answer of nothing'], []]);
    const slow = scene({ quirks: { refused: 1 } });
    slow.look(2);
    expect(slow.hears('answer of nothing')).toBeGreaterThan(OPEN_MS - 200);
    slow.pass(1000);
    expect([slow.isHome(), slow.more()]).toEqual([true, ['answer of nothing']]);
  });

  it('the user takes Gmail somewhere else meanwhile: no row, and it stays there', () => {
    const s = scene({ quirks: { refused: 1 } });
    s.look(2);
    s.pass(50);
    s.gmail.visit('sent');
    s.sched.advance(400);
    expect(s.more()).toEqual(['answer of nothing']);
    s.sched.drain();
    expect([s.gmail.address, s.engine.atHome()]).toEqual(['sent', false]);
    // And while it is there Gmail is not sent anywhere: a look waits.
    s.gmail.quirks = { ...s.gmail.quirks, refused: 0 };
    s.look(2);
    s.sched.advance(START_MS + 5000);
    expect([s.more(), s.gmail.address]).toEqual([[], 'sent']);
    s.gmail.visit('inbox');
    s.sched.drain();
    expect(s.more()).toContain('answer of 2');
  });

  it('an email nobody is reading any more is still up: Gmail goes back to its list first', () => {
    const s = scene();
    s.engine.open(t(7));
    s.sched.advance(3000);
    s.more();
    s.look(2);
    s.sched.advance(4000);
    expect(s.calm()).toEqual(['opened none', 'peeked 2', 'answer of 2', 'rows of inbox']);
    expect(s.isHome()).toBe(true);
  });

  it('the email being read is looked at right where it is up: Gmail goes nowhere, and its head says which labels it has, whatever its row said', () => {
    const s = scene();
    s.engine.open(t(6));
    s.sched.advance(3000);
    s.more();
    // Somebody else puts a label on it and takes one off: its row in the list Gmail keeps does not tell.
    s.gmail.box.set(t(6), { ...s.gmail.box.get(t(6))!, labels: ['C/x'] });
    s.gmail.doc.querySelector('.ha .J-J5-Ji')!.innerHTML = '<div class="wYeeg"><div><div class="hN" data-name="Inbox">Inbox</div></div></div><div class="wYeeg"><div><div class="hN" data-name="C/x">x</div></div></div>';
    const at = [s.gmail.address, s.gmail.history.length];
    s.look(6);
    s.sched.advance(1);
    expect([s.more(), s.row()!.labels, s.row()!.inbox, s.row()!.trash]).toEqual([['answer of 6'], ['C/x'], true, false]);
    s.sched.advance(5000);
    expect([s.engine.showing(), s.gmail.address, s.gmail.history.length, s.calm()]).toEqual([t(6), ...at, []]);
  });

  it('goes out from the first page only: from a further one Gmail is brought there first', () => {
    const s = scene({ page: 3 });
    s.gmail.visit('inbox/p2');
    s.sched.advance(3000);
    s.more();
    s.look(2);
    s.sched.drain();
    expect(s.more()).toContain('answer of 2');
    expect(s.isHome()).toBe(true);
  });

  describe('once something else is waited for', () => {
    it('is not begun any more: it ends at once, with nothing told of the conversation', () => {
      const s = scene({ page: 3 });
      // Gmail is on its way to a further page of its list: it is not sent out from there.
      s.gmail.visit('inbox/p2');
      s.sched.advance(1);
      s.look(2);
      s.sched.advance(100);
      expect([s.gmail.address, s.more()]).toEqual(['inbox/p2', []]);
      s.engine.hurry();
      s.sched.advance(1);
      expect([s.gmail.address, s.more()]).toEqual(['inbox/p2', ['answer of nothing']]);
      s.sched.advance(5000);
      expect([s.isHome(), s.gmail.history.filter((h) => h.hash.startsWith('all/')), s.gmail.box.get(t(2))!.unread]).toEqual([true, [], true]);
    });

    it('goes back at once from its way there, and nothing is told of the conversation', () => {
      for (const seed of SEEDS) {
        const s = scene({ seed });
        s.look(2);
        s.pass(1 + seed * 5);
        expect([s.gmail.address, s.more()], `seed ${seed}`).toEqual(['all/' + longId(t(2)), []]);
        s.engine.hurry();
        s.pass(1);
        expect([s.gmail.address, s.more()], `seed ${seed}`).toEqual(['inbox', ['answer of nothing']]);
        // What is asked for next goes to Gmail as soon as its list is back.
        s.engine.open(t(7));
        const from = s.sched.now;
        while (!s.gmail.address.startsWith('inbox/')) s.sched.advance(1);
        expect(s.sched.now - from, `seed ${seed}`).toBeLessThan(450);
        while (s.engine.showing() !== t(7)) s.sched.advance(1);
      }
    });

    it('is answered where the conversation has come up by then', () => {
      for (const seed of SEEDS) {
        const s = scene({ seed });
        const page = s.gmail as unknown as { toolbar(id: ThreadId): void };
        const { toolbar } = page;
        page.toolbar = (id) => {
          toolbar.call(page, id);
          s.engine.hurry();
        };
        s.look(2);
        s.hears('answer of 2');
        expect([s.gmail.address, s.more()], `seed ${seed}`).toEqual(['inbox', ['peeked 2', 'answer of 2']]);
        s.pass(1000);
        expect(s.isHome()).toBe(true);
      }
    });
  });

  it('its chips are behind: they decide only what nothing else tells', () => {
    const s = scene({ quirks: { oldChips: 1 } });
    // Archived, and Gmail said so: it is not back in the inbox because a chip says it is.
    s.act(1, ARCHIVE, 7);
    s.pass(HEARD_MS + 10);
    expect(s.more()).toContain('acked 1 with Undo');
    s.look(7);
    s.hears('answer of 7');
    expect(s.row()).toMatchObject({ inbox: false, trash: false });
    s.pass(1000);
    // A label Gmail never said a word about: the chips are all there is.
    s.gmail.quirks = { ...s.gmail.quirks, oldChips: 0, noNotice: 1 };
    s.act(2, { type: 'label', label: 'B', on: true }, 7);
    s.pass(HEARD_MS + 1500);
    s.look(7);
    s.pass(3000);
    expect(s.row()).toMatchObject({ inbox: false, labels: ['B'] });
  });

  it('that it left the inbox, or is back in it, is known from the inbox itself, whatever its chips or the last change say', () => {
    const s = scene({ quirks: { oldChips: 1 } });
    // Given a label here, then archived on another device: its row is gone from the list, and its chips are from before all that.
    s.act(1, { type: 'label', label: 'B', on: true }, 5);
    s.pass(HEARD_MS + 1000);
    expect(s.gmail.box.get(t(5))!.labels).toEqual(['B']);
    s.gmail.elsewhere(t(5), ARCHIVE);
    s.gmail.catchUp();
    s.pass(500);
    expect(s.rows()).not.toContain(5);
    s.look(5);
    s.hears('answer of 5');
    expect(s.row()).toMatchObject({ inbox: false, trash: false, labels: ['B'] });
    s.pass(1000);
    // Archived here, and brought back on another device: its row is drawn anew.
    s.act(2, ARCHIVE, 7);
    s.pass(HEARD_MS);
    s.gmail.elsewhere(t(7), BACK);
    s.gmail.catchUp();
    s.pass(500);
    expect(s.rows()).toContain(7);
    s.look(7);
    s.hears('answer of 7');
    expect(s.row()).toMatchObject({ inbox: true, trash: false });
  });

  it('what Gmail never answered the inbox says once all of it was read: archived mail is not back because its chips are behind', () => {
    for (const op of [ARCHIVE, { type: 'trash' }] as const) {
      const s = scene({ page: 3, quirks: { oldChips: 1, noNotice: 1 } });
      s.act(1, op, 3);
      s.hears('told 1');
      // Something else is asked for: Gmail is fetched back before it has left the email by itself.
      s.look(2);
      s.pass(HEARD_MS + 1000);
      expect(s.more()).toContain('silent 1');
      s.look(3);
      s.hears('answer of 3');
      expect(s.row(), 'nothing else is known yet').toMatchObject({ inbox: true });
      s.pass(1000);
      s.engine.read(INBOX, 90);
      s.sched.drain();
      expect(s.events.at(-1)).toMatchObject({ type: 'rows', complete: true });
      s.more();
      s.look(3);
      s.hears('answer of 3');
      expect(s.row()).toMatchObject({ inbox: false, trash: op.type === 'trash' });
    }
  });

  it('but that it is not there says nothing of a deletion where it had left the inbox before', () => {
    const s = scene();
    s.act(1, ARCHIVE, 7);
    s.pass(HEARD_MS + 1000);
    expect(s.more()).toContain('acked 1 with Undo');
    // Deleted from a section of Home then: Gmail does not take that press.
    s.gmail.quirks = { ...s.gmail.quirks, dropped: 1 };
    s.act(2, { type: 'trash' }, 7);
    s.pass(HEARD_MS + 1000);
    expect(s.more()).toContain('silent 2');
    s.engine.read(INBOX, 90);
    s.sched.drain();
    expect(s.more().at(-1)).toBe('answer of inbox');
    s.look(7);
    s.hears('answer of 7');
    expect([s.row()!.inbox, s.row()!.trash, !!s.gmail.box.get(t(7))!.trash]).toEqual([false, false, false]);
  });

  it('that it is in the inbox still stands after a read that could not tell all of it, whatever its chips say', () => {
    const s = scene({ page: 3, quirks: { oldChips: 1 } });
    s.act(1, BACK, 2);
    s.pass(HEARD_MS);
    s.engine.read(INBOX, 90);
    s.sched.drain();
    expect(s.events.at(-1)).toMatchObject({ type: 'rows', complete: true });
    // Mail comes in for as long as the pages are gone through.
    s.engine.read(INBOX, 91);
    const from = s.events.length;
    const over = (): boolean => s.events.slice(from).some((ev) => ev.type === 'rows' && ev.asked);
    for (let n = 20; !over(); n++) {
      s.gmail.arrive(mail(t(n)));
      s.gmail.catchUp();
      s.sched.advance(500);
    }
    expect(s.events.slice(from).filter((ev) => ev.type === 'rows' && ev.asked)).toMatchObject([{ complete: false }]);
    s.look(2);
    s.hears('answer of 2');
    expect(s.row()).toMatchObject({ inbox: true, trash: false, labels: ['B'] });
  });

  it('but not once all of the inbox stands on one page, and it is not there', () => {
    const s = scene({ page: 3, quirks: { oldChips: 1, noNotice: 1 } });
    s.engine.read(INBOX, 90);
    const from = s.events.length;
    for (let n = 20; !s.events.slice(from).some((ev) => ev.type === 'rows' && ev.asked); n++) {
      s.gmail.arrive(mail(t(n)));
      s.gmail.catchUp();
      s.sched.advance(500);
    }
    expect(s.events.filter((ev) => ev.type === 'rows' && ev.asked).at(-1)).toMatchObject({ complete: false });
    // Archived by its id, without a word of Gmail's: it is fetched back before it has left the email by itself.
    s.act(1, ARCHIVE, 3);
    s.hears('told 1');
    s.look(2);
    s.pass(HEARD_MS + 1000);
    expect(s.more()).toContain('silent 1');
    // Most of the rest goes on another device: what is left stands on the first page.
    for (const f of [...s.gmail.box.values()]) if (f.inbox && f.id !== t(7) && f.id !== t(6)) s.gmail.elsewhere(f.id, ARCHIVE);
    s.gmail.catchUp();
    s.pass(2000);
    expect(s.events.filter((ev) => ev.type === 'page').at(-1)).toMatchObject({ complete: true });
    s.look(3);
    s.hears('answer of 3');
    expect(s.row()).toMatchObject({ inbox: false, trash: false });
  });

  it('another conversation comes up there: nothing is taken from it, and nothing is changed', () => {
    const s = scene();
    const page = s.gmail as unknown as { read(id: ThreadId, ...rest: unknown[]): void };
    const { read } = page;
    page.read = (id, ...rest) => read.call(page, id === t(2) ? t(7) : id, ...rest);
    s.look(2);
    s.pass(OPEN_MS + 2000);
    expect(s.calm()).toEqual(['answer of nothing']);
    s.act(7, { type: 'trash' }, 2);
    s.pass(OPEN_MS + 2000);
    expect([s.calm(), s.gmail.did, s.isHome()]).toEqual([['refused 7'], [], true]);
  });
});

describe('a change to one conversation by its id', () => {
  it('Move to Inbox brings back what was archived: told what Gmail shows of it first, then the change, then its answer with Undo', () => {
    for (const seed of SEEDS) {
      const s = scene({ seed });
      // (As in a tab in which the mail had a row before. Else it comes with the next Refresh: rowsDue.ts.)
      s.gmail.newRows = true;
      s.act(7, BACK, 2);
      const took = s.hears('acked 7 with Undo');
      expect(took, `seed ${seed}`).toBeLessThan(1300);
      expect(s.more(), `seed ${seed}`).toEqual(['peeked 2', 'rows of 2', 'told 7', 'acked 7 with Undo']);
      expect(s.events.find((ev) => ev.type === 'rows' && ev.list === byId([t(2)]))).toMatchObject({ stamp: 67, asked: false, complete: false });
      expect(s.row()).toMatchObject({ inbox: false, trash: false, labels: ['B'] });
      s.pass(1500);
      // Back in the list Gmail kept, at its old place, with no Refresh. All mail never came on show.
      expect([s.isHome(), s.rows()], `seed ${seed}`).toEqual([true, [7, 6, 5, 4, 3, 2]]);
      expect(s.more().filter((x) => x.startsWith('news')), `seed ${seed}`).toEqual(['news: 2']);
      expect(s.gmail.did).toEqual([{ cmd: 7, op: BACK, ids: [t(2)] }]);
      expect(s.below().every((a) => a === 'inbox'), `seed ${seed}`).toBe(true);
      // Gmail's own Undo takes it back, as after any change.
      s.gmail.cmd = 8;
      s.engine.undo(8, 7);
      s.pass(1000);
      expect(s.more()).toContain('told 8');
      expect(s.gmail.box.get(t(2))!.inbox).toBe(false);
    }
  });

  it('and what is in Trash', () => {
    const s = scene();
    s.act(7, { type: 'inbox', from: 'trash' }, 1);
    s.sched.drain();
    expect(s.gmail.box.get(t(1))).toMatchObject({ inbox: true, trash: false });
    expect(s.more()).toContain('acked 7 with Undo');
  });

  it.each([
    ['to Trash', 1, { inbox: false, trash: true }],
    ['out of the inbox and not to Trash, where it was in neither as it was brought back', 2, { inbox: false, trash: false }],
  ])("the user takes that back with Gmail's own Undo: it goes %s, and is said to", (_name, n, is) => {
    const s = scene();
    // (A z for a delete: Gmail had not taken the one of 2, and nobody knew.)
    s.act(7, { type: 'inbox', from: 'trash' }, n);
    s.hears('acked 7 with Undo');
    s.pass(1500);
    const link = s.gmail.doc.querySelector<HTMLElement>('.b8.UC.bAp #link_undo')!;
    s.gmail.byUser(() => link.click());
    s.pass(1);
    const theirs = s.events.find((ev) => ev.type === 'theirs')!;
    expect(theirs).toMatchObject({ ids: [t(n)], takes: 7, op: { type: is.trash ? 'trash' : 'archive' } });
    const { inbox, trash } = s.gmail.box.get(t(n))!;
    expect({ inbox, trash: !!trash }).toEqual(is);
  });

  it('Archive, Delete, Mark as unread and a label, on a page Gmail does not have on show', () => {
    const cases: [Op, Partial<Facts>][] = [
      [ARCHIVE, { inbox: false }],
      [{ type: 'trash' }, { inbox: false, trash: true }],
      [UNREAD, { unread: true, inbox: true }],
      [{ type: 'label', label: 'B', on: true }, { labels: ['A', 'C/x', 'B'] }],
      [{ type: 'label', label: 'C/x', on: false }, { labels: ['A'] }],
    ];
    for (const [op, become] of cases) {
      for (const seed of SEEDS.slice(0, 4)) {
        const at = `${JSON.stringify(op)}, seed ${seed}`;
        const s = scene({ seed, page: 3 });
        s.act(7, op, 4);
        s.pass(HEARD_MS + 4000);
        expect(s.calm().filter((x) => !/^(stale|slow)/.test(x)), at).toEqual(['peeked 4', 'rows of 4', 'told 7', 'acked 7 with Undo']);
        expect(s.gmail.box.get(t(4)), at).toMatchObject(become);
        expect(s.gmail.did.map((d) => [d.cmd, d.op]), at).toEqual([[7, op]]);
        expect(s.isHome(), at).toBe(true);
        expect(s.gmail.outOfSight, at).toEqual([]);
      }
    }
  });

  it('Mark as read is done as soon as the conversation is up, with nothing to press, and taken back it is unread again', () => {
    for (const seed of SEEDS) {
      const s = scene({ seed });
      // (No toolbar is waited for either.)
      const page = s.gmail as unknown as { toolbar(id: ThreadId): void };
      const { toolbar } = page;
      page.toolbar = () => {};
      s.act(7, READ, 2);
      s.hears('peeked 2');
      expect(s.more(), `seed ${seed}`).toEqual(['peeked 2', 'rows of 2', 'told 7', 'acked 7']);
      expect(s.row()).toMatchObject({ id: t(2), inbox: false });
      // It is on its way back in the same moment. Gmail has it as read all the same.
      expect([s.gmail.address, s.gmail.did], `seed ${seed}`).toEqual(['inbox', []]);
      s.pass(1000);
      expect([s.isHome(), s.calm(), s.gmail.box.get(t(2))!.unread], `seed ${seed}`).toEqual([true, [], false]);
      page.toolbar = toolbar;
      // z: Gmail has no Undo for it, and that is said at once. So it is marked as unread by its id, in the very moment it comes up.
      s.engine.undo(8, 7);
      s.pass(1);
      expect(s.more(), `seed ${seed}`).toEqual(['refused 8']);
      s.act(9, UNREAD, 2);
      while (s.gmail.visited !== t(2)) s.pass(1);
      expect([s.gmail.did.map((d) => d.op), s.more()], `seed ${seed}`).toEqual([[UNREAD], ['peeked 2', 'rows of 2', 'told 9']]);
      s.pass(5000);
      expect([s.isHome(), s.gmail.box.get(t(2))!.unread, s.more()], `seed ${seed}`).toEqual([true, true, ['acked 9 with Undo']]);
    }
  });

  it('Mark as unread waits a moment where the mail was unread, or nothing is known of it: before that Gmail takes no such press, and stays', () => {
    const mails = [mail(t(3), [], { unread: false }), mail(t(2)), mail(t(1), [], { inbox: false })];
    // Unread on a further page, archived with no row ever seen, and read before.
    for (const [n, wait] of [[2, FRESH_MS], [1, FRESH_MS], [3, 0]] as const) {
      for (const seed of SEEDS) {
        const s = scene({ seed, page: 1, mails });
        // (All of the inbox was read. The first page has only 3: for that one there is a row to press, so it is taken away.)
        if (n === 3) s.gmail.elsewhere(t(3), ARCHIVE), s.gmail.catchUp(), s.pass(500);
        s.more();
        s.act(7, UNREAD, n);
        s.hears(`peeked ${n}`);
        expect(s.hears('told 7'), `seed ${seed}, ${n}`).toBe(wait);
        s.pass(HEARD_MS);
        expect(s.calm(), `seed ${seed}, ${n}`).toContain('acked 7 with Undo');
        expect([s.isHome(), s.gmail.box.get(t(n))!.unread, s.gmail.ignored], `seed ${seed}, ${n}`).toEqual([true, true, []]);
      }
    }
  });

  it('Gmail is never told to come back within a moment of the press after which it leaves by itself: that would be lost on it', () => {
    for (const seed of SEEDS) {
      for (const op of [BACK, UNREAD]) {
        for (const wait of [0, 20, 45]) {
          const s = scene({ seed });
          // Something else waits for Gmail, or everything is let go of.
          s.act(7, op, 2);
          s.hears('told 7');
          const at = s.sched.now;
          s.pass(wait);
          if (seed % 3 === 0) s.engine.stop();
          else if (seed % 3 === 1) s.engine.open(t(7));
          while (s.gmail.address === 'all/' + longId(t(2))) s.sched.advance(1);
          const took = s.sched.now - at;
          // (Let go of: at that very moment. Else once Gmail has answered, which it does within 20ms after it here.)
          expect(took >= HOLD_MS && took <= (Math.max(HOLD_MS + (seed % 3 === 0 ? 0 : 20), wait)), `seed ${seed}, ${op.type}, ${wait}ms: ${took}ms`).toBe(true);
          s.sched.advance(4000);
          expect(s.gmail.address, `seed ${seed}, ${op.type}, ${wait}ms`).toBe(seed % 3 === 1 ? 'inbox/' + longId(t(7)) : 'inbox');
        }
      }
    }
  });

  it('Gmail is kept there until it has answered, and is not looked at for that every few ms: what it answers tells of itself', () => {
    const s = scene({ quirks: { noNotice: 1 } });
    s.gmail.labels = ['A', 'B'];
    s.act(7, { type: 'label', label: 'B', on: true }, 1);
    s.hears('told 7');
    s.pass(200);
    const engine = s.engine as unknown as { step(): void };
    const step = engine.step.bind(s.engine);
    let looks = 0;
    engine.step = () => (looks++, step());
    s.pass(1000);
    expect(s.gmail.address).toBe('all/' + longId(t(1)));
    // (10 of those are the loop's own: LOOK_MS.)
    expect(looks).toBeLessThanOrEqual(15);
  });

  it('a star is put on and taken off, for mail on another page and for mail that is not in the inbox: made, answered, and taken back the same way', () => {
    for (const seed of SEEDS) {
      for (const [n, page] of [[2, undefined], [3, 3]] as const) {
        const s = scene({ seed, page });
        // (By Gmail's key, and by a click on the star where the keys are turned off.)
        s.gmail.keys = seed % 2 === 0;
        const starred = (): boolean => s.gmail.box.get(t(n))!.starred;
        // (On a further page nothing shows it: the inbox is to be read again some time.)
        const said = (): string[] => s.calm().filter((x) => x !== 'stale');
        const at = `seed ${seed}, ${n}`;
        s.act(7, STAR, n);
        s.hears('acked 7');
        expect([said(), starred()], at).toEqual([[`peeked ${n}`, `rows of ${n}`, 'told 7', 'acked 7'], true]);
        s.pass(3000);
        expect([s.isHome(), said(), starred()], at).toEqual([true, [], true]);
        // z: there is no Undo of Gmail's for a star, so it goes the same way back.
        s.engine.undo(8, 7);
        s.pass(1);
        expect(said(), at).toEqual(['refused 8']);
        s.act(9, UNSTAR, n);
        s.hears('acked 9');
        expect([said(), starred()], at).toEqual([[`peeked ${n}`, `rows of ${n}`, 'told 9', 'acked 9'], false]);
        s.pass(3000);
        expect([s.isHome(), said(), starred()], at).toEqual([true, [], false]);
      }
    }
  });

  it('a star that Gmail does not take there is refused, and that is all: there is no row to try it in', () => {
    for (const op of [STAR, UNSTAR]) {
      const mails = MAILS.map((f) => (f.id === t(2) ? { ...f, starred: !op.on } : f));
      const s = scene({ quirks: { dropped: 1 }, mails });
      s.act(7, op, 2);
      s.hears('peeked 2');
      expect(s.hears('refused 7')).toBeLessThan(HEAD_MS + 100);
      expect(s.events.filter((ev) => ev.type === 'refused')).toEqual([{ type: 'refused', cmd: 7 }]);
      expect(s.gmail.address).toBe('inbox');
      s.pass(1000);
      expect([s.isHome(), s.gmail.did, s.gmail.box.get(t(2))!.starred]).toEqual([true, [], !op.on]);
      // Asked for once more, with the email being read by now, it is made there: nobody is sent back to the list for a row.
      s.gmail.quirks = { ...s.gmail.quirks, dropped: 0 };
      s.gmail.wanted = t(2);
      s.engine.open(t(2));
      while (s.engine.showing() !== t(2)) s.sched.advance(1);
      s.act(7, op, 2);
      for (let ms = 0; ms < 2000; ms++) {
        s.sched.advance(1);
        expect(s.engine.showing()).toBe(t(2));
      }
      expect([s.more().slice(-2), s.gmail.box.get(t(2))!.starred]).toEqual([['told 7', 'acked 7'], op.on]);
    }
  });

  it('Gmail gives no notice: that it goes on by itself shows that the change was made, and is waited for', () => {
    for (const seed of SEEDS) {
      const s = scene({ seed, quirks: { noNotice: 1 } });
      s.act(7, BACK, 2);
      s.hears('acked 7');
      expect(s.gmail.address, `seed ${seed}`).not.toBe('inbox/' + longId(t(2)));
      s.pass(1500);
      expect(s.isHome(), `seed ${seed}`).toBe(true);
      expect(s.gmail.box.get(t(2))!.inbox).toBe(true);
      expect(s.below().every((a) => a === 'inbox'), `seed ${seed}`).toBe(true);
    }
    // Nor does any row show it: of mail on a further page of the inbox Gmail has no list on show.
    const s = scene({ page: 3, quirks: { noNotice: 1 } });
    s.act(7, ARCHIVE, 4);
    expect(s.hears('acked 7')).toBeLessThan(HEARD_MS);
    expect(s.gmail.box.get(t(4))!.inbox).toBe(false);
  });

  it('Gmail does not take the press: it is given its time, and is back', () => {
    for (const seed of SEEDS) {
      const s = scene({ seed, quirks: { dropped: 1 } });
      s.act(7, BACK, 2);
      expect(s.hears('silent 7')).toBeGreaterThan(HEARD_MS);
      s.pass(1000);
      expect([s.isHome(), s.more().slice(-3)]).toEqual([true, ['told 7', 'slow', 'silent 7']]);
      // Something else waits for Gmail: that is not kept waiting for an answer that takes 0.1s where one comes.
      s.act(8, BACK, 2);
      s.hears('told 8');
      // (The look the engine takes every LOOK_MS is put off: in the moment the time is over it would come anyway.)
      const engine = s.engine as unknown as { poll: (() => void) | null };
      engine.poll?.();
      engine.poll = null;
      let ms = 30;
      s.pass(ms);
      s.engine.open(t(7));
      for (const there = s.gmail.address; s.gmail.address === there; ms++) s.sched.advance(1);
      expect([seed, ms]).toEqual([seed, ANSWER_MS]);
      s.sched.advance(2000);
      expect(s.engine.showing()).toBe(t(7));
    }
  });

  it('another email is asked for before Gmail has gone on from there by itself: it gets there by its inbox, for its own step and ours would cross', () => {
    for (const seed of SEEDS) for (const op of [ARCHIVE, UNREAD]) {
      const s = scene({ page: 3, seed, quirks: { bySelf: 1 } });
      // (As long as real Gmail takes. One that takes longer than AGAIN_MS is asked for once more: saidAgain.ts, and its scenes.)
      s.gmail.newAfter = [471, 1047];
      s.act(9, op, 4);
      s.hears('told 9');
      s.engine.open(t(7));
      // (What Gmail is told, and not where it is a moment later: the inbox may be there for less than that.)
      const sent: string[] = [];
      const { env } = s.gmail;
      const go = env.go.bind(env);
      env.go = (to, ...how) => (sent.push(to), go(to, ...how));
      s.sched.drain();
      expect(sent, `${op.type}, seed ${seed}`).toEqual(['inbox', 'inbox/' + longId(t(7))]);
      expect([s.engine.showing(), s.gmail.address], `${op.type}, seed ${seed}`).toEqual([t(7), 'inbox/' + longId(t(7))]);
    }
  });

  it('nor is a press that Gmail did not take said to be answered as Gmail comes back early, for something else that waits', () => {
    const s = scene({ page: 3, quirks: { dropped: 1 } });
    s.act(9, ARCHIVE, 4);
    s.hears('told 9');
    s.engine.open(t(7));
    s.sched.advance(10_000);
    expect([s.engine.showing(), s.gmail.box.get(t(4))!.inbox]).toEqual([t(7), true]);
    expect(s.more().filter((x) => x.endsWith(' 9'))).toEqual(['told 9', 'silent 9']);
  });

  it("nor as the user goes to Gmail's list of all mail with its own keys: it goes there by itself too, after a change it took", () => {
    const s = scene({ page: 3, quirks: { dropped: 1 } });
    s.act(9, ARCHIVE, 4);
    s.hears('told 9');
    s.pass(200);
    // (g a, as the screen says it, and as Gmail does it.)
    s.engine.allMail();
    s.gmail.visit('all');
    s.sched.advance(HEARD_MS + 1000);
    expect(s.more().filter((x) => x.endsWith(' 9'))).toEqual(['told 9', 'silent 9']);
    // And it stays there: that is where the user wants to be.
    expect([s.gmail.address, s.engine.atHome()]).toEqual(['all', false]);
    // Where Gmail's keys are off nothing comes of g a. A moment later it is Gmail alone that goes there, and it is brought back.
    const off = scene({ page: 3, quirks: { noNotice: 1 } });
    off.engine.allMail();
    off.pass(1100);
    off.act(9, ARCHIVE, 4);
    off.hears('acked 9');
    off.pass(1500);
    expect(off.isHome()).toBe(true);
    // Nor is the user brought back from there who has opened that very email meanwhile, and leaves it like that.
    const read = scene();
    read.act(7, BACK, 2);
    read.hears('acked 7 with Undo');
    read.engine.open(t(2));
    while (read.engine.showing() === null) read.sched.advance(1);
    read.engine.allMail();
    read.gmail.visit('all');
    read.sched.advance(3000);
    expect([read.gmail.address, read.engine.atHome()]).toEqual(['all', false]);
  });

  it('a row that is on its way back into the list is waited for: the next change is made in it', () => {
    for (const seed of SEEDS) {
      const s = scene({ seed });
      s.gmail.newRows = true;
      s.act(7, BACK, 2);
      s.hears('told 7');
      s.act(8, ARCHIVE, 2);
      s.pass(HEARD_MS + 3000);
      expect(s.gmail.did.map((d) => [d.cmd, d.op.type, nums(d.ids)]), `seed ${seed}`).toEqual([[7, 'inbox', '2'], [8, 'archive', '2']]);
      expect(s.gmail.box.get(t(2))!.inbox, `seed ${seed}`).toBe(false);
      // Gmail went out once.
      expect(s.been.filter((a) => a.startsWith('all/')), `seed ${seed}`).toHaveLength(1);
    }
  });

  it('no row is waited for that stands on a further page: mail brought back that is to be unread again', () => {
    // (It is on the second page of two, and then on the only one: there its row comes, and it is done in that.)
    for (const page of [3, undefined]) {
      const s = scene({ page });
      s.gmail.newRows = true;
      s.act(1, BACK, 2);
      s.hears('acked 1 with Undo');
      while (!s.isHome()) s.pass(1);
      s.more();
      s.act(2, UNREAD, 2);
      s.pass(ROW_MS / 7);
      expect(s.gmail.address, `${page} on a page`).toBe(page ? 'all/' + longId(t(2)) : 'inbox');
      s.hears('told 2');
      expect(s.more().includes('peeked 2')).toBe(page === 3);
      s.pass(3000);
      expect(s.gmail.box.get(t(2))).toMatchObject({ inbox: true, unread: true });
    }
  });

  it('and one that does not come after all is found by its id', () => {
    const s = scene();
    s.engine.open(t(7));
    s.sched.advance(2000);
    s.act(1, ARCHIVE, 7);
    s.sched.advance(2000);
    s.engine.open(t(6));
    s.sched.advance(2000);
    // Taken back while an email is up: its row is missing from the list Gmail keeps, for some ten seconds.
    s.gmail.quirks = { ...s.gmail.quirks, keptOut: 1 };
    s.gmail.cmd = 2;
    s.engine.undo(2, 1);
    s.sched.advance(1000);
    s.engine.close();
    s.sched.advance(600);
    expect(s.rows()).not.toContain(7);
    s.more();
    s.act(3, UNREAD, 7);
    s.sched.advance(ROW_MS - 100);
    expect(s.more().filter((x) => x.startsWith('peeked'))).toEqual([]);
    s.sched.advance(2000);
    expect(s.more()).toContain('peeked 7');
    expect(s.gmail.box.get(t(7))!.unread).toBe(true);
  });

  it('cannot be made there: refused, with Gmail back', () => {
    // The toolbar over the email never has its buttons.
    const s = scene();
    const page = s.gmail as unknown as { toolbar(id: ThreadId): void };
    const { toolbar } = page;
    page.toolbar = (id) => {
      toolbar.call(page, id);
      s.gmail.doc.querySelector('div.aeH [act="8"]')?.remove();
    };
    s.act(7, BACK, 2);
    s.hears('peeked 2');
    expect(s.hears('refused 7')).toBeLessThan(BAR_MS + 200);
    s.pass(1000);
    expect([s.isHome(), s.gmail.did]).toEqual([true, []]);
  });

  it('nor can it with that one button missing: Gmail is not left there either', () => {
    const s = scene({ page: 3 });
    const page = s.gmail as unknown as { toolbar(id: ThreadId): void };
    const { toolbar } = page;
    page.toolbar = (id) => {
      toolbar.call(page, id);
      s.gmail.doc.querySelector('div.aeH [act="7"]')?.remove();
    };
    s.act(7, ARCHIVE, 4);
    s.hears('refused 7');
    s.pass(1000);
    expect([s.isHome(), s.gmail.did, s.gmail.box.get(t(4))!.inbox]).toEqual([true, [], true]);
  });

  it('it does not come up: refused, with Gmail back', () => {
    const s = scene();
    s.gmail.vanish(t(2));
    s.act(7, BACK, 2);
    s.pass(3000);
    expect([s.more(), s.isHome()]).toEqual([['refused 7'], true]);
  });

  it('that conversation is up in the reader: what brings it back to the inbox is not there, so Gmail goes to its list first', () => {
    const s = scene();
    s.engine.open(t(7));
    s.sched.advance(2000);
    s.act(7, BACK, 7);
    s.sched.advance(5000);
    expect(s.more()).toContain('acked 7 with Undo');
    expect(s.isHome()).toBe(true);
  });
});

describe('with the core in it', () => {
  const full = (n: number, seed = 1, quirks: Partial<Quirks> = {}): PageWorld => pageStarted(Array.from({ length: n }, (_, i) => mail(t(n - i))), { seed, quirks: { bySelf: 0, ...quirks }, screen: true });
  /** Time passes, with mail that is unread in the inbox showing as that all along, and nothing but the list on show. */
  const pass = (w: PageWorld, ms: number, rows: readonly string[]): void => {
    for (let i = 0; i < ms; i += 5) {
      w.sched.advance(5);
      expect(w.core.rows()).toEqual(rows);
      expect(w.core.rows().map((id) => w.core.facts(id)!.unread)).toEqual(rows.map(() => true));
      expect(w.gmail.doc.documentElement.getAttribute('data-tidings-stage')).toBe('list');
    }
  };

  it('two mails archived long ago are brought back with z z, one after the other: both stay, unread as they were', () => {
    for (const seed of SEEDS.slice(0, 4)) {
      const w = full(4, seed);
      w.core.act(ARCHIVE);
      w.sched.advance(300);
      w.core.act(ARCHIVE);
      w.sched.advance(20_000);
      expect(w.core.rows()).toEqual([t(2), t(1)]);
      w.core.undo();
      w.core.undo();
      pass(w, 15_000, [t(4), t(3), t(2), t(1)]);
      expect(w.core.failures()).toEqual([]);
      for (const id of [t(4), t(3)]) expect(w.gmail.box.get(id), `seed ${seed}`).toMatchObject({ inbox: true, unread: true });
      // A read of the whole inbox has nothing to add.
      w.runner.refresh();
      pass(w, 10_000, [t(4), t(3), t(2), t(1)]);
      w.dispose();
    }
  });

  it('and right after they were archived, where Gmail\'s own Undo is for the second one only', () => {
    for (const seed of SEEDS.slice(0, 4)) {
      const w = full(4, seed);
      w.core.act(ARCHIVE);
      w.core.act(ARCHIVE);
      w.sched.advance(2500);
      w.core.undo();
      w.core.undo();
      pass(w, 15_000, [t(4), t(3), t(2), t(1)]);
      expect(w.core.failures()).toEqual([]);
      for (const id of [t(4), t(3)]) expect(w.gmail.box.get(id), `seed ${seed}`).toMatchObject({ inbox: true, unread: true });
      w.dispose();
    }
  });

  it('mail that is not in the inbox any more is marked as read, and is unread again with z, however soon', () => {
    for (const seed of SEEDS.slice(0, 6)) {
      const w = full(4, seed);
      w.core.act(ARCHIVE);
      w.sched.advance(20_000);
      const unread = (): boolean => w.core.facts(t(4))!.unread;
      w.core.actOn([t(4)], READ);
      expect(unread()).toBe(false);
      // Before Gmail was told, and long after it.
      w.sched.advance(seed % 2 ? seed * 100 : 8000);
      expect(unread(), `seed ${seed}`).toBe(false);
      w.core.undo();
      for (let ms = 0; ms < 15_000; ms += 5) {
        w.sched.advance(5);
        expect(unread(), `seed ${seed}, ${ms}ms`).toBe(true);
      }
      expect([w.core.failures(), w.gmail.box.get(t(4))], `seed ${seed}`).toEqual([[], expect.objectContaining({ inbox: false, unread: true })]);
      w.dispose();
    }
  });

  it('an email opened in the middle of it comes up, and stays', () => {
    const w = full(4);
    w.core.act(ARCHIVE);
    w.sched.advance(20_000);
    w.core.undo();
    w.sched.advance(100);
    w.core.open(t(2));
    w.sched.advance(4000);
    expect([w.core.view.open, w.engine.showing()]).toEqual([t(2), t(2)]);
    w.core.close();
    w.sched.drain();
    expect(w.core.rows()).toEqual([t(4), t(3), t(2), t(1)]);
    expect(w.gmail.box.get(t(4))).toMatchObject({ inbox: true, unread: true });
    w.dispose();
  });

  it('one is opened as soon as it was brought back: it stays up, though Gmail was about to leave it for its list of all mail', () => {
    for (const seed of SEEDS) {
      const w = full(4, seed);
      // (Where that list was on show before it leaves sooner.)
      if (seed % 2) {
        w.gmail.visit('all');
        w.sched.advance(1000);
        w.gmail.visit('inbox');
        w.sched.advance(1000);
      }
      w.core.act(ARCHIVE);
      w.sched.advance(20_000);
      w.core.undo();
      const press = w.gmail as unknown as { departing: object | null };
      while (!press.departing) w.sched.advance(1);
      w.sched.advance(seed * 5);
      w.core.open(t(4));
      for (let ms = 0; ms < 8000; ms++) {
        w.sched.advance(1);
        expect(w.engine.atHome(), `seed ${seed}, ${ms}ms`).toBe(true);
      }
      expect([w.core.view.open, w.engine.showing(), w.gmail.address], `seed ${seed}`).toEqual([t(4), t(4), 'inbox/' + longId(t(4))]);
      expect(w.core.rows()).toContain(t(4));
      w.dispose();
    }
  });
});
