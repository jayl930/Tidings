/**
 * From one conversation behind our list straight to the next (act/straight.ts):
 * the engine alone, told the next change as soon as it has told Gmail the one
 * before, as the runner does it.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GROUPING } from '../core/bundles';
import type { PortEvent } from '../core/port';
import { INBOX, type Op, type ThreadId } from '../core/types';
import { NO_QUIRKS, type Quirks } from '../fakepage/page';
import { TestPage } from '../fakepage/testPage';
import { rng, Sched } from '../sim/sched';
import { mail } from '../sim/world';
import { HOLD_MS } from './away';
import { mainView } from './dom';
import { GmailPort } from './gmailPort';
import { longId } from './token';

const t = (n: number): ThreadId => 'thread-f:' + n;
const BACK: Op = { type: 'inbox', from: 'archive' };
const ARCHIVE: Op = { type: 'archive' };
const STAR: Op = { type: 'star', on: true };
const LABEL: Op = { type: 'label', label: 'A', on: true };
const SEEDS = Array.from({ length: 16 }, (_, i) => i + 1);
/** 9 to 4 are in the inbox, three to a page, and 3 to 1 were archived. (Gmail has the label A: one of them has it.) */
const MAILS = [9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => mail(t(n), n === 9 ? ['A'] : [], { inbox: n > 3, unread: false }));

function scene(todo: readonly (readonly [Op, number])[], o: { seed?: number; quirks?: Partial<Quirks>; page?: number } = {}) {
  const sched = new Sched();
  const gmail = new TestPage(sched, rng(o.seed ?? 1), { ...NO_QUIRKS, bySelf: 0, ...o.quirks }, DEFAULT_GROUPING, o.page ?? 3);
  for (const f of MAILS) (gmail.box.set(f.id, f), gmail.order.push(f.id));
  const said: { at: number; ev: PortEvent }[] = [];
  let stamp = 0;
  let next = 0;
  const engine: GmailPort = new GmailPort(
    gmail.env,
    (ev) => {
      said.push({ at: sched.now, ev });
      if (ev.type === 'told' && next < todo.length) ask();
    },
    () => ++stamp,
  );
  const ask = (): void => {
    const [op, n] = todo[next++]!;
    gmail.cmd = next;
    engine.act(next, op, [t(n)], 60 + next);
  };
  gmail.start();
  engine.start();
  engine.read(INBOX, ++stamp);
  sched.drain();
  said.length = 0;
  const way: { to: string; at: number }[] = [];
  const name = (hash: string): string => hash.replace(/^all\/(.+)$/, (_, id: string) => MAILS.find((f) => longId(f.id) === id)?.id.slice(9) ?? id);
  const s = {
    sched,
    gmail,
    engine,
    said,
    way,
    pass(ms: number): void {
      for (let i = 0; i < ms; i++) {
        sched.advance(1);
        const to = name(gmail.address);
        if (way.at(-1)?.to !== to) way.push({ to, at: sched.now });
        if (!engine.atHome() || engine.showing() !== null) throw new Error('what is behind our list shows');
      }
    },
    /** Where Gmail was sent, but for what it does by itself. */
    sent: () => way.map((w) => w.to).filter((to) => to !== 'all').join(' '),
    of: (cmd: number, type: PortEvent['type']) => said.find(({ ev }) => 'cmd' in ev && ev.cmd === cmd && ev.type === type)?.at,
    steps: () => gmail.history.slice(0, gmail.step + 1).map((h) => h.hash),
  };
  ask();
  return s;
}

