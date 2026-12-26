/**
 * Many conversations changed in the list of a search, behind our list
 * (act/gather.ts), on the page made for tests: the whole of the new
 * structure, with a bundle that is scattered over the pages of the inbox.
 * The page does what was measured on real Gmail (live 2026-12-25, round 18),
 * and where a scene says so something harder.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { labelView, type Facts, type ThreadId } from '../core/types';
import type { Quirks } from '../fakepage/page';
import { pageStarted, type PageWorld, type PageWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';
import { GATHER_MS } from './gmailPort';
import { longId } from './token';

const t = (n: number): ThreadId => 'thread-f:' + n;
const WORK = labelView('Work');
/** An inbox of `n` conversations, one in `each` of them Work's. */
const scattered = (each = 3, n = 60): Facts[] => Array.from({ length: n }, (_, i) => mail(t(1000 - i), [i % each === 1 ? 'Work' : 'News'], { unread: i % 2 === 0 }));
const of = (mails: readonly Facts[], label: string): ThreadId[] => mails.filter((f) => f.labels.includes(label)).map((f) => f.id);

const worlds: PageWorld[] = [];
/** (The pages of a test are let go of only once the event loop has gone round.) */
afterEach(() => new Promise<void>((done) => {
  for (const w of worlds.splice(0)) w.dispose();
  setTimeout(done, 0);
}));
function start(mails: readonly Facts[], quirks: Partial<Quirks> = {}, more: PageWorldOptions = {}): PageWorld {
  const w = pageStarted(mails, { page: 10, screen: true, gathers: true, quirks: { bySelf: 0, ...quirks }, ...more });
  worlds.push(w);
  w.core.show(WORK, 'panel');
  return w;
}
const inbox = (w: PageWorld): ThreadId[] => w.gmail.order.filter((id) => w.gmail.box.get(id)!.inbox);
/** Every change Gmail made to several at once: what, and to how many. */
const did = (w: PageWorld): string => w.gmail.did.map((d) => `${d.op.type} ${d.ids.length}`).join(', ');
const asked = (w: PageWorld, from: number): string => w.calls.slice(from).flatMap((c) => (c.type === 'act' ? [c.among ? `[${c.ids.length}]` : String(c.ids.length)] : c.type === 'undo' ? ['undo'] : [])).join(' ');
/** Time passes until `is` holds: how long that took, ms. */
const until = (w: PageWorld, is: () => boolean, limit = 200_000): number => {
  const at = w.sched.now;
  while (!is()) {
    if (w.sched.now - at > limit) throw new Error('it never came to that');
    w.sched.advance(10);
  }
  return w.sched.now - at;
};
const told = (w: PageWorld) => until(w, () => !w.core.commands.open().length);
/** What holds in the end of every scene: Gmail has what the screen has, no row is ticked, nothing was pressed that is not on show, and Gmail is on its inbox. */
const atRest = (w: PageWorld, mails: readonly Facts[], back: boolean) => {
  w.sched.drain();
  expect([inbox(w), w.core.rows(WORK), w.core.failures(), w.gmail.ticks(), w.gmail.outOfSight, w.gmail.address]).toEqual([back ? mails.map((f) => f.id) : of(mails, 'News'), back ? of(mails, 'Work') : [], [], [], [], 'inbox']);
  // (What was unread is unread.)
  for (const f of mails) expect({ ...w.gmail.box.get(f.id)!, inbox: true, trash: false }, f.id).toEqual({ ...f, trash: false });
};

