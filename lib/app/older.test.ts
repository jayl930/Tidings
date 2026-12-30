/** An inbox of thousands: its newest part is read, once, and a bundle's older mail when the user comes to it. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HOME, INBOX, NO_LABEL, type Facts, type ViewKey } from '../core/types';
import { MOST_READ } from '../engine/inbox';
import { ACCOUNT, appWorld, type AppWorld } from '../fakepage/world';
import { mail } from '../sim/world';
import { noteKey } from './inboxNote';

vi.setConfig({ testTimeout: 60_000 });

const N = 1400;
const t = (n: number): string => 'thread-f:' + n;
/** "Few" is all in the newest part, "Work" is every tenth, "Old" stands at the very end alone. */
const labelsOf = (i: number): string[] => (i < 3 ? ['Few'] : i % 10 === 0 ? ['Work'] : i >= N - 5 ? ['Old'] : []);
const MAILS: Facts[] = Array.from({ length: N }, (_, i) => mail(t(9000 - i), labelsOf(i), { unread: false }));
const has = (label: string): string[] => MAILS.filter((f) => f.labels.includes(label)).map((f) => f.id);

let w: AppWorld;
afterEach(() => w.dispose());
const until = (so: () => boolean, most = 120_000): void => {
  const from = w.sched.now;
  while (!so()) {
    if (w.sched.now - from > most) throw new Error('that never came to be');
    w.sched.advance(20);
  }
};
const core = (): AppWorld['app']['core'] => w.app.core;
const panel = (): string => w.gmail.doc.getElementById('tidings-panel')!.shadowRoot!.textContent!;
const start = (page = 100): void => {
  w = appWorld(MAILS, { page, quirks: { bySelf: 0 } });
  until(() => core().readThrough);
  until(() => w.app.runner.idle());
};
const show = (key: ViewKey): void => (core().show(key), until(() => w.app.runner.idle()));
/** Where Gmail is sent while `ms` go by. */
const pages = (ms: number): Set<string> => {
  const at = new Set<string>();
  for (let i = 0; i < ms; i += 50) w.sched.advance(50), at.add(w.gmail.address);
  return at;
};

describe('an inbox of thousands', () => {
  it.each([100, 50])(`is read as far as its newest ${MOST_READ}, with %i on a page, and not again while the tab stands there`, (page) => {
    start(page);
    expect(core().rows(INBOX)).toHaveLength(MOST_READ);
    expect(panel()).toContain(`Showing ${MOST_READ} of ${N} inbox emails.`);
    expect(panel()).toMatch(/Work49\+.*Few3\+/);
    expect(core().bundles().map((b) => [b.key, b.total, b.part])).toEqual([[HOME, 0, undefined], ['label:Work', 49, true], ['label:Few', 3, true], [NO_LABEL, 448, true]]);
    expect([...pages(400_000)].filter((a) => a.startsWith('inbox/'))).toEqual([]);
  });

  it("is noted for the settings page though it was not read to its end, with all of Gmail's labels once the picker was open", () => {
    start();
    const note = (): { rows: unknown[]; labels?: string[] } | null => w.kept.get(noteKey(ACCOUNT)) as { rows: unknown[]; labels?: string[] } | null;
    until(() => note() !== null, 5_000);
    expect([note()!.rows.length, note()!.labels]).toEqual([MOST_READ, undefined]);
    for (const key of ['l', 'Escape']) {
      w.gmail.doc.body.dispatchEvent(new (w.gmail.doc.defaultView!.KeyboardEvent)('keydown', { key, bubbles: true, cancelable: true }) as unknown as Event);
      w.sched.advance(2_000);
    }
    until(() => !!note()!.labels, 5_000);
    expect([note()!.rows.length, note()!.labels]).toEqual([MOST_READ, ['Few', 'Old', 'Work']]);
  });

  it('new mail on the first page comes in all the same', () => {
    start();
    w.gmail.arrive(mail(t(9500), ['Few']));
    until(() => core().rows('label:Few').length === 4, 130_000);
  });

  it('a bundle has its older mail as the user comes to it, the rest as they near the end, and then no plus any more', () => {
    start();
    show('label:Work');
    const first = core().rows().length;
    expect(core().rows()).toEqual(has('Work').slice(0, first));
    expect([first, core().toCome()]).toEqual([100, 39]);
    core().down(first - 1);
    until(() => core().rows().length > first);
    expect([core().rows(), core().toCome(), core().isPart('label:Work')]).toEqual([has('Work'), 0, false]);
  });

  it('a bundle whose mail is all there loses its plus, and is not asked for again', () => {
    start();
    show('label:Few');
    expect([core().rows(), core().isPart('label:Few')]).toEqual([has('Few'), false]);
    show('label:Work');
    core().show('label:Few');
    expect([...pages(5_000)]).toEqual(['inbox']);
  });

  it('"No label" goes on where the newest part ends, and not over what is there already', () => {
    start();
    core().show(NO_LABEL);
    expect([...pages(20_000)].find((a) => a.startsWith('search/'))).toMatch(/\/p5$/);
    expect(core().rows()).toEqual(MAILS.filter((f) => !f.labels.length).slice(0, 500).map((f) => f.id));
  });

  it('all of the older ones are still there to be drawn once another bundle was searched for', () => {
    start();
    show(NO_LABEL);
    for (const n of [600, 700, 800]) {
      core().down(core().rows().length - 1);
      until(() => core().rows().length >= n);
    }
    const all = [...core().rows()];
    show('label:Work');
    expect(all.filter((id) => !w.app.engine.row(id))).toEqual([]);
  });

  it('a read that ends at the newest part does not take the older ones for gone', () => {
    start();
    show('label:Work');
    const rows = [...core().rows()];
    w.app.runner.refresh();
    let least = rows.length;
    until(() => ((least = Math.min(least, core().rows().length)), w.gmail.address === 'inbox/p5'));
    until(() => ((least = Math.min(least, core().rows().length)), w.app.runner.idle()));
    expect([least, core().isPart(INBOX)]).toEqual([rows.length, true]);
  });

  it('an older one is drawn, and is archived as any other', () => {
    start();
    show('label:Work');
    const id = has('Work')[80]!;
    expect(w.app.engine.row(id)).toBeDefined();
    core().actOn([id], { type: 'archive' });
    until(() => w.app.runner.idle() && !w.gmail.box.get(id)!.inbox);
    expect([core().rows().includes(id), core().toCome()]).toEqual([false, 39]);
  });

  it('is never said to be clear, and is read on by itself once most of its newest part is dealt with', () => {
    start();
    core().show(NO_LABEL);
    core().clear({ type: 'archive' });
    until(() => core().rows(INBOX).length < 100, 200_000);
    expect(panel()).not.toContain('All clear');
    until(() => core().rows(INBOX).length >= 400, 400_000);
  });
});
