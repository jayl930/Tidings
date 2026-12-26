/** A bundle that is cleared while only the first page of the inbox is known (clearing.ts): by the core alone, and against the model of Gmail. */
import { describe, expect, it } from 'vitest';
import { mail, world, type World } from '../sim/world';
import { Core } from './core';
import type { Noted } from './lastInbox';
import { DEFAULT_PANEL, type PanelSettings } from './panel';
import { HOME, INBOX, labelView, NO_LABEL, type Facts, type Op, type ThreadId } from './types';

const ARCHIVE: Op = { type: 'archive' };
const A = labelView('A');
const B = labelView('B');

/** The number of a conversation's last message: that of its id ("m30"), unless it got another since. */
function start(settings: Partial<PanelSettings> = {}) {
  const c = new Core(() => ({ ...DEFAULT_PANEL, ...settings }));
  const later = new Map<ThreadId, number | null>();
  c.lastMessage = (id) => {
    const n = later.has(id) ? later.get(id)! : Number(id.slice(1));
    return n === null ? null : n.toString(16);
  };
  const reads = (rows: readonly Facts[], whole = false) => c.loaded(INBOX, c.mail.tick(), rows, whole, whole);
  const panel = (): string => c.bundles().filter((b) => b.kind !== 'home').map((b) => `${b.name}${b.total}`).join(' ');
  const gone = (...ids: ThreadId[]) => ids.filter((id) => c.facts(id)?.inbox === false);
  return { c, later, reads, panel, gone };
}
const noted = (f: Facts): Noted => ({ id: f.id, labels: f.labels, unread: f.unread, labelColors: {} });
const FIRST = [mail('m30', ['A']), mail('m29', ['B']), mail('m28', ['A'])];
const SECOND = [mail('m27', ['A']), mail('m26', ['B']), mail('m25', ['A', 'B'])];
const THIRD = [mail('m24', ['C']), mail('m23', ['C']), mail('m22', ['A'])];
const ALL = [...FIRST, ...SECOND, ...THIRD];

/** The panel lists all of it, and the first page is known. */
function begun(settings: Partial<PanelSettings> = {}) {
  const s = start(settings);
  s.c.remember(ALL.map(noted));
  s.reads(FIRST);
  return s;
}