describe('a bundle all over the pages of the inbox', () => {
  /** 80 of 240, over five pages. What it took before was 91.5 s (`now` false; it takes the test half a minute, so it is not asked for again each time). */
  const big = (gathers: boolean): number => {
    const mails = scattered(3, 240);
    const w = start(mails, {}, { gathers, page: 50 });
    w.core.clear({ type: 'archive' });
    const took = told(w);
    if (process.env.TIDINGS_SAYS) console.log(`80 of 240 ${gathers ? 'by way of a search' : 'as before'}: ${took}ms`);
    atRest(w, mails, false);
    expect(did(w) === 'archive 50, archive 30').toBe(gathers);
    return took;
  };

  it('of 80 goes in two pages of a search, in seconds, where it took a minute and a half', () => {
    expect(big(true)).toBeLessThan(8_000);
    if (process.env.TIDINGS_SAYS) expect(big(false)).toBeGreaterThan(30_000);
  }, 120_000);

  /** How long what the user does half a second after such a clear is waited for: a change to mail of the inbox's first page and to mail of its last one, and an email that is opened. */
  const waits = (n: number, gathers: boolean): number[] =>
    [1, n - 1].map((at) => {
      const mails = scattered(3, n);
      const w = start(mails, {}, { gathers, page: 50 });
      w.core.clear({ type: 'archive' });
      w.sched.advance(500);
      const next = mails[at + (at === 1 ? 1 : 0)]!;
      w.core.actOn([next.id], { type: 'star', on: true });
      return until(w, () => w.gmail.box.get(next.id)!.starred, 900_000);
    });

  it('and the next change is not kept waiting for long, wherever its mail stands', () => {
    const [near, far] = waits(240, true) as [number, number];
    // (TIDINGS_SAYS="600 old": of 200 that stand in 600, the way it was before.)
    const [n, old] = (process.env.TIDINGS_SAYS ?? '').split(' ');
    if (Number(n) > 1) console.log(`the next change behind ${Number(n) / 3} of ${n}, ${old ? 'as before' : 'by way of a search'} (mail of the first page, of the last page): ${waits(Number(n), !old).join(', ')}ms`);
    expect([near < 8_000, far < 9_000]).toEqual([true, true]);
  }, 600_000);

  it('a second one goes as fast as the first, also in the middle of a read of the inbox: that is made after it', () => {
    const mails = Array.from({ length: 60 }, (_, i) => mail(t(1000 - i), [['News', 'Work', 'Play'][i % 3]!]));
    const w = start(mails);
    w.core.clear({ type: 'archive' });
    const first = told(w);
    w.runner.refresh();
    w.sched.advance(300);
    const from = w.calls.length;
    w.core.show(labelView('Play'), 'panel');
    w.core.clear({ type: 'archive' });
    // (0.9s of it is the way back from the page that read was at. It took 7.6s to wait for its end.)
    expect(told(w)).toBeLessThan(first + 1500);
    expect([did(w), asked(w, from)]).toEqual(['archive 10, archive 10, archive 10, archive 10', '[20] [10]']);
    w.sched.drain();
    expect(w.calls.at(-1)?.type).toBe('read');
    atRest(w, mails, false);
  });

  it('and is deleted the same way', () => {
    const mails = scattered();
    const w = start(mails);
    w.core.clear({ type: 'trash' });
    told(w);
    expect([did(w), of(mails, 'Work').every((id) => w.gmail.box.get(id)!.trash)]).toEqual(['trash 10, trash 10', true]);
    atRest(w, mails, false);
  });

  it('mail that came in with the label since, or is in the bundle and was not on screen, is left alone', () => {
    const mails = scattered(6);
    const w = start(mails, { bySelf: 1 });
    w.core.clear({ type: 'archive' });
    w.sched.advance(200);
    w.gmail.arrive(mail(t(2000), ['Work']));
    // (One of them was archived somewhere else, and one has lost its label: they are not in that list.)
    w.gmail.elsewhere(of(mails, 'Work')[3]!, { type: 'archive' });
    w.sched.drain();
    expect(inbox(w)).toEqual([t(2000), ...of(mails, 'News')]);
    expect([w.core.rows(WORK), w.core.failures(), w.gmail.ticks()]).toEqual([[t(2000)], [], []]);
  });
});

