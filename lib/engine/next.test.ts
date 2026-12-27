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
import { byId, HOME, INBOX, type Op, type ThreadId } from '../core/types';
import { readersButton } from '../fakepage/hands';
import { NO_QUIRKS, type Quirks } from '../fakepage/page';
import { TestPage } from '../fakepage/testPage';
import { pageStarted, type PageWorld } from '../fakepage/world';
import { rng, Sched } from '../sim/sched';
import { mail } from '../sim/world';
import { ANSWER_MS } from './away';
import { STAGE } from './column';
import { mainView } from './dom';
import { COME_MS, GmailPort, HEARD_MS, OPEN_MS } from './gmailPort';
import { UNKNOWN_MS } from './strays';
import { longId } from './token';

const t = (n: number): ThreadId => 'thread-f:' + n;
const num = (id: ThreadId | null): string => (id ?? 'none').replace(/^\D+/, '') || 'none';
const outOf = (n: number): string => 'all/' + longId(t(n));
const inInbox = (n: number): string => 'inbox/' + longId(t(n));
const SEEDS = Array.from({ length: 12 }, (_, i) => i + 1);
const LABEL: Op = { type: 'label', label: 'A', on: true };
const STAR: Op = { type: 'star', on: true };
const UNREAD: Op = { type: 'read', on: false };
const BACK: Op = { type: 'inbox', from: 'archive' };
const TRASH: Op = { type: 'trash' };
/** So long real Gmail takes for an email it has yet to load, ms (live round 24, F1 and F2). One that takes longer than AGAIN_MS is asked for once more: saidAgain.ts, and its scenes. */
const LOADS: [number, number] = [471, 1047];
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