describe('a bundle that is cleared before the inbox was read', () => {
  it('is gone from the panel at once, and what the pages bring of it goes with the same change', () => {
    const { c, reads, panel, gone } = begun();
    expect(panel()).toBe('A5 B3 C2');
    c.show(A);
    const cmd = c.clear(ARCHIVE)!;
    expect([cmd.ids, c.view.key, panel()]).toEqual([['m30', 'm28'], B, 'B2 C2']);
    const seen = new Set<string>();
    c.watch(() => seen.add(`${panel()} ${c.rows(A)}`));
    reads(SECOND);
    expect(cmd.ids).toEqual(['m30', 'm28', 'm27', 'm25']);
    reads(THIRD);
    reads(ALL, true);
    expect([cmd.ids, gone(...cmd.ids), [...seen]]).toEqual([['m30', 'm28', 'm27', 'm25', 'm22'], cmd.ids, ['B2 C2 ']]);
    // One change: one z.
    c.undo();
    expect([panel(), c.rows(A), c.view.key, c.view.cursor]).toEqual(['A5 B3 C2', ['m30', 'm28', 'm27', 'm25', 'm22'], A, 'm30']);
    expect(c.undo()).toBeNull();
  });

  it('goes as a whole also where nothing was noted the last time and the panel counts what is known so far', () => {
    const { c, reads, panel } = start();
    reads(FIRST);
    expect(panel()).toBe('A2 B1');
    c.show(A);
    const cmd = c.clear(ARCHIVE)!;
    reads(ALL, true);
    expect([cmd.ids, panel()]).toEqual([['m30', 'm28', 'm27', 'm25', 'm22'], 'B2 C2']);
    c.undo();
    expect(panel()).toBe('A5 B3 C2');
  });

  it('leaves alone what came in since: new mail, a new reply, mail that is back on top with the number it had, and a row that says no number', () => {
    const { c, reads, later, gone } = begun();
    c.show(A);
    const cmd = c.clear(ARCHIVE)!;
    later.set('m27', 32);
    later.set('m25', null);
    // (m5 was snoozed, and is back above mail that is newer than it.)
    reads([mail('m31', ['A']), mail('m27', ['A']), mail('m5', ['A']), ...FIRST]);
    reads([mail('m26', ['B']), mail('m25', ['A', 'B']), ...THIRD]);
    expect([cmd.ids, gone('m31', 'm27', 'm5', 'm25'), c.rows(A)]).toEqual([['m30', 'm28', 'm22'], [], ['m31', 'm27', 'm5', 'm25']]);
    // Each is judged once: what stayed stays, wherever it stands later.
    later.set('m25', 25);
    reads([mail('m31', ['A']), mail('m27', ['A']), ...FIRST, mail('m26', ['B']), mail('m25', ['A']), mail('m5', ['A']), ...THIRD], true);
    expect(c.rows(A)).toEqual(expect.arrayContaining(['m31', 'm27', 'm5', 'm25']));
  });

  it('takes nothing more once z, Gmail\'s own Undo or a failure is there, nor once all of the inbox was read', () => {
    const more = [mail('m21', ['A']), mail('m20', ['A'])];
    const cases: Record<string, (s: ReturnType<typeof begun>, id: number) => void> = {
      z: ({ c }) => void c.undo(),
      undo: ({ c }, id) => {
        c.update((cs) => (cs.start(cs.get(id)!, cs.get(id)!.ids), cs.told(cs.get(id)!)));
        c.theirs({ cmd: -1, op: { type: 'inbox', from: 'archive' }, ids: ['m30'], takes: id });
      },
      failed: ({ c }, id) => c.update((cs) => {
        const x = cs.get(id)!;
        for (let i = 0; i < 2; i++) (cs.start(x, x.ids), cs.told(x), cs.retry(x));
      }),
      read: ({ reads }) => reads(FIRST, true),
    };
    for (const [how, does] of Object.entries(cases)) {
      const s = begun();
      s.c.show(A);
      const cmd = s.c.clear(ARCHIVE)!;
      does(s, cmd.id);
      s.reads(more);
      expect(s.gone('m21', 'm20'), how).toEqual([]);
    }
  });

  it('can be one of which no row is known yet: it is gone, the next one is there, and z brings it back', () => {
    const { c, reads, panel, gone } = begun();
    c.show(labelView('C'));
    expect(c.rows()).toEqual([]);
    const cmd = c.clear({ type: 'trash' })!;
    expect([cmd.ids, c.view.key, panel(), c.passage]).toEqual([[], B, 'A5 B3', { from: labelView('C'), to: B, whole: true, back: false }]);
    // Gmail has nothing to be told so far, and that is no end of it.
    c.update((cs) => cs.skip(cmd));
    c.undo();
    expect([c.view.key, panel()]).toEqual([labelView('C'), 'A5 B3 C2']);
    reads(THIRD);
    expect(gone('m24', 'm23')).toEqual([]);

    const again = c.clear({ type: 'trash' })!;
    expect(again.ids).toEqual(['m24', 'm23']);
  });

  it('a command that was done already goes on with what joins it, and one that is with Gmail has it for later', () => {
    for (const state of ['done', 'sent'] as const) {
      const { c, reads } = begun();
      c.show(A);
      const cmd = c.clear(ARCHIVE)!;
      c.update((cs) => (cs.start(cmd, cmd.ids), cs.told(cmd), state === 'done' && cs.acked(cmd)));
      expect(cmd.state).toBe(state);
      reads(SECOND);
      expect([cmd.state, cmd.later]).toEqual(state === 'done' ? ['queued', []] : ['sent', ['m27', 'm25']]);
      expect(c.commands.next((_, ids) => ids)?.[1]).toEqual(state === 'done' ? ['m27', 'm25'] : undefined);
      if (state === 'sent') c.update((cs) => cs.acked(cmd));
      expect([cmd.state, c.commands.next((_, ids) => ids)?.[1]]).toEqual(['queued', ['m27', 'm25']]);
    }
  });

  it('is what the panel says it is: by the settings of that moment, "No label" too, and never Home or the whole inbox', () => {
    const { c, reads } = begun({ nested: 'parent' });
    c.show(NO_LABEL);
    // (Nothing is in it, as far as anybody knows: nothing is asked for later.)
    expect(c.clear(ARCHIVE)).toBeNull();
    reads([mail('m27'), mail('m26', ['A/x'])]);
    expect(c.rows(NO_LABEL)).toEqual(['m27']);
    c.clear(ARCHIVE);
    c.show(A);
    c.clear(ARCHIVE);
    reads([mail('m25'), mail('m24', ['A/y']), mail('m23', ['B'])]);
    expect([c.rows(NO_LABEL), c.rows(A), c.rows(B)]).toEqual([[], [], ['m29', 'm23']]);
    for (const key of [HOME, INBOX]) {
      c.show(key);
      expect(c.clear(ARCHIVE)).toBeNull();
    }
  });

  it('in "View all" of its label it is the bundle that goes, also with no row of it known', () => {
    const { c, reads } = begun({ pinned: ['C'] });
    c.show(labelView('C'));
    c.viewAll();
    expect(c.clear(ARCHIVE)?.ids).toEqual([]);
    reads(THIRD);
    expect(c.rows(labelView('C'))).toEqual([]);
  });
});