describe('as real Gmail does it', () => {
  it('the copies it has of the ticked rows, and the toolbars that are out of sight, are passed over: one press, for all of them', () => {
    const mails = scattered(6);
    const w = start(mails);
    const from = w.calls.length;
    w.core.clear({ type: 'archive' });
    until(w, () => did(w) !== '');
    const main = w.gmail.doc.querySelector('div[role="main"]')!;
    expect([main.querySelectorAll('tr.zA.x7').length, main.querySelectorAll('[act="7"]').length]).toEqual([30, 2]);
    atRest(w, mails, false);
    expect([asked(w, from), did(w)]).toEqual(['[10]', 'archive 10']);
  });

  it('the rows are there all at once: they are ticked in the first look that has them, whenever the count comes', () => {
    const mails = scattered(6);
    const w = start(mails);
    w.gmail.countMs = [3000, 3000];
    w.core.clear({ type: 'archive' });
    const came = until(w, () => w.gmail.address.startsWith('search') && !!w.gmail.doc.querySelector('.fake-hidden'));
    expect(until(w, () => did(w) !== '')).toBeLessThanOrEqual(60);
    expect(came).toBeLessThan(1200);
    atRest(w, mails, false);
  });

  it('it is sent back only once its notice is up, which is known to outlast the way back, and at once then', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const mails = scattered(6);
      const w = start(mails, {}, { seed });
      w.core.clear({ type: 'archive' });
      until(w, () => did(w) !== '');
      const up = (): boolean => !!w.gmail.doc.querySelector('.b8.UC.bAp #link_undo');
      const at = w.sched.now;
      while (!up()) {
        expect(w.gmail.address, `seed ${seed}`).toMatch(/^search/);
        w.sched.advance(1);
      }
      expect(w.sched.now - at, `seed ${seed}`).toBeGreaterThanOrEqual(31);
      expect(until(w, () => w.gmail.address === 'inbox'), `seed ${seed}`).toBeLessThanOrEqual(30);
      expect(up(), `seed ${seed}`).toBe(true);
      atRest(w, mails, false);
    }
  }, 30_000);
});

describe('more than one page of the search, which nobody has seen on real Gmail', () => {
  /** 40 of 120 in pages of ten, each page of the search but the last one full. How long it took, what was asked and which pages Gmail was sent to. */
  const clear = (quirks: Partial<Quirks>, more: (w: PageWorld) => void = () => {}, after: (w: PageWorld) => void = () => {}) => {
    const mails = scattered(3, 120);
    const w = start(mails, quirks);
    more(w);
    const went: string[] = [];
    const from = w.calls.length;
    const at = w.sched.now;
    w.core.clear({ type: 'archive' });
    while (w.core.commands.open().length) {
      w.sched.advance(10);
      const page = /^search\/[^/]*(\/p\d+)?$/.exec(w.gmail.address);
      const now = page ? (page[1] ?? '/p1').slice(1) : '';
      if ((went.at(-1) ?? '') !== now) went.push(now);
      if (w.sched.now - at > 200_000) throw new Error('it never came to that');
    }
    const took = w.sched.now - at;
    after(w);
    atRest(w, mails, false);
    return { took, asked: asked(w, from), did: did(w), went: went.filter(Boolean).join(' ') };
  };

  it('the next ones move up: each time they are on its first page', () => {
    const { took, ...rest } = clear({});
    expect(rest).toEqual({ asked: '[40] [30] [20] [10]', did: Array(4).fill('archive 10').join(', '), went: 'p1 p1 p1 p1' });
    expect(took).toBeLessThan(6_000);
  });

  it('those archived a moment ago stand there still: the pages after that have the others', () => {
    const { took, ...rest } = clear({ oldFound: 1 });
    expect(rest).toEqual({ asked: '[40] [30] [20] [10]', did: Array(4).fill('archive 10').join(', '), went: 'p1 p1 p2 p1 p2 p3 p1 p2 p3 p4' });
    expect(took).toBeLessThan(14_000);
  });

  it('its count is late, or says "many": the same', () => {
    for (const quirks of [{ oldFound: 1 }, { oldFound: 1, many: 1 }, { many: 1 }]) {
      const { did: made } = clear(quirks, (w) => (w.gmail.countMs = [400, 900]));
      expect(made).toBe(Array(4).fill('archive 10').join(', '));
    }
  }, 30_000);

  it('no page has the rest: they go one by one, and all of it is done', () => {
    // (Eleven have lost their label somewhere else, until all of it is done: no search finds them.)
    const relabel = (from: string, to: string) => ({ gmail: { box } }: PageWorld): void => {
      for (const f of [...box.values()].filter((f) => f.labels[0] === from).slice(-11)) box.set(f.id, { ...f, labels: [to] });
    };
    const { asked: calls, did: made } = clear({ oldFound: 1, many: 1 }, relabel('Work', 'Club'), relabel('Club', 'Work'));
    // (Beside those Gmail is told to make mail unread again that was unread, and was opened behind our list for it.)
    expect(calls.startsWith('[40] [30] [20] [11] 1 1')).toBe(true);
    expect(made.split(', ').filter((d) => d === 'archive 1')).toHaveLength(11);
  });
});