describe('the email Gmail has up behind our list is asked for', () => {
  it('right after it was labelled there: it is on show in the moment Gmail was told, and stays, and Gmail answers the change with its Undo', () => {
    for (const seed of SEEDS) {
      const s = scene(seed);
      let at = 0;
      s.on('told 1', () => {
        at = s.sched.now;
        s.open(2);
      });
      s.act(1, LABEL, 2);
      s.hears('answer opened 2');
      expect(s.sched.now - at, `seed ${seed}`).toBe(0);
      s.sched.advance(HEARD_MS + 5000);
      expect(s.more(), `seed ${seed}`).toEqual(['peeked 2', 'told 1', 'answer opened 2', 'acked 1 with Undo']);
      // Gmail went there once, and nowhere else, and our list was in front of it until then.
      expect([s.been(), s.seen()], `seed ${seed}`).toEqual([['inbox', outOf(2)], ['our list', '2']]);
      // It is an email like any other from here on: changed where it is, and closed.
      s.act(2, STAR, 2);
      s.hears('acked 2');
      s.engine.close();
      s.hears('answer opened none');
      s.sched.advance(5000);
      expect([s.been(), s.seen(), s.steps()], `seed ${seed}`).toEqual([[outOf(2), 'inbox'], ['2', 'our list'], ['inbox', '>inbox*']]);
      expect(s.gmail.did.map((d) => [d.cmd, d.op])).toEqual([[1, LABEL], [2, STAR]]);
      s.end();
    }
  });

  it('a moment later, while Gmail has yet to answer: it is there at once all the same', () => {
    for (const seed of SEEDS) {
      const s = scene(seed, { noNotice: 1 });
      s.act(1, LABEL, 2);
      s.hears('told 1');
      s.sched.advance(300);
      s.open(2);
      expect(s.hears('answer opened 2'), `seed ${seed}`).toBeLessThanOrEqual(1);
      s.sched.advance(20_000);
      expect([s.engine.showing(), s.been()], `seed ${seed}`).toEqual([t(2), ['inbox', outOf(2)]]);
      s.end();
    }
  });

  it('it got its star there, which has no answer to wait for', () => {
    const s = scene();
    s.on('told 1', () => s.open(2));
    s.act(1, STAR, 2);
    s.hears('answer opened 2');
    s.sched.advance(5000);
    expect([s.engine.showing(), s.been(), s.gmail.box.get(t(2))!.starred]).toEqual([t(2), ['inbox', outOf(2)], true]);
    s.end();
  });

  it("Gmail's labels are to be read just then: the email is told before that, in the look in which it comes on show", () => {
    for (const seed of SEEDS) {
      const s = scene(seed);
      let at = 0;
      s.on('told 1', () => {
        at = s.sched.now;
        s.open(2);
      });
      s.act(1, LABEL, 2);
      // (They wait for the change to be over.)
      s.engine.labels.readLabels();
      s.hears('answer opened 2');
      expect(s.sched.now - at, `seed ${seed}`).toBe(0);
      s.sched.advance(5000);
      expect([s.engine.labels.labels()?.some((l) => l.label === 'A'), s.engine.showing()], `seed ${seed}`).toEqual([true, t(2)]);
      s.end();
    }
  });

  it('Gmail goes on from there by itself after the change: the email is not taken over from there, but opened anew once Gmail is back', () => {
    for (const op of [UNREAD, BACK, TRASH]) {
      for (const seed of SEEDS) {
        const at = `${JSON.stringify(op)}, seed ${seed}`;
        const s = scene(seed);
        s.on('told 1', () => s.open(2));
        s.act(1, op, 2);
        s.hears('answer opened 2');
        s.sched.advance(HEARD_MS + 5000);
        const said = s.more();
        // (The page made for tests can be as late with that step of Gmail's own as 1.8s. It leaves the email then, and says so.)
        const late = op !== UNREAD && said.at(-1) === 'left';
        expect(said, at).toEqual(['peeked 2', 'told 1', 'acked 1 with Undo', 'answer opened 2', ...(late ? ['left'] : [])]);
        // (Nothing of what Gmail did in between was in front of the user.)
        expect([s.seen(), s.engine.showing()], at).toEqual(late ? [['our list', '2', 'our list'], null] : [['our list', '2'], t(2)]);
        s.end();
      }
    }
  });

  it('for a look at it: the look is over, and Gmail stays, or goes on to it where it is still on its way', () => {
    for (const seed of SEEDS) {
      const s = scene(seed);
      s.on('answer of 2', () => s.open(2));
      s.look(2);
      s.hears('answer opened 2');
      s.sched.advance(5000);
      expect([s.more(), s.been(), s.seen()], `seed ${seed}`).toEqual([['peeked 2', 'answer of 2', 'answer opened 2'], ['inbox', outOf(2)], ['our list', '2']]);
      s.end();
      // The runner has the look hurried for the email: it ends with nothing.
      const h = scene(seed);
      h.look(2);
      h.sched.advance(50);
      h.on('answer of nothing', () => h.open(2));
      h.engine.hurry();
      h.hears('answer opened 2');
      h.sched.advance(5000);
      expect([h.more(), h.been(), h.seen()], `seed ${seed}, hurried`).toEqual([['answer of nothing', 'answer opened 2'], ['inbox', outOf(2)], ['our list', '2']]);
      h.end();
      // Hurried for another one: Gmail goes to that one, for its list is still on show.
      const o = scene(seed);
      o.gmail.newAfter = LOADS;
      o.look(2);
      o.sched.advance(50);
      o.on('answer of nothing', () => o.open(7));
      o.engine.hurry();
      o.hears('answer opened 7');
      o.sched.advance(5000);
      expect([o.more(), o.been(), o.seen()], `seed ${seed}, hurried for another`).toEqual([['answer of nothing', 'answer opened 7'], ['inbox', outOf(2), inInbox(7)], ['our list', '7']]);
      o.end();
    }
  });

  it('as a look at it is answered: it is on show in that very moment, and Gmail is not sent back to its list first', () => {
    for (const seed of SEEDS) {
      const s = scene(seed);
      const { env } = s.gmail;
      const go = env.go.bind(env);
      const sent: string[] = [];
      env.go = (to, ...how) => (sent.push(to), go(to, ...how));
      let at = -1;
      s.on('answer of 2', () => {
        at = s.sched.now;
        s.open(2);
      });
      s.look(2);
      s.hears('answer opened 2');
      expect([s.sched.now - at, sent], `seed ${seed}`).toEqual([0, [outOf(2)]]);
      s.sched.advance(5000);
      expect([sent, s.engine.showing()], `seed ${seed}`).toEqual([[outOf(2)], t(2)]);
      s.end();
    }
  });

  it('and does not come up after all, or Gmail does not know it: it is answered with none, and Gmail is on its inbox', () => {
    const wait = (s: Scene): number => {
      s.look(2);
      s.sched.advance(10);
      s.on('answer of nothing', () => s.open(2));
      s.engine.hurry();
      return s.hears('answer opened none');
    };
    const slow = scene(1, { refused: 1 });
    expect(wait(slow)).toBeGreaterThan(OPEN_MS - 100);
    slow.sched.advance(1000);
    expect([slow.gmail.onShow, slow.gmail.address, slow.seen()]).toEqual(['home', 'inbox', ['our list']]);
    slow.end();
    for (const seed of SEEDS) {
      const s = scene(seed);
      s.gmail.vanish(t(2));
      expect(wait(s), `seed ${seed}`).toBeLessThan(800);
      s.sched.advance(1000);
      // (That is nobody's leaving.)
      expect([s.more(), s.gmail.onShow, s.gmail.address, s.seen()], `seed ${seed}`).toEqual([['answer of nothing', 'answer opened none'], 'home', 'inbox', ['our list']]);
      s.end();
    }
  });

  it('it has the focus Gmail gave it, also where that was kept in a box someone typed in', () => {
    const s = scene();
    const box = s.gmail.doc.createElement('input');
    s.gmail.doc.body.append(box);
    box.focus();
    s.act(1, LABEL, 2);
    s.hears('told 1');
    expect(s.gmail.doc.activeElement === box).toBe(true);
    box.blur();
    s.open(2);
    s.sched.advance(1);
    expect(s.gmail.doc.activeElement?.getAttribute('role')).toBe('main');
    s.end();
  });
});

