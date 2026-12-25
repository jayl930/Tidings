/**
 * What may follow what while Gmail is behind our list (away.ts), on the page
 * made for tests: an email that is asked for while Gmail is out for a change
 * or a look by a conversation's id, and one the user goes to in Gmail's own
 * way. First the engine alone, at every single ms, then with the core in it
 * and our screen in front.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_GROUPING } from '../core/bundles';
import type { PortEvent } from '../core/port';
import { byId, INBOX, type Op, type ThreadId } from '../core/types';
import { NO_QUIRKS, type Quirks } from '../fakepage/page';
import { TestPage } from '../fakepage/testPage';
import { rng, Sched } from '../sim/sched';
import { mail } from '../sim/world';
import { COME_MS, GmailPort } from './gmailPort';
import { longId } from './token';

const t = (n: number): ThreadId => 'thread-f:' + n;
const num = (id: ThreadId | null): string => (id ?? 'none').replace(/^\D+/, '') || 'none';
const outOf = (n: number): string => 'all/' + longId(t(n));
const inInbox = (n: number): string => 'inbox/' + longId(t(n));
const SEEDS = Array.from({ length: 12 }, (_, i) => i + 1);
const LABEL: Op = { type: 'label', label: 'A', on: true };
const BACK: Op = { type: 'inbox', from: 'archive' };
/** Three of the inbox, and two that were archived. (A label is on Gmail's menu when some mail has it.) */
const MAILS = [mail(t(7)), mail(t(6), ['A']), mail(t(5)), mail(t(2), ['B'], { inbox: false }), mail(t(1), [], { inbox: false })];

/** What the engine says of what is with Gmail, and of the email that is up. (What it reads of its lists is no matter here.) */
function short(ev: PortEvent): string | null {
  if (ev.type === 'rows') return ev.asked && ev.list !== INBOX ? `answer of ${ev.rows.map((r) => num(r.id)).join(' ') || 'nothing'}` : null;
  if (ev.type === 'opened') return `${ev.asked ? 'answer ' : ''}opened ${num(ev.id)}`;
  if (ev.type === 'entered' || ev.type === 'peeked') return `${ev.type} ${num(ev.id)}`;
  if (ev.type === 'told' || ev.type === 'refused' || ev.type === 'silent') return `${ev.type} ${ev.cmd}`;
  if (ev.type === 'acked') return `acked ${ev.cmd}${ev.undo ? ' with Undo' : ''}`;
  return ev.type === 'left' ? 'left' : null;
}

function scene(seed = 1, quirks: Partial<Quirks> = {}) {
  const sched = new Sched();
  const gmail = new TestPage(sched, rng(seed), { ...NO_QUIRKS, bySelf: 0, ...quirks }, DEFAULT_GROUPING);
  for (const f of MAILS) {
    gmail.box.set(f.id, f);
    gmail.order.push(f.id);
  }
  const said: string[] = [];
  /** What is asked for next, in the very moment in which something is said, as the runner does it. */
  let then: [what: string, fn: () => void] | null = null;
  let stamp = 0;
  const engine = new GmailPort(
    gmail.env,
    (ev) => {
      const what = short(ev);
      if (what) said.push(what);
      const due = then;
      if (!due || due[0] !== what) return;
      then = null;
      due[1]();
    },
    () => ++stamp,
  );
  gmail.start();
  engine.start();
  engine.read(INBOX, ++stamp);
  sched.drain();
  said.length = 0;
  /** Every address Gmail was at since this was last asked, and every email the user had in front of them. */
  let [been, seen] = [[gmail.address], [] as string[]];
  const look = (): void => {
    if (been.at(-1) !== gmail.address) been.push(gmail.address);
    const up = engine.showing();
    const is = up === null ? (engine.atHome() ? 'our list' : "Gmail's own") : num(up);
    if (seen.at(-1) !== is) seen.push(is);
  };
  sched.onMoment = look;
  const s = {
    sched,
    gmail,
    engine,
    /** What was said since this was last asked. */
    more: () => said.splice(0),
    been: () => been.splice(0, been.length, gmail.address),
    seen: () => seen.splice(0),
    act(cmd: number, op: Op, n: number): void {
      gmail.cmd = cmd;
      engine.act(cmd, op, [t(n)], 60 + cmd);
    },
    look: (n: number) => engine.read(byId([t(n)]), 50),
    open(n: number): void {
      gmail.wanted = t(n);
      engine.open(t(n));
    },
    /** `fn` runs the moment `what` is said. */
    on: (what: string, fn: () => void) => void (then = [what, fn]),
    /** Time passes until `is` holds. How long that took. */
    until(is: () => boolean, limit = 60_000): number {
      const from = sched.now;
      while (!is()) {
        if (sched.now - from > limit) throw new Error(`it never came to that: ${said.join(', ')}`);
        sched.advance(1);
      }
      return sched.now - from;
    },
    hears: (what: string) => s.until(() => said.includes(what)),
    steps: () => gmail.history.map((h, i) => (i === gmail.step ? '>' : '') + h.hash + (h.ours ? '*' : '')),
    end(): void {
      engine.stop();
      gmail.dispose();
    },
  };
  return s;
}
type Scene = ReturnType<typeof scene>;

afterEach(() => new Promise<void>((done) => setTimeout(done, 0)));

describe("the user goes to an email by one of Gmail's own ways", () => {
  it('in the moment something is to be looked at, changed or brought back by its id: it stays on show, and that waits', () => {
    const asks: [answer: string, ask: (s: Scene) => void][] = [
      ['answer of nothing', (s) => s.look(2)],
      ['refused 1', (s) => s.act(1, LABEL, 2)],
      ['refused 1', (s) => s.act(1, BACK, 2)],
    ];
    for (const [answer, ask] of asks) {
      for (const seed of SEEDS) {
        const s = scene(seed);
        s.gmail.visit(inInbox(5));
        s.sched.advance(10);
        ask(s);
        expect(s.hears(answer), `${answer}, seed ${seed}`).toBeLessThan(2000);
        s.sched.advance(10_000);
        expect([s.more(), s.been(), s.seen()], `${answer}, seed ${seed}`).toEqual([['entered 5', answer], ['inbox', inInbox(5)], ['our list', '5']]);
        s.end();
      }
    }
  });

  it('and the one that was up is still on its way out: a look waits for the one that is coming', () => {
    const go = (quirks: Partial<Quirks> = {}): Scene => {
      const s = scene(1);
      s.open(7);
      s.hears('answer opened 7');
      s.sched.advance(4000);
      s.gmail.visit('inbox');
      s.sched.advance(20);
      Object.assign(s.gmail.quirks, quirks);
      s.gmail.visit(inInbox(5));
      s.sched.advance(1);
      s.more();
      s.been();
      s.look(2);
      return s;
    };
    const s = go();
    s.hears('answer of nothing');
    s.sched.advance(5000);
    expect([s.more(), s.been()]).toEqual([['entered 5', 'answer of nothing'], [inInbox(5)]]);
    s.end();
    // It never comes, and nobody is reading the one that is still there: Gmail goes to its list for the look.
    const n = go({ refused: 1 });
    n.sched.advance(COME_MS - 100);
    expect(n.been()).toEqual([inInbox(5)]);
    n.gmail.quirks.refused = 0;
    n.hears('answer of 2');
    n.sched.drain();
    expect([n.been(), n.gmail.onShow]).toEqual([[inInbox(5), 'inbox', outOf(2), 'inbox'], 'home']);
    n.end();
  });
});