describe('z', () => {
  it('before Gmail was told: it never is, and it is free for the next thing at once', () => {
    for (const ms of [0, 100, 300, 500]) {
      const mails = scattered();
      const w = start(mails);
      const from = w.calls.length;
      w.core.clear({ type: 'archive' });
      w.sched.advance(ms);
      w.core.undo();
      expect(w.core.rows(WORK), `${ms}ms`).toEqual(of(mails, 'Work'));
      expect(told(w), `${ms}ms`).toBeLessThanOrEqual(60);
      expect([asked(w, from), did(w)], `${ms}ms`).toEqual(['[20]', '']);
      expect(until(w, () => w.gmail.address === 'inbox'), `${ms}ms`).toBeLessThanOrEqual(400);
      atRest(w, mails, true);
    }
  });

  it("in the middle of it, or right after it: 10 on one page are brought back by Gmail's own Undo, in one go", () => {
    for (const ms of [1000, 1500, 2500, 5000]) {
      const mails = scattered(6);
      const w = start(mails);
      const from = w.calls.length;
      w.core.clear({ type: 'archive' });
      w.sched.advance(ms);
      w.core.undo();
      expect(w.core.rows(WORK), `${ms}ms`).toEqual(of(mails, 'Work'));
      told(w);
      expect([asked(w, from), did(w)], `${ms}ms`).toEqual(['[10] undo', 'archive 10, inbox 10']);
      atRest(w, mails, true);
    }
  }, 30_000);

  it("where Gmail's notice goes with the search, and long after: they are brought back in the list of their label, in one go", () => {
    for (const [quirks, ms] of [[{ noteGoes: 1 }, 5000], [{}, 60_000]] as const) {
      const mails = scattered(6);
      const w = start(mails, quirks);
      w.core.clear({ type: 'archive' });
      w.sched.advance(ms);
      expect(did(w)).toBe('archive 10');
      w.core.undo();
      expect(w.core.rows(WORK)).toEqual(of(mails, 'Work'));
      expect(told(w)).toBeLessThan(4000);
      expect(did(w)).toBe('archive 10, inbox 10');
      atRest(w, mails, true);
    }
  });

  it('that way too their rows are waited for: a star on one of them right behind it is put on in its row, and Gmail is not sent to it by its id', () => {
    const mails = scattered(6);
    const w = start(mails, { noteGoes: 1 });
    w.core.clear({ type: 'archive' });
    w.sched.advance(5000);
    w.core.undo();
    until(w, () => did(w) === 'archive 10, inbox 10');
    const been = new Set<string>();
    w.core.actOn([of(mails, 'Work')[1]!], { type: 'star', on: true });
    until(w, () => (been.add(w.gmail.address), did(w) === 'archive 10, inbox 10, star 1'));
    expect([...been].filter((a) => !a.startsWith('search/'))).toEqual(['inbox']);
    w.sched.drain();
    expect(w.core.rows(WORK)).toEqual(of(mails, 'Work'));
  });

  it("of one that was told in parts: Gmail's own Undo for the last part, and the list of their label for the others", () => {
    for (const oldFound of [0, 1]) {
      const mails = scattered();
      const w = start(mails, { oldFound });
      const from = w.calls.length;
      w.core.clear({ type: 'archive' });
      told(w);
      w.core.undo();
      expect(w.core.rows(WORK)).toEqual(of(mails, 'Work'));
      expect(told(w)).toBeLessThan(4500);
      expect([asked(w, from), did(w)]).toEqual(['[20] [10] undo [10]', 'archive 10, archive 10, inbox 10, inbox 10']);
      atRest(w, mails, true);
    }
  });

  it('of mail that was deleted: the same, in the list of all mail with their label, Trash and all; and one by one where that has no button for it', () => {
    for (const noInbox of [false, true]) {
      const mails = scattered();
      const w = start(mails);
      w.core.clear({ type: 'trash' });
      told(w);
      w.gmail.noInbox = noInbox;
      w.core.undo();
      expect(w.core.rows(WORK)).toEqual(of(mails, 'Work'));
      const took = told(w);
      expect(did(w).split(', ').filter((d) => !d.startsWith('read'))).toEqual(['trash 10', 'trash 10', 'inbox 10', ...(noInbox ? Array(10).fill('inbox 1') : ['inbox 10'])]);
      if (!noInbox) expect(took).toBeLessThan(4500);
      atRest(w, mails, true);
    }
  });

  it('where the list of their label has no button for it: one by one', () => {
    const mails = scattered(6);
    const w = start(mails);
    w.core.clear({ type: 'archive' });
    told(w);
    w.sched.advance(60_000);
    w.gmail.noInbox = true;
    w.core.undo();
    told(w);
    expect(did(w).split(', ').filter((d) => !d.startsWith('read'))).toEqual(['archive 10', ...Array(10).fill('inbox 1')]);
    atRest(w, mails, true);
  });

  it('as the first page of two is told: the second never is', () => {
    const mails = scattered();
    const w = start(mails);
    w.core.clear({ type: 'archive' });
    until(w, () => did(w) !== '');
    w.core.undo();
    told(w);
    expect(did(w)).toBe('archive 10, inbox 10');
    atRest(w, mails, true);
  });
});

