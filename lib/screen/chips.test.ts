/**
 * The chips on our rows as the user sees them, with everything behind it on
 * Gmail's page (lib/fakepage): there with the key, and nothing moves when
 * Gmail draws its own row a moment later.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { INBOX, type Facts, type ThreadId } from '../core/types';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';
import { ROW } from './list';

const t = (n: number): ThreadId => 'thread-f:' + n;
const m = (n: number, labels: string[] = [], more: Partial<Facts> = {}): Facts => mail(t(n), labels, { unread: false, ...more });

function up(mails: readonly Facts[], o: AppWorldOptions = {}): AppWorld {
  const w = appWorld(mails, { ...o, quirks: { bySelf: 0, ...o.quirks } });
  Object.assign(w.gmail.tints, { Alpha: ['#16a765', '#04502e'], Beta: ['#fb4c2f', '#ffffff'] });
  w.sched.advance(10_000);
  return w;
}
const rowOf = (w: AppWorld, n: number): HTMLElement => w.gmail.doc.querySelector<HTMLElement>(`#tidings-list [${ROW}="${t(n)}"]`)!;
const chips = (w: AppWorld, n: number): string[] => [...rowOf(w, n).querySelectorAll('.at')].map((c) => c.getAttribute('title')!);
const says = (w: AppWorld, n: number): string => rowOf(w, n).querySelector('.xT')!.innerHTML;
const label = (w: AppWorld, n: number, name: string, on: boolean) => w.app.core.actOn([t(n)], { type: 'label', label: name, on });

afterEach(() => new Promise<void>((done) => setTimeout(done, 0)));

describe('a label put on or taken off', () => {
  it('shows on our row with the key, looking as Gmail draws it a moment later: nothing changes when that comes', () => {
    const w = up([m(3, ['Alpha']), m(2, ['Beta']), m(1)]);
    label(w, 1, 'Beta', true);
    label(w, 1, 'Alpha', true);
    label(w, 2, 'Beta', false);
    const now = [says(w, 1), says(w, 2)];
    expect([chips(w, 1), chips(w, 2)]).toEqual([['Alpha', 'Beta'], []]);
    expect(now[0]).toContain('#fb4c2f');
    const [one, two] = [rowOf(w, 1), rowOf(w, 2)];
    w.sched.advance(9_000);
    // (Gmail has drawn both anew by now, and ours are new copies.)
    expect([w.gmail.box.get(t(1))!.labels, w.gmail.box.get(t(2))!.labels]).toEqual([['Beta', 'Alpha'], []]);
    expect([rowOf(w, 1) === one, rowOf(w, 2) === two]).toEqual([false, false]);
    expect([says(w, 1), says(w, 2)]).toEqual(now);
    w.dispose();
  });

  it.each([false, true])('shows at once while an email is read (our list beside it: %s), where Gmail draws its own row only later', (split) => {
    const w = up([m(3, ['Alpha']), m(2), m(1)], { split });
    w.app.core.open(t(2));
    w.sched.advance(4_000);
    label(w, 2, 'Alpha', true);
    if (split) expect(chips(w, 2)).toEqual(['Alpha']);
    w.app.core.close();
    expect(chips(w, 2)).toEqual(['Alpha']);
    w.sched.advance(9_000);
    expect(chips(w, 2)).toEqual(['Alpha']);
    w.dispose();
  });

  it('that is taken back with z is as it was, in the same step', () => {
    const w = up([m(2, ['Alpha', 'Beta']), m(1)]);
    const was = says(w, 2);
    label(w, 2, 'Alpha', false);
    expect(chips(w, 2)).toEqual(['Beta']);
    w.app.core.undo();
    expect(says(w, 2)).toBe(was);
    w.dispose();
  });
});

describe('on Home', () => {
  it('a row whose mail is in the inbox says so before its labels, and loses that with the key that archives it; no other screen of ours has it', () => {
    const w = up([m(3, ['Alpha']), m(2), m(1)]);
    const { core } = w.app;
    // (Which mail Home has is the core's: here all there is, whatever becomes of it.)
    const rows = core.rows.bind(core);
    core.rows = (key = core.view.key) => (key === 'home' ? [t(3), t(2), t(1)] : rows(key));
    expect(chips(w, 3)).toEqual(['Alpha']);
    core.show('home');
    expect([3, 2, 1].map((n) => chips(w, n))).toEqual([['Inbox', 'Alpha'], ['Inbox'], ['Inbox']]);
    core.actOn([t(3)], { type: 'archive' });
    expect([3, 2].map((n) => chips(w, n))).toEqual([['Alpha'], ['Inbox']]);
    core.show(INBOX);
    expect(chips(w, 2)).toEqual([]);
    w.dispose();
  });
});
