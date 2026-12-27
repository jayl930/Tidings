/**
 * Mail that was unread is brought back and made unread again in one step, with
 * Gmail sent out to it once (act/pair.ts): the engine alone first, then with
 * the core.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GROUPING } from '../core/bundles';
import type { PortEvent } from '../core/port';
import { INBOX, type Facts, type Op, type ThreadId } from '../core/types';
import { NO_QUIRKS, type Quirks } from '../fakepage/page';
import { TestPage } from '../fakepage/testPage';
import { pageStarted } from '../fakepage/world';
import { rng, Sched } from '../sim/sched';
import { mail } from '../sim/world';
import { FRESH_MS } from './act/reader';
import { HEARD_MS } from './answers';
import { GmailPort } from './gmailPort';
import { longId } from './token';

const t = (n: number): ThreadId => 'thread-f:' + n;
const BACK: Op = { type: 'inbox', from: 'archive' };
const UNREAD: Op = { type: 'read', on: false };
const SEEDS = Array.from({ length: 12 }, (_, i) => i + 1);
/** Three to a page: 2 comes back to the second one, where no row of it is on show. */
const MAILS: Facts[] = [mail(t(7)), mail(t(6)), mail(t(5)), mail(t(4)), mail(t(3)), mail(t(2), [], { inbox: false, unread: true })];

/** `asks`: what the core asks for as it hears that 2 is up. */
function scene(o: { seed?: number; quirks?: Partial<Quirks>; asks?: (engine: GmailPort) => void } = {}) {
  const sched = new Sched();
  const gmail = new TestPage(sched, rng(o.seed ?? 1), { ...NO_QUIRKS, bySelf: 0, ...o.quirks }, DEFAULT_GROUPING, 3);
  for (const f of MAILS) (gmail.box.set(f.id, f), gmail.order.push(f.id));
  const said: { at: number; ev: PortEvent }[] = [];
  let stamp = 0;
  const engine = new GmailPort(
    gmail.env,
    (ev) => {
      said.push({ at: sched.now, ev });
      if (ev.type === 'peeked') o.asks?.(engine);
    },
    () => ++stamp,
  );
  gmail.start();
  engine.start();
  engine.read(INBOX, ++stamp);
  sched.drain();
  said.length = 0;
  const been: string[] = [];
  return {
    sched,
    gmail,
    engine,
    /** 2 is brought back, and that much time goes by. */
    back(ms: number): void {
      gmail.cmd = 1;
      engine.act(1, BACK, [t(2)], 60);
      for (let i = 0; i < ms; i++) {
        sched.advance(1);
        if (been.at(-1) !== gmail.address) been.push(gmail.address);
      }
    },
    /** How often Gmail was sent to it. */
    visits: () => been.filter((a) => a === 'all/' + longId(t(2))).length,
    /** What was said of the two, and when. */
    of: (cmd: number) => said.flatMap(({ at, ev }) => ('cmd' in ev && ev.cmd === cmd && ev.type !== 'slow' ? [{ at, is: ev.type }] : [])),
    up: () => said.find(({ ev }) => ev.type === 'peeked')!.at,
    said,
  };
}
/** The other change is asked for as soon as it can be. */
const joins = (engine: GmailPort): void => void expect(engine.also(2, UNREAD, t(2))).toBe(true);
const both = { asks: (engine: GmailPort): void => joins(engine) };