describe('real Gmail may do it otherwise than is known', () => {
  it('its rows stay in the list of the search: they are not gone by, and it is done', () => {
    const mails = scattered();
    const w = start(mails, { foundStays: 1 });
    w.core.clear({ type: 'archive' });
    expect(told(w)).toBeLessThan(8_000);
    expect(did(w)).toBe('archive 10, archive 10');
    atRest(w, mails, false);
  });

  it('no notice comes: the inbox is read, and shows that it is done', () => {
    const mails = scattered(6);
    const w = start(mails, { noNotice: 1 });
    w.core.clear({ type: 'archive' });
    atRest(w, mails, false);
    expect(did(w)).toBe('archive 10');
  });

  it('the boxes there take no click: nothing is pressed, and the change goes the way it went before', () => {
    const mails = scattered(6);
    const w = start(mails, { deafFound: 1 });
    const from = w.calls.length;
    w.core.clear({ type: 'archive' });
    atRest(w, mails, false);
    expect(asked(w, from).split(' ').filter((n) => n.startsWith('['))).toEqual(['[10]']);
  });

  it('the search does not come, or finds nothing, or not all of them: the same', () => {
    for (const how of ['never', 'nothing', 'some']) {
      const mails = scattered(6);
      const w = start(mails, { missed: how === 'some' ? 0.4 : how === 'nothing' ? 1 : 0 });
      if (how === 'never') w.gmail.quirks.stalls = 1;
      const from = w.calls.length;
      w.core.clear({ type: 'archive' });
      if (how === 'never') {
        w.sched.advance(GATHER_MS - 500);
        expect(asked(w, from)).toBe('[10]');
        w.gmail.quirks.stalls = 0;
      }
      // (Where it says that it finds nothing that is known at once.)
      if (how === 'nothing') {
        w.sched.advance(3500);
        expect(asked(w, from)).toMatch(/^\[10\] \d/);
      }
      atRest(w, mails, false);
    }
  });

  it('with every habit the page has the screen has what Gmail has in the end, and no other mail was touched', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const mails = scattered(seed % 2 ? 6 : 3);
      const w = start(mails, { dropped: 0.1, noNotice: 0.3, unticked: 0.1, slowBar: 0.5, staysPut: 0.5, oldCount: 0.5, oddSearch: 0.5, foundStays: 0.5, noteGoes: 0.5, deafFound: 0.02, missed: 0.1 }, { seed });
      w.core.clear({ type: 'archive' });
      if (seed % 4 === 0) w.sched.advance(seed * 400), w.core.undo();
      w.sched.drain();
      expect([w.core.rows(WORK), of(mails, 'News').every((id) => w.gmail.box.get(id)!.inbox), w.gmail.ticks(), w.gmail.outOfSight], `seed ${seed}`).toEqual([inbox(w).filter((id) => of(mails, 'Work').includes(id)), true, [], []]);
    }
  }, 60_000);
});

