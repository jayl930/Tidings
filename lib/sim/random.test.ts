/**
 * Random keys against the model of Gmail. A run is a few hundred random
 * things a user does (move, tick, open, archive, label, z, switch bundle),
 * at random speed, while Gmail answers late, keeps rows, drops actions and
 * the mailbox changes from outside. After every step the rules below must
 * hold, and whenever everything comes to rest the screen must be Gmail's
 * mailbox, and Gmail's mailbox what the keys said.
 *
 * A failure prints its seed and the last steps: the same seed runs the same
 * way again. TIDINGS_SEEDS=500 npx vitest run lib/sim runs more of them,
 * TIDINGS_FROM=501 the next 500.
 */
import { describe, expect, it } from 'vitest';
import type { Grouping } from '../core/bundles';
import { applyOp, aspect, inverse, isNoop } from '../core/ops';
import { INBOX, labelView, NO_LABEL, type Command, type Facts, type Op, type ThreadId } from '../core/types';
import { ALL_HABITS, NO_HABITS, type Habits } from './fakeGmail';
import { rng } from './sched';
import { mail, world, type Call } from './world';

const SEEDS = Number(process.env.TIDINGS_SEEDS ?? 200);
/** The first seed: TIDINGS_FROM=501 TIDINGS_SEEDS=500 runs seeds 501 to 1000. */
const FROM = Number(process.env.TIDINGS_FROM ?? 1);
/** Runs are quick (a few hundredths of a second each), but there are many. */
const TIMEOUT = 60_000 + SEEDS * 400;
/** To look at one run: TIDINGS_ONE=59 (add ",paged" for an inbox of several pages and ",calm" for a Gmail without habits). */
const ONE = process.env.TIDINGS_ONE?.split(',');
/** How many of the last steps a failure prints. */
const TAIL = Number(process.env.TIDINGS_TAIL ?? 60);
const LABELS = ['A', 'B', 'C/x', 'C/y'];

type Entry =
  | { kind: 'cmd'; cmd: number }
  | { kind: 'out'; id: ThreadId; op: Op }
  | { kind: 'new'; f: Facts }
  | { kind: 'bump'; id: ThreadId }
  | { kind: 'gone'; id: ThreadId };

/** The part of a conversation a row shows, in one form. */
const face = (f: Facts) => ({ inbox: f.inbox, unread: f.unread, starred: f.starred, labels: [...f.labels].sort() });
const whole = (f: Facts) => ({ ...face(f), trash: !!f.trash });