describe('another email is asked for while Gmail has one up behind our list', () => {
  it('Gmail answers the change first, and goes straight to that one: our list stands until it is up', () => {
    for (const next of [7, 1]) {
      for (const seed of SEEDS) {
        const at = `to ${next}, seed ${seed}`;
        const s = scene(seed);
        // (As fast as Gmail was seen to be.)
        s.gmail.noticeMs = [130, 400];
        s.gmail.newAfter = LOADS;
        s.on('told 1', () => s.open(next));
        s.act(1, LABEL, 2);
        s.until(() => s.gmail.address !== 'inbox' && s.gmail.address !== outOf(2));
        expect(s.more(), at).toEqual(['peeked 2', 'told 1', 'acked 1 with Undo']);
        s.hears(`answer opened ${next}`);
        s.sched.advance(5000);
        const to = next === 7 ? inInbox(7) : outOf(1);
        expect([s.more(), s.been(), s.seen()], at).toEqual([[`answer opened ${next}`], ['inbox', outOf(2), to], ['our list', String(next)]]);
        // One step of the tab's history for all of it.
        expect(s.steps(), at).toEqual(['inbox', `>${to}*`]);
        s.end();
      }
    }
  });

  it('it gives no answer: that is waited for half a second, no longer', () => {
    const s = scene(1, { noNotice: 1 });
    s.on('told 1', () => s.open(7));
    s.act(1, LABEL, 2);
    s.hears('told 1');
    const ms = s.until(() => s.gmail.address === inInbox(7));
    expect(ms).toBeGreaterThan(ANSWER_MS - 50);
    expect(ms).toBeLessThan(ANSWER_MS + 50);
    s.hears('answer opened 7');
    expect(s.been()).toEqual(['inbox', outOf(2), inInbox(7)]);
    s.end();
  });

  it('Gmail goes on from there by itself after the change, or is on its way back already: the email comes up from the list', () => {
    for (const seed of SEEDS) {
      const s = scene(seed);
      s.gmail.newAfter = LOADS;
      s.on('told 1', () => s.open(7));
      s.act(1, UNREAD, 2);
      s.hears('answer opened 7');
      s.sched.advance(5000);
      expect([s.engine.showing(), s.gmail.address, s.seen()], `seed ${seed}`).toEqual([t(7), inInbox(7), ['our list', '7']]);
      // (Past its list, which is not waited for: its address is the inbox's for a moment, or not even that.)
      expect(s.been().filter((a) => a !== 'inbox'), `seed ${seed}`).toEqual([outOf(2), inInbox(7)]);
      s.end();
      for (const next of [2, 7]) {
        const b = scene(seed);
        b.act(1, LABEL, 2);
        b.hears('acked 1 with Undo');
        expect(b.gmail.address).toBe('inbox');
        b.open(next);
        b.hears(`answer opened ${next}`);
        b.sched.advance(5000);
        expect([[...new Set(b.been())], b.seen()], `${next}, seed ${seed}`).toEqual([['inbox', outOf(2), ...(next === 7 ? [inInbox(7)] : [])], ['our list', String(next)]]);
        b.end();
      }
    }
  });
});

