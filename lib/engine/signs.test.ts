/**
 * What each sign of Gmail's is taken to prove (answers.ts), where more than
 * one thing can be behind it: the user has pressed something in Gmail next to
 * a change of ours, or the mail was not where our list had it. Whatever comes
 * of it, a change is never called done while Gmail has the mail otherwise.
 * The page is lib/fakepage's, with the core and its runner, and no screen.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { applyOp } from '../core/ops';
import { INBOX, type Command, type Facts, type Op, type ThreadId } from '../core/types';
import { readersButton } from '../fakepage/hands';
import { gmailLongId } from '../fakepage/page';
import type { TestPage } from '../fakepage/testPage';
import { pageStarted, type PageWorld, type PageWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';
import { HEARD_MS } from './answers';
import type { Inbox } from './inbox';

const ARCHIVE: Op = { type: 'archive' };
const SEEDS = Array.from({ length: 24 }, (_, i) => i + 1);
const t = (n: number): ThreadId => 'thread-f:' + n;
const nums = (ids: readonly ThreadId[]): string => ids.map((id) => id.replace('thread-f:', '')).join(' ');
const five = (): Facts[] => [5, 4, 3, 2, 1].map((n) => mail(t(n), ['A'], { unread: false }));

let w: PageWorld;
/** The commands that were called done while Gmail had their mail otherwise. */
let lies: string[] = [];
afterEach(() => w.dispose());

function world(o: PageWorldOptions = {}): void {
  w = pageStarted(five(), o);
  w.gmail.keys = true;
  lies = [];
  const seen = new Set<number>();
  w.core.watch(() => {
    for (let id = 1, c: Command | undefined; (c = w.core.commands.get(id)); id++) {
      if (c.state !== 'done' || seen.has(id)) continue;
      seen.add(id);
      // (What the user did to the same mail after it is the later word.)
      const after = (one: ThreadId): boolean => w.said.some((ev) => ev.type === 'theirs' && ev.ids.includes(one) && w.core.commands.get(ev.cmd)!.id > id);
      for (const one of c.ids) if (!c.only && !after(one) && applyOp(c.op, w.gmail.box.get(one)!) !== w.gmail.box.get(one)) lies.push(`#${id} ${c.op.type} ${nums([one])}`);
    }
  });
}
const ours = (): string => nums(w.core.rows(INBOX));
const gmails = (): string => nums(w.gmail.query(INBOX).map((f) => f.id));
const failed = (): string => w.core.commands.failures.map((c) => nums(c.ids)).join();
const until = (so: () => boolean, ms = 6000): void => {
  for (let n = 0; !so(); n++) {
    if (n > ms) throw new Error('that never came to be');
    w.sched.advance(1);
  }
};
const undoUp = (): HTMLElement | null => w.gmail.doc.querySelector<HTMLElement>('.b8.UC.bAp #link_undo');
function byKey(page: TestPage, key: string): void {
  const view = page.doc.defaultView as unknown as { KeyboardEvent: typeof KeyboardEvent };
  const down = key === '!' ? 49 : key.toUpperCase().charCodeAt(0);
  page.byUser(() => {
    for (const type of ['keydown', 'keypress', 'keyup']) {
      const init = { key, keyCode: type === 'keypress' ? key.charCodeAt(0) : down, bubbles: true, cancelable: true, composed: true };
      (page.doc.activeElement ?? page.doc.body).dispatchEvent(new view.KeyboardEvent(type, init as KeyboardEventInit));
    }
  });
}
/** The user clicks the Undo in Gmail's notice. */
function clickUndo(): void {
  const { MouseEvent: Mouse } = w.gmail.doc.defaultView as unknown as { MouseEvent: typeof MouseEvent };
  w.gmail.byUser(() => undoUp()!.dispatchEvent(new Mouse('click', { bubbles: true, cancelable: true })));
}
/** The email comes up in Gmail's reader, and stays there for a while. */
function read(n: number): void {
  w.core.open(t(n));
  until(() => w.gmail.opened === t(n));
  w.sched.advance(4000);
}
/** The user goes to it by its address, wherever it is. */
function visit(n: number): void {
  w.gmail.visit('inbox/' + gmailLongId(t(n)));
  until(() => w.gmail.opened === t(n));
  w.sched.advance(500);
}