describe('the user does something else meanwhile', () => {
  it('an email asked for before Gmail was told comes as fast as in the middle of a search for Home, and the change goes once it is left', () => {
    for (const ms of [0, 100, 600, 1100]) {
      const mails = scattered(6);
      const w = start(mails);
      w.core.clear({ type: 'archive' });
      w.sched.advance(ms);
      const id = of(mails, 'News')[0]!;
      w.core.open(id);
      const took = until(w, () => w.engine.showing() === id);
      expect(took, `${ms}ms`).toBeLessThan(2200);
      w.sched.advance(20_000);
      // (Told already as the email was asked for, it was told once.)
      const before = did(w);
      expect(['', 'archive 10'], `${ms}ms`).toContain(before);
      expect(w.engine.showing()).toBe(id);
      w.core.close();
      w.gmail.box.set(id, { ...w.gmail.box.get(id)!, unread: mails.find((f) => f.id === id)!.unread });
      w.sched.drain();
      expect([did(w), inbox(w), w.core.failures(), w.gmail.ticks()], `${ms}ms`).toEqual(['archive 10', of(mails, 'News'), [], []]);
    }
  }, 30_000);

  it('they take Gmail somewhere else: nothing is told there, and the change goes when they are back', () => {
    for (const to of ['sent', 'inbox/' + longId(t(1000))]) {
      const mails = scattered(6);
      const w = start(mails);
      w.core.clear({ type: 'archive' });
      w.sched.advance(400);
      w.gmail.visit(to);
      w.sched.advance(20_000);
      expect([did(w), w.gmail.address], to).toEqual(['', to]);
      w.gmail.visit('inbox');
      w.sched.drain();
      expect([did(w), inbox(w), w.core.failures()], to).toEqual(['archive 10', of(mails, 'News'), []]);
    }
  });

  it("someone types in Gmail's search box: no search of ours writes over it", () => {
    const mails = scattered(6);
    const w = start(mails);
    const from = w.calls.length;
    w.gmail.search.input.focus();
    w.gmail.search.input.value = 'abc';
    w.core.clear({ type: 'archive' });
    w.sched.advance(300);
    expect([w.gmail.search.input.value, w.gmail.address.startsWith('search')]).toEqual(['abc', false]);
    w.sched.advance(100);
    expect(asked(w, from).startsWith('[10] ')).toBe(true);
  });

  it('nothing of it is seen: our list stands in front all the time, and Gmail is told of as nowhere else', () => {
    const mails = scattered();
    const w = start(mails);
    w.core.clear({ type: 'archive' });
    const at = w.sched.now;
    while (w.core.commands.open().length && w.sched.now - at < 20_000) {
      w.sched.advance(10);
      if (!w.engine.atHome() || w.engine.showing() !== null) throw new Error(`seen after ${w.sched.now - at}ms`);
    }
    expect(w.said.filter((ev) => ['opened', 'entered', 'left'].includes(ev.type))).toEqual([]);
  });
});

describe('the split layout is turned on or off while Gmail is on its way to that list', () => {
  // (Gmail builds the list of the inbox anew, and shows that meanwhile.)
  it.each([false, true].flatMap((split) => [0, 300, 600, 1000].map((ms) => ({ split, ms }))))('z of a bundle brings all of it back: %o', ({ split, ms }) => {
    const mails = scattered(6);
    const w = start(mails, {}, { split });
    w.core.clear({ type: 'archive' });
    told(w);
    w.sched.advance(9000);
    w.core.undo();
    w.sched.advance(ms);
    expect(w.gmail.address).toMatch(/^search/);
    w.gmail.turnSplit();
    expect(told(w)).toBeLessThan(12_000);
    atRest(w, mails, true);
  });
});