describe('mail brought back and made unread again', () => {
  it('in one step, with Gmail sent out once: not before Gmail takes the second', () => {
    for (const seed of SEEDS) {
      const s = scene({
        seed,
        asks: (engine) => {
          s.gmail.also = 2;
          joins(engine);
        },
      });
      s.back(3000);
      expect([s.gmail.box.get(t(2))!.inbox, s.gmail.box.get(t(2))!.unread, s.visits()], `seed ${seed}`).toEqual([true, true, 1]);
      expect(s.gmail.did.map((d) => [d.cmd, d.op.type]), `seed ${seed}`).toEqual([[1, 'inbox'], [2, 'read']]);
      const [one, other] = [s.of(1)[0]!, s.of(2)[0]!];
      expect([one.is, other.is, other.at], `seed ${seed}`).toEqual(['told', 'told', one.at]);
      expect(one.at - s.up(), `seed ${seed}`).toBeGreaterThanOrEqual(FRESH_MS);
      expect(s.gmail.address).toBe('inbox');
    }
  });

  it('alone it is brought back in the moment it is up', () => {
    const s = scene();
    s.back(3000);
    expect(s.of(1)[0]).toEqual({ at: s.up(), is: 'told' });
  });

  it('each is said to be made only where Gmail made it, and by one notice neither is: that may be for either', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 60; seed++) {
      const s = scene({ seed, quirks: { dropped: 0.3 }, ...both });
      s.gmail.also = 2;
      s.back(HEARD_MS + 1500);
      const made = [1, 2].map((cmd) => s.of(cmd).some((x) => x.is === 'acked'));
      const did = [1, 2].map((cmd) => s.gmail.did.some((d) => d.cmd === cmd && d.ids.length > 0));
      for (const i of [0, 1]) expect(!made[i] || did[i], `seed ${seed}, ${i + 1}: said ${made[i]}, did ${did[i]}`).toBe(true);
      // Whatever is not known is said, so that it is looked up.
      for (const cmd of [1, 2]) expect(s.of(cmd).map((x) => x.is).filter((x) => x !== 'told'), `seed ${seed}`).toHaveLength(1);
      seen.add(`${did} ${made}`);
    }
    expect(seen).toContain('true,true true,true');
    expect(seen).toContain('true,true false,false');
    expect(seen).toContain('true,false false,false');
  });

  it('a notice that comes later than it is waited for is still for one of them, and not for something the user did; the next one is', () => {
    const s = scene({ quirks: { noNotice: 1 }, ...both });
    const page = s.gmail as unknown as { note(words: string, undo: object): void };
    const theirs = (): number => s.said.filter(({ ev }) => ev.type === 'theirs').length;
    s.back(2000);
    page.note('Conversation moved to Inbox.', { op: BACK, ids: [t(2)], ticked: false });
    s.sched.advance(500);
    expect(theirs()).toBe(0);
    page.note('Conversation archived.', { op: { type: 'archive' }, ids: [t(9)], ticked: false });
    s.sched.advance(500);
    expect(theirs()).toBe(1);
  });

  it("an Undo of Gmail's that may be for either is not pressed for one of them", () => {
    let single = 0;
    for (const seed of SEEDS) {
      const s = scene({ seed, ...both });
      s.back(1500);
      if (s.of(1).some((x) => x.is === 'acked')) continue;
      single++;
      s.gmail.cmd = 3;
      s.engine.undo(3, 2);
      s.sched.advance(1000);
      expect(s.of(3).map((x) => x.is), `seed ${seed}`).toEqual(['refused']);
      expect(s.gmail.box.get(t(2)), `seed ${seed}`).toMatchObject({ inbox: true, unread: true });
    }
    expect(single).toBeGreaterThan(0);
  });

  it('nothing else goes along: not another mail, nor another change, nor before it is up, nor after Gmail was told', () => {
    const asked: boolean[] = [];
    const s = scene({ asks: (engine) => asked.push(engine.also(2, UNREAD, t(3)), engine.also(2, { type: 'read', on: true }, t(2)), engine.also(2, { type: 'archive' }, t(2)), engine.also(2, UNREAD, t(2)), engine.also(3, UNREAD, t(2))) });
    expect(s.engine.also(2, UNREAD, t(2))).toBe(false);
    s.engine.act(1, BACK, [t(2)], 60);
    s.sched.advance(1);
    expect(s.engine.also(2, UNREAD, t(2))).toBe(false);
    while (!s.of(1).length) s.sched.advance(1);
    expect(asked).toEqual([false, false, false, true, false]);
    expect(s.engine.also(4, UNREAD, t(2))).toBe(false);
  });

  it('given up for an email the user asks for, both are, and neither was tried', () => {
    const s = scene(both);
    s.engine.act(1, BACK, [t(2)], 60);
    while (!s.said.some(({ ev }) => ev.type === 'peeked')) s.sched.advance(1);
    s.engine.hurry();
    s.sched.advance(3000);
    expect(s.said.flatMap(({ ev }) => (ev.type === 'refused' ? [[ev.cmd, ev.held]] : []))).toEqual([[1, true], [2, true]]);
    expect(s.gmail.did).toEqual([]);
  });
});

describe('with the core in it', () => {
  it('two such mails are brought back with z z, each with one way out, and whatever Gmail did not take is made after all', () => {
    let once = 0;
    for (let seed = 1; seed <= 25; seed++) {
      const lossy = seed > 12;
      const w = pageStarted(MAILS.map((f) => ({ ...f, inbox: true, unread: true })), { seed, page: 3, quirks: { bySelf: 0, dropped: lossy ? 0.25 : 0 } });
      for (const n of [3, 4]) {
        w.core.actOn([t(n)], { type: 'archive' });
        w.sched.drain();
      }
      w.sched.advance(60_000);
      if (w.gmail.box.get(t(3))!.inbox || w.gmail.box.get(t(4))!.inbox) continue;
      const [from, heard] = [w.calls.length, w.said.length];
      w.core.undo();
      w.core.undo();
      w.sched.drain();
      const visited = w.said.slice(heard).filter((ev) => ev.type === 'peeked').length;
      if (!lossy) expect([visited, w.calls.slice(from).filter((c) => c.type === 'act').length], `seed ${seed}`).toEqual([2, 4]);
      once += visited === 2 ? 1 : 0;
      // (Where Gmail drops a press twice that change is given up, and the user is told.)
      const given = new Set(w.core.failures().flatMap((f) => f.ids));
      if (!lossy) expect(given.size, `seed ${seed}`).toBe(0);
      for (const n of [3, 4]) {
        if (given.has(t(n))) {
          const { inbox, unread } = w.gmail.box.get(t(n))!;
          expect(w.core.facts(t(n)), `seed ${seed}, ${n}`).toMatchObject({ inbox, unread });
          continue;
        }
        expect(w.gmail.box.get(t(n)), `seed ${seed}, ${n}`).toMatchObject({ inbox: true, unread: true });
        expect(w.core.facts(t(n)), `seed ${seed}, ${n}`).toMatchObject({ inbox: true, unread: true });
      }
      expect(w.runner.idle(), `seed ${seed}`).toBe(true);
      w.dispose();
    }
    expect(once).toBeGreaterThan(12);
  });
});