describe('from one conversation behind our list straight to the next', () => {
  it('Gmail does not come back to its list in between, is not sent on before it heeds that, and is home with nothing below it', () => {
    for (const seed of SEEDS) {
      const s = scene([[BACK, 1], [BACK, 2]], { seed });
      s.pass(6000);
      expect(s.sent(), `seed ${seed}`).toBe('1 2 inbox');
      expect(s.way.find((w) => w.to === '2')!.at - s.of(1, 'told')!, `seed ${seed}`).toBeGreaterThanOrEqual(HOLD_MS);
      expect([1, 2].map((n) => s.gmail.box.get(t(n))!.inbox), `seed ${seed}`).toEqual([true, true]);
      expect(s.steps().some((h) => h.startsWith('all')), `seed ${seed}: ${s.steps().join(' ')}`).toBe(false);
      expect(mainView(s.gmail.doc)).toBe(s.engine.homeView());
    }
  });

  it("the notice of the first is waited for: Gmail's Undo is taken for its own change only", () => {
    for (const seed of SEEDS) {
      const s = scene([[BACK, 1], [BACK, 2]], { seed });
      s.pass(6000);
      const heard = s.said.find(({ ev }) => ev.type === 'acked' && ev.cmd === 1 && ev.undo)?.at;
      expect(heard, `seed ${seed}`).toBeLessThanOrEqual(s.of(2, 'told')!);
      s.gmail.cmd = 3;
      s.engine.undo(3, 2);
      s.pass(1000);
      expect([1, 2].map((n) => s.gmail.box.get(t(n))!.inbox), `seed ${seed}`).toEqual([true, false]);
    }
  });

  it('also where the change shows before its notice is up: nothing is pressed in the next one before that', () => {
    const s = scene([[LABEL, 1], [LABEL, 2]], { quirks: { noNotice: 1 } });
    while (!s.said.some(({ ev }) => ev.type === 'peeked' && ev.id === t(2))) s.pass(1);
    // (Far longer than such a change takes by itself.)
    s.pass(350);
    expect([s.sent(), s.of(2, 'told')]).toEqual(['1 2', undefined]);
    (s.gmail as unknown as { note(words: string, undo: object): void }).note('Conversation added to A.', { op: LABEL, ids: [t(1)], ticked: false });
    s.pass(1000);
    expect(s.said.some(({ ev }) => ev.type === 'acked' && ev.cmd === 1 && ev.undo)).toBe(true);
    expect(s.of(2, 'told')).toBeDefined();
  });

  it('after a change Gmail does not leave the conversation for as well', () => {
    for (const seed of SEEDS) {
      const s = scene([[LABEL, 1], [LABEL, 2]], { seed });
      s.pass(8000);
      expect(s.sent(), `seed ${seed}`).toBe('1 2 inbox');
      expect([1, 2].map((n) => s.gmail.box.get(t(n))!.labels), `seed ${seed}`).toEqual([['A'], ['A']]);
    }
  });

  it('nor is it sent on sooner than that after a star, which shows at once', () => {
    for (const seed of SEEDS) {
      const s = scene([[STAR, 1], [STAR, 2]], { seed });
      s.pass(8000);
      expect(s.sent(), `seed ${seed}`).toBe('1 2 inbox');
      expect(s.way.find((w) => w.to === '2')!.at - s.of(1, 'told')!, `seed ${seed}`).toBeGreaterThanOrEqual(HOLD_MS);
      expect([1, 2].map((n) => s.gmail.box.get(t(n))!.starred), `seed ${seed}`).toEqual([true, true]);
    }
  });

  it('not where the next one has a row on the first page: that change is made in the row', () => {
    const s = scene([[BACK, 1], [ARCHIVE, 9]]);
    s.pass(6000);
    expect([s.sent(), s.gmail.box.get(t(9))!.inbox]).toEqual(['1 inbox', false]);
  });

  it('three in a row are all brought back, and no step of all that is left for the browser\'s Back', () => {
    // (With no notice Gmail has left by itself before it has answered, by a step of its own: then it comes back to the list first.)
    for (const noNotice of [0, 1])
      for (const seed of SEEDS) {
        const s = scene([[BACK, 1], [BACK, 2], [BACK, 3]], { seed, quirks: { noNotice } });
        s.pass(20_000);
        const what = `seed ${seed}, ${noNotice}: ${s.sent()}; ${s.steps().join(' ')}`;
        expect([1, 2, 3].map((n) => s.gmail.box.get(t(n))!.inbox), what).toEqual([true, true, true]);
        expect(s.steps().some((h) => h.startsWith('all')), what).toBe(false);
      }
  });

  it('given up on the way for an email the user asks for, nothing was changed of the second', () => {
    const s = scene([[BACK, 1], [BACK, 2]]);
    while (s.way.at(-1)?.to !== '2') s.pass(1);
    s.engine.hurry();
    s.pass(3000);
    expect(s.said.flatMap(({ ev }) => (ev.type === 'refused' ? [[ev.cmd, ev.held]] : []))).toEqual([[2, true]]);
    expect([s.gmail.address, s.gmail.box.get(t(2))!.inbox]).toEqual(['inbox', false]);
  });
});