describe("the user goes to an email by one of Gmail's own ways", () => {
  it('while the one that was asked for waits for Gmail to be back from behind our list: theirs is the later word', () => {
    for (const seed of SEEDS) {
      const s = scene(seed, { noNotice: 1 });
      s.on('told 1', () => s.open(7));
      s.act(1, LABEL, 2);
      s.hears('told 1');
      s.sched.advance(100);
      s.gmail.visit(inInbox(5));
      s.hears('answer opened 5');
      s.sched.advance(HEARD_MS + 5000);
      expect(s.more(), `seed ${seed}`).toEqual(['peeked 2', 'told 1', 'entered 5', 'answer opened 5', 'silent 1']);
      expect([s.gmail.address, s.seen()], `seed ${seed}`).toEqual([inInbox(5), ['our list', '5']]);
      s.end();
    }
  });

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

  it("while a change waits for Gmail's word on the one before: it stays on show, and the change waits, or is made there", () => {
    for (const seed of SEEDS) {
      for (const [n, answer] of [[2, 'refused 2'], [5, 'told 2']] as const) {
        const s = scene(seed, { noNotice: 1 });
        s.act(1, LABEL, 7);
        s.hears('told 1');
        s.act(2, LABEL, n);
        s.sched.advance(100);
        s.gmail.visit(inInbox(5));
        s.hears(answer);
        s.sched.advance(HEARD_MS + 5000);
        expect(s.more().filter((x) => !/^(acked|silent)/.test(x)), `${n}, seed ${seed}`).toEqual(['told 1', 'entered 5', answer]);
        expect([s.been(), s.seen()], `${n}, seed ${seed}`).toEqual([['inbox', inInbox(5)], ['our list', '5']]);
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

  it("the browser's Back, with the next email on its way after one Gmail left for all mail by itself: the reading is over", () => {
    const s = scene();
    s.open(2);
    s.hears('answer opened 2');
    s.sched.advance(4000);
    s.on('told 1', () => s.open(1));
    s.act(1, TRASH, 2);
    s.until(() => s.gmail.address === outOf(1));
    s.more();
    s.gmail.browserBack();
    s.hears('answer opened none');
    expect(s.more()).toEqual(['left', 'answer opened none']);
    s.end();
  });

  it("Gmail's Back button over an email from all mail that is up still, with one of the inbox on its way that is slow to come: the reading is over at once, and our list stands", () => {
    // Before Gmail has it, and after it had all its time and did not show it.
    for (const ms of [300, OPEN_MS + 2000]) {
      for (const seed of SEEDS) {
        const s = scene(seed);
        s.open(2);
        s.hears('answer opened 2');
        s.sched.advance(4000);
        s.gmail.quirks.refused = 1;
        s.open(5);
        s.sched.advance(ms);
        expect([s.gmail.address, s.gmail.opened], `seed ${seed}`).toEqual([inInbox(5), t(2)]);
        s.more();
        s.seen();
        const back = readersButton(s.gmail, '19')!;
        const { MouseEvent } = s.gmail.doc.defaultView as unknown as { MouseEvent: typeof globalThis.MouseEvent };
        s.gmail.byUser(() => ['mousedown', 'mouseup'].forEach((type) => back.dispatchEvent(new MouseEvent(type, { bubbles: true }))));
        s.sched.advance(1);
        expect(s.more(), `seed ${seed}`).toEqual(['left']);
        s.sched.advance(6000);
        expect(s.more(), `seed ${seed}`).toEqual(ms < OPEN_MS ? ['answer opened none'] : []);
        // (Gmail's list of all mail was never in front of the user, who had not asked for it.)
        expect([s.gmail.onShow, s.gmail.address, s.engine.atHome(), s.seen()], `seed ${seed}`).toEqual(['home', 'inbox', true, ['our list']]);
        s.end();
      }
    }
  });

  it('a button pressed over an email of the inbox, with one from all mail on its way, and Gmail off to its list of all mail by itself: it is sent back there', () => {
    for (const seed of SEEDS) {
      const s = scene(seed);
      s.open(5);
      s.hears('answer opened 5');
      s.sched.advance(4000);
      s.gmail.quirks.refused = 1;
      s.open(2);
      s.sched.advance(UNKNOWN_MS + 100);
      expect([s.gmail.address, s.gmail.opened], `seed ${seed}`).toEqual([outOf(2), t(5)]);
      s.more();
      // (It leads nowhere, as Reply does.)
      const { MouseEvent } = s.gmail.doc.defaultView as unknown as { MouseEvent: typeof globalThis.MouseEvent };
      const reply = s.gmail.doc.createElement('button');
      mainView(s.gmail.doc)!.append(reply);
      reply.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      s.sched.advance(100);
      s.gmail.quirks.refused = 0;
      s.gmail.tab.go('all', true, false);
      s.sched.advance(1);
      expect([s.more(), s.gmail.address], `seed ${seed}`).toEqual([[], outOf(2)]);
      s.hears('answer opened 2');
      s.end();
    }
  });
});

describe('with the core in it, and our screen in front', () => {
  /** Two of the inbox, and two on Home that are archived and starred. The rows of Home are on screen, the cursor on the first. */
  function home(o: { seed?: number; split?: boolean; quirks?: Partial<Quirks> } = {}): { w: PageWorld; stages: string[]; since(): string[] } {
    const mails = [mail(t(7), ['A']), mail(t(6)), mail(t(2), [], { inbox: false, starred: true }), mail(t(1), [], { inbox: false, starred: true })];
    const w = pageStarted(mails, { seed: o.seed ?? 1, split: o.split, screen: true, quirks: { bySelf: 0, ...o.quirks } });
    w.core.show(HOME, 'list');
    w.runner.search();
    w.sched.drain();
    const stages: string[] = [];
    w.sched.onMoment = () => {
      const stage = w.gmail.doc.documentElement.getAttribute(STAGE);
      const is = stage === 'read' || stage === 'read-split' ? `${stage} ${num(w.gmail.opened)}` : `${stage}`;
      if (stages.at(-1) !== is) stages.push(is);
    };
    return { w, stages, since: () => stages.splice(0) };
  }

  it('an email that is not in the inbox is labelled and opened right after: it is there as soon as Gmail was told, and the label is on it', () => {
    for (const split of [false, true]) {
      for (const seed of SEEDS.slice(0, 6)) {
        const { w, since } = home({ seed, split });
                w.core.actOn([t(2)], LABEL);
        w.sched.advance(20);
        w.core.open(t(2));
        const from = w.sched.now;
        while (w.runner.showing() !== t(2)) w.sched.advance(1);
        // (0.1-1.1s for Gmail to have it up. It was to come up a second time after that.)
        expect(w.sched.now - from, `seed ${seed}`).toBeLessThan(1200);
        w.sched.advance(8000);
        expect(since(), `seed ${seed}`).toEqual(['list', split ? 'read-split 2' : 'read 2']);
        expect([w.gmail.box.get(t(2))!.labels, w.core.facts(t(2))!.labels, w.core.commands.open()], `seed ${seed}`).toEqual([['A'], ['A'], []]);
        expect(w.calls.filter((c) => c.type === 'open')).toHaveLength(1);
        w.core.close();
        w.sched.drain();
        expect([w.core.failures(), w.gmail.address, w.engine.showing()]).toEqual([[], 'inbox', null]);
        w.dispose();
      }
    }
  });

  it('opened and closed again before Gmail was told: it is not on show for longer than a moment, and the list is back', () => {
    for (const seed of SEEDS.slice(0, 6)) {
      const { w } = home({ seed });
      w.core.actOn([t(2)], LABEL);
      w.sched.advance(20);
      w.core.open(t(2));
      w.sched.advance(30);
      w.core.close();
      w.sched.drain();
      expect([w.core.view.open, w.engine.showing(), w.gmail.address, w.gmail.onShow], `seed ${seed}`).toEqual([null, null, 'inbox', 'home']);
      expect([w.gmail.box.get(t(2))!.labels, w.core.failures()]).toEqual([['A'], []]);
      w.dispose();
    }
  });
});