function run(seed: number, paged: boolean, habits: Habits, steps: number): void {
  // The user's dice, apart from Gmail's.
  const dice = rng(seed * 7919 + 17);
  const int = (n: number) => Math.floor(dice() * n);
  const one = <T>(xs: readonly T[]): T => xs[int(xs.length)]!;
  // How many rows of the inbox Gmail shows at a time: a few, so that most runs have mail on several pages.
  const page = paged ? 3 + int(8) : 0;

  const grouping: Grouping = { hidden: dice() < 0.2 ? ['B'] : [], nested: dice() < 0.3 ? 'parent' : 'leaf' };
  const views = [INBOX, NO_LABEL, ...(grouping.nested === 'parent' ? ['A', 'B', 'C'] : LABELS).map(labelView)];
  let made = 0;
  const fresh = (more: Partial<Facts> = {}) =>
    mail(
      't' + ++made,
      LABELS.filter(() => dice() < 0.3),
      { unread: dice() < 0.6, starred: dice() < 0.1, ...more },
    );
  const mails = Array.from({ length: 6 + int(26) }, () => fresh({ inbox: dice() < 0.85 }));

  const trace: string[] = [];
  /** Each command as it was when its key was pressed. */
  const fixed = new Map<number, { op: Op; ids: ThreadId[] }>();
  /** Everything that happened to the mailbox, in order: the keys, and the world outside. */
  const timeline: Entry[] = [];
  /** The commands the user was told could not be done. */
  const noticed = new Set<number>();
  /** The key being pressed right now: its change, and what was under it. */
  let pressed: { op: Op; ids: ThreadId[] } | undefined;
  /** What the user last set on a conversation: the screen has to keep showing it. */
  const held = new Map<ThreadId, Map<string, { op: Op; cmd: number }>>();
  /**
   * Commands about read or unread whose email Gmail opened before they were
   * over. Opening makes the email read whatever became of the command, so
   * no look can tell any more whether Gmail did it: it is over by courtesy,
   * and only what Gmail really did counts for it.
   */
  const moot = new Set<number>();

  const w = world(mails, { seed, page, habits, grouping, before: door });
  const { core, gmail, sched, runner } = w;
  const hear = gmail.emit;
  gmail.emit = (ev) => {
    const rows = ev.type === 'rows' || ev.type === 'page' || ev.type === 'news';
    trace.push(`    < ${rows ? `${ev.type} of ${ev.list}${ev.type === 'rows' && !ev.asked ? ' (not asked)' : ''}${ev.type === 'news' || ev.complete ? '' : ', not all'}: ${ev.rows.map((r) => r.id).join(' ')}` : JSON.stringify(ev)}`);
    // Reading an email is the user's own doing: what they had set about read or unread gives way to it.
    if (ev.type === 'opened' && ev.id !== null) {
      held.get(ev.id)?.delete('read');
      for (const c of core.commands.open()) if (aspect(c.op) === 'read' && c.ids.includes(ev.id)) moot.add(c.id);
    }
    hear(ev);
  };
  const settled = (id: ThreadId) => !core.commands.open().some((c) => c.ids.includes(id));
  gmail.quiet = settled;
  gmail.self = (id, op) => {
    timeline.push({ kind: 'out', id, op });
    held.delete(id);
  };

  /**
   * Done means done: the moment a command is called done, Gmail's mailbox
   * has every one of its conversations that way. And given up means not
   * done: the notice never says "could not" about a change Gmail made, and
   * a change z dropped from the queue never reached Gmail.
   */
  const live = new Set<number>();
  core.watch(() => {
    for (const id of live) {
      const c = core.commands.get(id)!;
      if (c.state !== 'done' && c.state !== 'failed' && c.state !== 'cancelled') continue;
      live.delete(id);
      if (moot.has(id)) continue;
      if (c.state === 'done') {
        for (const t of c.ids) {
          // Mail that was deleted for good meanwhile has no way to be: nothing is left to compare.
          const f = gmail.box.get(t);
          if (f && !isNoop(c.op, f)) throw new Error(`#${id} is called done, but ${t} is not that way in Gmail`);
        }
      } else if (c.undoneBy === undefined && gmail.did.some((d) => d.cmd === id && d.ids.length)) {
        // Nothing is on its way to take it back, so it stands as Gmail did it.
        throw new Error(`#${id} is ${c.state === 'failed' ? 'given up' : 'taken back'}, but Gmail did it`);
      }
    }
  });

  /** The rules at Gmail's door: what may be asked of it, and when. */
  function door(call: Call): void {
    trace.push(`    > ${JSON.stringify(call)}`);
    // Gmail shows the email being read: nothing may load another page under it.
    const reading = core.view.open !== null && gmail.opened === core.view.open;
    if (call.type === 'act') {
      const c = core.commands.get(call.cmd);
      // Gmail can be told within the key press itself: then the command is the one that key is giving.
      const of = c?.undoes === undefined ? undefined : fixed.get(c.undoes);
      const was = fixed.get(call.cmd) ?? pressed ?? (of && { op: inverse(of.op), ids: of.ids });
      if (!c || !was) throw new Error('Gmail was told a command no key gave');
      expect(c.state).toBe('running');
      expect(call.op, 'the change is the one the key asked for').toEqual(was.op);
      expect(call.ids.length).toBeGreaterThan(0);
      expect(
        call.ids.filter((id) => !was.ids.includes(id)),
        'only the conversations under the key when it was pressed',
      ).toEqual([]);
      if (reading) expect(gmail.near(call.ids), 'no page is loaded under the open email').toBe(true);
    } else if (call.type === 'undo') {
      const c = core.commands.get(call.cmd);
      expect(c?.state).toBe('running');
      expect(c?.undoes).toBe(call.of);
    } else if (call.type === 'read') expect(reading, 'no list is loaded under the open email').toBe(false);
    else if (call.type === 'open') expect(call.id).toBe(core.view.open);
    else expect(core.view.open).toBeNull();
  }

  function given(c: Command): void {
    fixed.set(c.id, { op: c.op, ids: [...c.ids] });
    live.add(c.id);
    timeline.push({ kind: 'cmd', cmd: c.id });
    for (const id of c.ids) {
      if (!held.has(id)) held.set(id, new Map());
      held.get(id)!.set(aspect(c.op), { op: c.op, cmd: c.id });
    }
  }

  /** A key that changes mail: it acts on what is under it at this moment. */
  function act(op: Op): void {
    const rows = core.rows();
    const v = core.view;
    const ticked = rows.filter((id) => v.picked.includes(id));
    const under = ticked.length ? ticked : v.open !== null ? [v.open] : v.cursor !== null ? [v.cursor] : [];
    const expected = under.filter((id) => !isNoop(op, core.facts(id)!));
    pressed = { op, ids: expected };
    const c = core.act(op);
    pressed = undefined;
    trace.push(`${sched.now} ${JSON.stringify(op)} on ${JSON.stringify(expected)}${c ? ' = #' + c.id : ''}`);
    expect(c?.ids ?? [], 'a key acts on what is under it when it is pressed').toEqual(expected);
    if (c) given(c);
  }

  function outside(): void {
    const kind = int(10);
    if (kind < 3) {
      const f = fresh();
      gmail.arrive(f);
      timeline.push({ kind: 'new', f });
      trace.push(`${sched.now} outside: new mail ${f.id}`);
      return;
    }
    // Only mail none of our commands is busy with: what Gmail does when both change one conversation at once is its own business.
    const free = [...gmail.box.keys()].filter(settled);
    if (!free.length) return;
    const id = one(free);
    if (kind < 5) {
      gmail.bump(id);
      timeline.push({ kind: 'bump', id });
      trace.push(`${sched.now} outside: new reply in ${id}`);
    } else if (kind === 9 && dice() < 0.3) {
      gmail.vanish(id);
      timeline.push({ kind: 'gone', id });
      trace.push(`${sched.now} outside: ${id} deleted for good`);
    } else {
      const op = one<Op>([{ type: 'archive' }, { type: 'trash' }, { type: 'read', on: dice() < 0.5 }, { type: 'star', on: dice() < 0.5 }, { type: 'label', label: one(LABELS), on: dice() < 0.5 }]);
      gmail.elsewhere(id, op);
      timeline.push({ kind: 'out', id, op });
      trace.push(`${sched.now} outside: ${JSON.stringify(op)} on ${id}`);
    }
    held.delete(id);
  }

  function intent(): void {
    const rows = core.rows();
    const k = int(100);
    const say = (s: string) => trace.push(`${sched.now} ${s}`);
    if (k < 13) return act({ type: 'archive' });
    if (k < 16) return act({ type: 'trash' });
    if (k < 24) return act({ type: 'label', label: one(LABELS), on: dice() < 0.6 });
    if (k < 28) return act({ type: 'read', on: dice() < 0.5 });
    if (k < 32) return act({ type: 'star', on: dice() < 0.5 });
    if (k < 41) {
      const c = core.undo();
      say(`z${c ? ' = #' + c.id + ' ' + c.state : ''}`);
      if (c && c.undoes !== undefined && !fixed.has(c.id)) given(c);
      return;
    }
    if (k < 56) {
      const by = one([1, 1, 1, -1, -1, 2, -3, 5]);
      say(`move ${by}`);
      return core.move(by);
    }
    if (k < 64) {
      const key = one(views);
      say(`show ${key}`);
      return core.show(key);
    }
    if (k < 67) {
      // Gmail's own Back button, on whatever its reader shows: reading is over.
      const up = gmail.opened !== null;
      say(`back in Gmail${up ? '' : ' (no email is up)'}`);
      gmail.back();
      if (up) expect(core.view.open, "Gmail's Back button ends the reading").toBeNull();
      return;
    }
    if (k < 78) return say('open'), core.open();
    if (k < 82) return say('close'), core.close();
    if (k < 88 && rows.length) {
      const id = one(rows);
      say(`tick ${id}`);
      return core.pick(id);
    }
    if (k < 89) return say('untick all'), core.unpick();
    if (k < 92 && rows.length) {
      const id = one(rows);
      say(`click ${id}`);
      return core.point(id);
    }
    if (k < 94) return say('refresh'), runner.refresh();
    if (k < 100) return outside();
  }

  /** The rules that hold at every moment. */
  function check(): void {
    const v = core.view;
    const rows = core.rows();
    if (rows.length) expect(rows, 'the cursor is on a row of the list').toContain(v.cursor);
    else expect(v.cursor).toBeNull();
    expect(
      v.picked.filter((id) => !rows.includes(id)),
      'ticks are on rows of the list',
    ).toEqual([]);
    if (v.open !== null) expect(v.open, 'the open email is the row under the cursor').toBe(v.cursor);
    for (const [id, m] of held) {
      for (const [a, h] of m) {
        const state = core.commands.get(h.cmd)!.state;
        // Given up (the notice says so) or taken back before Gmail heard of it: the mail shows as Gmail has it.
        if (state === 'failed' || state === 'cancelled') m.delete(a);
        else if (!isNoop(h.op, core.facts(id)!)) throw new Error(`the screen lost ${JSON.stringify(h.op)} on ${id} (#${h.cmd}, ${state})`);
      }
    }
  }

  /** Time passes. Whatever comes back from Gmail, the cursor and the ticks only move when their row leaves. */
  function pass(ms: number): void {
    const { cursor, picked } = core.view;
    const was = [...picked];
    let left = false;
    const stop = core.watch(() => {
      const rows = core.rows();
      if ((cursor !== null && !rows.includes(cursor)) || was.some((id) => !rows.includes(id))) left = true;
    });
    sched.advance(ms);
    stop();
    if (left) return;
    if (cursor !== null) expect(core.view.cursor, 'the cursor stays on its row').toBe(cursor);
    expect(core.view.picked, 'the ticks stay').toEqual(was);
  }

  /**
   * The screen is Gmail's mailbox: every bundle's list, and every
   * conversation in the inbox. `ordered`: the rows are in Gmail's order too.
   * That only holds once the whole inbox was read: mail that came back to a
   * page Gmail does not have on show is put where it was, and other mail
   * may have moved past that place meanwhile. `but`: conversations Gmail
   * has not let anyone know the truth of. True: where they are is known
   * all the same, so they are in the inbox on screen if they are in Gmail's.
   */
  function screenIsGmail(when: string, ordered: boolean, but: ReadonlyMap<ThreadId, boolean> = new Map()): void {
    for (const v of views) {
      const left = (id: ThreadId) => (v === INBOX ? but.get(id) === false : but.has(id));
      const text = (ids: ThreadId[]) => (ordered ? ids : ids.slice().sort()).filter((id) => !left(id)).join(' ');
      const [ours, theirs] = [text(core.rows(v)), text(gmail.query(v).map((f) => f.id))];
      if (ours !== theirs) throw new Error(`${when}: the list of ${v} is [${ours}], and Gmail's is [${theirs}]`);
    }
    for (const f of gmail.box.values()) {
      if (but.get(f.id) === false) continue;
      const s = core.facts(f.id);
      if (f.inbox && !but.has(f.id)) expect(s && face(s), `${when}: ${f.id} shows as Gmail has it`).toEqual(face(f));
      else expect(s?.inbox ?? false, `${when}: ${f.id} is ${f.inbox ? '' : 'not '}in the inbox`).toBe(f.inbox);
    }
  }

  /** Everything comes to rest: then the screen is Gmail's mailbox, and the mailbox is what the keys said. */
  function rest(): void {
    trace.push(`${sched.now} --- rest ---`);
    core.close();
    sched.drain();
    expect(runner.idle(), 'everything comes to rest').toBe(true);
    // Whatever Gmail gave a sign of is on the screen by itself: nobody had to ask for a refresh.
    screenIsGmail('left alone', false, gmail.behind);
    runner.refresh();
    sched.drain();
    check();
    expect(runner.idle(), 'everything comes to rest').toBe(true);
    for (const c of fixed.keys()) expect(['done', 'failed', 'cancelled'], `#${c} is over`).toContain(core.commands.get(c)!.state);
    screenIsGmail('after a refresh', true);

    // Gmail changed only what a command named.
    for (const d of gmail.did) {
      const was = fixed.get(d.cmd)!;
      expect(d.op).toEqual(was.op);
      expect(d.ids.filter((id) => !was.ids.includes(id))).toEqual([]);
    }
    // The mailbox is what the keys and the world outside made of it, in the order they came.
    const want = new Map(mails.map((f) => [f.id, f]));
    for (const e of timeline) {
      if (e.kind === 'new') want.set(e.f.id, e.f);
      else if (e.kind === 'bump') want.set(e.id, { ...want.get(e.id)!, unread: true, inbox: true, trash: false });
      else if (e.kind === 'out') want.set(e.id, applyOp(e.op, want.get(e.id)!));
      else if (e.kind === 'gone') want.delete(e.id);
      else {
        const c = core.commands.get(e.cmd)!;
        // Done: all of it happened. Given up or taken back in time: only what Gmail did before that.
        const ids = c.state === 'done' && !moot.has(c.id) ? c.ids : gmail.did.filter((d) => d.cmd === c.id).flatMap((d) => d.ids);
        for (const id of ids) if (want.has(id)) want.set(id, applyOp(c.op, want.get(id)!));
      }
    }
    expect([...want.keys()].sort(), 'the mailbox has the mail it should').toEqual([...gmail.box.keys()].sort());
    for (const [id, f] of gmail.box) {
      const [is, should] = [JSON.stringify(whole(f)), JSON.stringify(whole(want.get(id)!))];
      if (is !== should) throw new Error(`${id} in Gmail is ${is}, the keys said ${should}`);
    }
    // Whatever was given up is in the notice, unless the user took it back.
    for (const c of core.failures()) noticed.add(c.id);
    for (const id of fixed.keys()) {
      const c = core.commands.get(id)!;
      if (c.state === 'failed' && c.undoneBy === undefined) expect(noticed.has(id), `#${id} failed with a notice`).toBe(true);
    }
  }

  try {
    runner.refresh();
    for (let i = 1; i <= steps; i++) {
      intent();
      check();
      const speed = dice();
      pass(speed < 0.55 ? int(300) : speed < 0.85 ? 300 + int(1500) : 1500 + int(5000));
      check();
      if (i % 120 === 0) rest();
    }
    rest();
  } catch (e) {
    const text = e instanceof Error ? e.message : String(e);
    throw new Error(`seed ${seed}${paged ? `, ${page} rows to a page` : ', one page'}: ${text}\n${trace.slice(-TAIL).join('\n')}`);
  }
}