describe('and Gmail', () => {
  const MAILS = Array.from({ length: 170 }, (_, i) => mail(`t${i + 1}`, [i % 3 ? 'A' : 'B'], { unread: i % 2 === 0 }));
  const of = (label: string): string[] => MAILS.filter((f) => f.labels[0] === label).map((f) => f.id);
  const inbox = (w: World): string[] => w.gmail.order.filter((id) => w.gmail.box.get(id)!.inbox);
  /** The first page is known, and the rest is being read: the bundle is cleared then. */
  function cleared(ms = 0): World {
    const w = world(MAILS, { page: 50 });
    w.core.remember(MAILS.map(noted));
    // (The model says all pages of a read in one go.)
    w.core.observed(INBOX, 0, MAILS.slice(0, 50), false);
    w.runner.refresh();
    w.sched.advance(ms);
    expect([w.core.readThrough, w.core.rows(INBOX).length]).toEqual([false, 50]);
    w.core.show(A, 'panel');
    w.core.clear(ARCHIVE);
    return w;
  }

  it('is told of all of it, and of nothing else, and z brings all of it back', () => {
    for (const ms of [0, 100]) {
      const w = cleared(ms);
      const stop = w.core.watch(() => expect(w.core.rows(A)).toEqual([]));
      w.sched.drain();
      expect([inbox(w), w.core.failures()]).toEqual([of('B'), []]);
      stop();
      w.core.undo();
      w.sched.drain();
      expect([inbox(w), w.core.rows(A)]).toEqual([MAILS.map((f) => f.id), of('A')]);
    }
  });

  it('mail that comes in while it is read stays', () => {
    const w = cleared();
    w.sched.advance(50);
    w.gmail.arrive(mail('n1', ['A']));
    w.gmail.bump('t150');
    w.sched.drain();
    expect(inbox(w)).toEqual(['t150', 'n1', ...of('B')]);
  });

  it('z in the middle of the reading: none of it goes', () => {
    const w = cleared();
    w.sched.advance(50);
    expect(w.core.readThrough).toBe(false);
    w.core.undo();
    w.sched.drain();
    expect([inbox(w), w.core.rows(A)]).toEqual([MAILS.map((f) => f.id), of('A')]);
  });
});