describe('the user presses something in Gmail right behind a change of ours to the same mail', () => {
  it("z, and Mute before Gmail's word on it: what Gmail says then is no word on where the mail is, and it stays out as they asked", () => {
    let between = 0;
    for (const seed of SEEDS) {
      world({ seed });
      w.core.actOn([t(4)], ARCHIVE);
      until(() => !!undoUp());
      visit(4);
      const back = w.core.undo()!;
      until(() => back.told);
      byKey(w.gmail, 'm');
      if (back.state !== 'done') between++;
      w.sched.advance(20_000);
      expect([lies, gmails(), ours(), failed()], `seed ${seed}`).toEqual([[], '5 3 2 1', '5 3 2 1', '']);
      w.dispose();
    }
    expect(between).toBeGreaterThan(5);
  });

  it('the same with a key of Gmail that does nothing, for its keys are off: the mail is back, and nothing is told Gmail once more', () => {
    for (const seed of SEEDS) {
      world({ seed });
      w.gmail.keys = false;
      w.core.actOn([t(4)], ARCHIVE);
      until(() => !!undoUp());
      visit(4);
      const back = w.core.undo()!;
      until(() => back.told);
      byKey(w.gmail, 'm');
      w.sched.advance(20_000);
      expect([lies, back.state, gmails(), ours(), failed()], `seed ${seed}`).toEqual([[], 'done', '5 4 3 2 1', '5 4 3 2 1', '']);
      expect(w.calls.filter((c) => c.type === 'act' || c.type === 'undo'), `seed ${seed}`).toHaveLength(2);
      w.dispose();
    }
  });
});

describe('a change of ours right behind something the user pressed in Gmail, whose notice comes late', () => {
  /** Mute, Esc in our list before Gmail has left the email, and then e on the row, which still stands there. Both notices come, one after the other. Null: only one did, as happens. */
  function muteThenArchive(seed: number): Command | null {
    world({ seed });
    w.core.goes = () => 'list';
    read(4);
    w.gmail.noticeMs = [1000, 1000];
    const was = w.gmail.noticesShown;
    byKey(w.gmail, 'm');
    w.sched.advance(60);
    w.core.close();
    w.sched.advance(300);
    const c = w.core.actOn([t(4)], ARCHIVE)!;
    until(() => c.told);
    w.sched.advance(3000);
    expect([c.state, ours(), gmails()], `seed ${seed}`).toEqual(['done', '5 3 2 1', '5 3 2 1']);
    return w.gmail.noticesShown === was + 2 ? c : null;
  }
  /** Runs of it in which both came. */
  function both(then: (c: Command, seed: number) => void): void {
    let times = 0;
    for (const seed of SEEDS) {
      const c = muteThenArchive(seed);
      if (c) then(c, seed), times++;
      w.dispose();
    }
    expect(times).toBeGreaterThan(5);
  }

  it("Gmail's first notice is for theirs and the second for ours: z is about ours, and the next z about theirs", () => {
    both((c, seed) => {
      // (Known by its notice, and as older than the key that came after it.)
      expect(w.said.flatMap((ev) => (ev.type === 'theirs' ? [nums(ev.ids)] : [])), `seed ${seed}`).toEqual(['4']);
      expect(w.core.undo()!.undoes, `seed ${seed}`).toBe(c.id);
      w.sched.advance(12_000);
      expect([lies, ours(), gmails(), failed()], `seed ${seed}`).toEqual([[], '5 4 3 2 1', '5 4 3 2 1', '']);
      // (Gmail's Undo for Mute is gone by now: that is said.)
      w.core.undo();
      w.sched.advance(12_000);
      expect([ours(), gmails(), w.core.commands.failures.length], `seed ${seed}`).toEqual(['5 4 3 2 1', '5 4 3 2 1', 1]);
    });
  });

  it('the user presses the Undo in the second notice: it is ours that is taken back', () => {
    both((c, seed) => {
      clickUndo();
      w.sched.advance(1);
      expect([c.undoneBy !== undefined, ours()], `seed ${seed}`).toEqual([true, '5 4 3 2 1']);
      w.sched.advance(12_000);
      expect([lies, ours(), gmails(), failed()], `seed ${seed}`).toEqual([[], '5 4 3 2 1', '5 4 3 2 1', '']);
    });
  });
});