describe.runIf(ONE)('one run', () => {
  it(`seed ${ONE}`, () => run(Number(ONE![0]), ONE!.includes('paged'), ONE!.includes('calm') ? NO_HABITS : ALL_HABITS, 300));
});

/** Lets the test runner breathe: a long sweep in one go keeps it from hearing of its own worker. */
const breathe = (seed: number) => (seed % 50 ? undefined : new Promise<void>((done) => setImmediate(done)));

describe.skipIf(ONE)('random keys against the model of Gmail', () => {
  it(`Gmail on its best behaviour, ${SEEDS} runs`, { timeout: TIMEOUT }, async () => {
    for (let seed = FROM; seed < FROM + SEEDS; seed++) {
      run(seed, seed % 2 === 0, NO_HABITS, 300);
      await breathe(seed);
    }
  });

  it(`Gmail with every habit it has, ${SEEDS} runs with the inbox on one page and ${SEEDS} with it on several`, { timeout: TIMEOUT }, async () => {
    for (let seed = FROM; seed < FROM + SEEDS; seed++) {
      run(seed, false, ALL_HABITS, 300);
      run(seed, true, ALL_HABITS, 300);
      await breathe(seed);
    }
  });

  it('a run comes out the same from the same seed', () => {
    const first = record(42);
    expect(record(42)).toEqual(first);
    expect(first.length).toBeGreaterThan(20);
  });
});

/** What Gmail was asked in a short run: the fingerprint of a seed. */
function record(seed: number): string[] {
  const dice = rng(seed);
  const w = world(
    Array.from({ length: 12 }, (_, i) => mail('t' + i, i % 3 ? ['A'] : [])),
    { seed, habits: ALL_HABITS },
  );
  w.runner.refresh();
  for (let i = 0; i < 80; i++) {
    const k = dice();
    if (k < 0.4) w.core.act({ type: 'archive' });
    else if (k < 0.6) w.core.move(1);
    else if (k < 0.75) w.core.undo();
    else w.core.act({ type: 'star', on: k < 0.9 });
    w.sched.advance(Math.floor(dice() * 800));
  }
  w.sched.drain();
  return w.calls.map((c) => JSON.stringify(c));
}