describe("Gmail's Undo of what is none of our changes", () => {
  it('brings mail back only where it was in the inbox before: deleted on another device, it is not said to be back, and the user is told', () => {
    for (const seed of SEEDS) {
      world({ seed });
      w.core.goes = () => 'list';
      // (Our list does not know of it yet, and neither does Gmail's own.)
      w.gmail.quirks = { ...w.gmail.quirks, bySelf: 0 };
      w.gmail.elsewhere(t(4), { type: 'trash' });
      read(4);
      byKey(w.gmail, '!');
      until(() => !!undoUp());
      w.sched.advance(200);
      const back = w.core.undo()!;
      // (Gmail says that it took its Undo, and no row comes: that is looked up soon, not once all the time for an answer is up.)
      const at = w.sched.now;
      until(() => back.state === 'checking' || back.state === 'failed');
      expect(w.sched.now - at, `seed ${seed}`).toBeLessThan(HEARD_MS / 2);
      w.sched.advance(20_000);
      expect([lies, back.state, ours(), gmails(), failed()], `seed ${seed}`).toEqual([[], 'failed', '5 3 2 1', '5 3 2 1', '4']);
      w.dispose();
    }
  });

  it('with the click on it the user made: nothing is claimed either, and nothing said', () => {
    for (const seed of SEEDS) {
      world({ seed });
      w.core.goes = () => 'list';
      w.gmail.quirks = { ...w.gmail.quirks, bySelf: 0 };
      w.gmail.elsewhere(t(4), { type: 'trash' });
      read(4);
      byKey(w.gmail, '!');
      until(() => !!undoUp());
      w.sched.advance(200);
      clickUndo();
      w.sched.advance(20_000);
      expect([lies, ours(), gmails(), failed()], `seed ${seed}`).toEqual([[], '5 3 2 1', '5 3 2 1', '']);
      w.dispose();
    }
  });

  it('mail that a z of ours is still to bring back, muted meanwhile: the Undo of that leaves it where it was, and our z brings it back', () => {
    for (const seed of SEEDS) {
      world({ seed });
      w.core.actOn([t(4)], ARCHIVE);
      w.sched.advance(15_000);
      visit(4);
      const first = w.core.undo()!;
      w.sched.advance(300);
      expect([first.state, ours()], `seed ${seed}`).toEqual(['queued', '5 4 3 2 1']);
      byKey(w.gmail, 'm');
      until(() => !!undoUp());
      w.sched.advance(1);
      const back = w.core.undo()!;
      expect(back.ids, `seed ${seed}`).toEqual([]);
      w.sched.advance(6000);
      w.core.close();
      w.gmail.visit('inbox');
      w.sched.advance(20_000);
      expect([lies, back.state, first.state, ours(), gmails(), failed()], `seed ${seed}`).toEqual([[], 'done', 'done', '5 4 3 2 1', '5 4 3 2 1', '']);
      w.dispose();
    }
  });
});

describe("the star in the head of the email that is up, which Gmail draws for a moment as it was, 2s after it changed", () => {
  for (const on of [true, false])
    it(`is not taken for what z asked for: a star put ${on ? 'on' : 'off'}, and back`, () => {
      let pressed = 0;
      for (let after = 1650; after < 2060; after += 10) {
        w = pageStarted(five().map((f) => (on ? f : { ...f, starred: f.id === t(4) })), { seed: after, quirks: { bySelf: 0 } });
        // (With its keys turned off Gmail does nothing at the key, and the look after that is what counts.)
        w.gmail.keys = false;
        read(4);
        w.core.actOn([t(4)], { type: 'star', on });
        until(() => w.gmail.box.get(t(4))!.starred === on);
        w.sched.advance(after);
        const back = w.core.undo();
        if (!back) continue;
        pressed++;
        w.sched.advance(8000);
        expect([after, back.state, w.gmail.box.get(t(4))!.starred, failed()]).toEqual([after, 'done', !on, '']);
        w.dispose();
      }
      expect(pressed).toBeGreaterThan(30);
    });
});

describe("a Refresh of Gmail's list", () => {
  /** Mail was archived. Gmail is told to bring it back (as act/byId.ts does it) right before a Refresh is pressed, or right after. */
  const known = (first: 'told' | 'pressed'): unknown[] => {
    world({ quirks: { bySelf: 0 } });
    const { inbox } = w.engine as unknown as { inbox: Pick<Inbox, 'comingBack' | 'holds' | 'knownSince'> };
    // (Done elsewhere: with an Undo on offer no Refresh is pressed.)
    w.gmail.elsewhere(t(4), ARCHIVE);
    w.engine.freshen();
    w.sched.advance(10_000);
    expect(inbox.holds(t(4))).toBe(false);
    if (first === 'told') inbox.comingBack([t(4)]);
    w.sched.advance(5);
    const { presses } = w.gmail;
    w.engine.freshen();
    until(() => w.gmail.presses > presses);
    w.sched.advance(5);
    const at = w.sched.now;
    if (first === 'pressed') inbox.comingBack([t(4)]);
    const said = w.said.length;
    until(() => w.said.slice(said).some((ev) => ev.type === 'rows' && ev.list === INBOX));
    return [inbox.holds(t(4)), inbox.knownSince(t(4)) > at];
  };

  it('that was pressed before Gmail was told to bring mail back says nothing about that, though it comes back without it', () => {
    expect(known('pressed')).toEqual([true, false]);
  });

  it('that was pressed after it says that the mail did not come back', () => {
    expect(known('told')[0]).toBe(false);
  });
});
