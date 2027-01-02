/** The offer to archive the old mail of an inbox that was never cleared. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { INBOX, searchOf, type Facts, type ThreadId } from '../core/types';
import { TODAY } from '../fakepage/search';
import { ACCOUNT, appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';
import { AGAIN_MS, cameAt, LEAST, offerKey } from './oldMail';

vi.setConfig({ testTimeout: 60_000 });

const DAY_MS = 86_400_000;
/** A conversation whose first message came so many days ago. */
const at = (days: number, more = 0): ThreadId => 'thread-f:' + ((BigInt(TODAY - days * DAY_MS) << 20n) + BigInt(more));
/** So many more milliseconds, as a message number counts them. */
const later = (ms: number): number => ms * 2 ** 20;
const RECENT = Array.from({ length: 20 }, (_, i) => mail(at(1, 99 - i), ['Few']));
const olds = (n: number, change: (i: number) => Partial<Facts> = () => ({})): Facts[] => Array.from({ length: n }, (_, i) => ({ ...mail(at(40 + i / 10), i % 2 ? ['Work'] : [], { unread: false }), ...change(i) }));

let w: AppWorld;
afterEach(() => w?.dispose());
const until = (so: () => boolean, most = 900_000): void => {
  const from = w.sched.now;
  while (!so()) {
    if (w.sched.now - from > most) throw new Error('that never came to be');
    w.sched.advance(20);
  }
};
const card = (): HTMLElement | null => w.gmail.doc.getElementById('tidings-panel')!.shadowRoot!.querySelector('.old');
const says = (): string => card()?.textContent ?? '';
const press = (name: string): void => [...card()!.querySelectorAll('button')].find((b) => b.textContent === name)!.click();
const inbox = (): ThreadId[] => [...w.gmail.box.values()].filter((f) => f.inbox).map((f) => f.id);
const start = (mails: readonly Facts[], o: AppWorldOptions = {}): void => {
  w = appWorld(mails, { page: 50, quirks: { bySelf: 0 }, offer: {}, ...o });
};
const offered = (): void => until(() => says().includes('About'));
const choose = (age: string): void => {
  const box = card()!.querySelector('select')!;
  box.value = age;
  box.dispatchEvent(new (w.gmail.doc.defaultView as unknown as { Event: typeof Event }).Event('change'));
};
/** The searches Gmail is sent to while `does` comes to its end. (One that had to wait, as the inbox was to be read again first, counts once.) */
const searches = (does: () => void): string[] => {
  const seen: string[] = [];
  const { env } = w.gmail;
  const { go } = env;
  env.go = (hash, ...more) => (hash.startsWith('search/') && seen.push(decodeURIComponent(hash.slice(7))), go(hash, ...more));
  does();
  env.go = go;
  return [...new Set(seen)];
};
const answered = (): unknown => w.kept.written.some(([key]) => key === offerKey(ACCOUNT));

describe('the offer to archive old mail', () => {
  it('a message number says when it came', () => {
    expect(cameAt((BigInt(TODAY) << 20n).toString(16))).toBe(TODAY);
  });

  it('is made with their number, and what is old is archived page by page, all else stays', () => {
    const old = olds(180, (i) => ({ starred: i % 60 === 0 }));
    start([...RECENT, ...old]);
    // (An old one with a new reply: Gmail's search finds it all the same.)
    const alive = old[70]!.id;
    w.gmail.bump(alive);
    offered();
    expect(says()).toContain('About 180 emails.');
    press('Archive');
    until(() => says().includes('archived'));
    const stay = [...RECENT, ...old.filter((f) => f.starred || f.id === alive)].map((f) => f.id);
    expect(inbox().sort()).toEqual(stay.sort());
    expect(says()).toContain('176 emails archived');
    until(() => w.app.runner.idle());
    expect([...w.app.core.rows(INBOX)].sort()).toEqual(stay.sort());
    expect(answered()).toBe(true);
  });

  it('Undo puts back exactly those', () => {
    const old = olds(130);
    const before = mail(at(45, 7), ['Work'], { inbox: false });
    start([...RECENT, ...old, before]);
    offered();
    press('Archive');
    until(() => says().includes('130 emails archived'));
    press('Undo');
    until(() => says().includes('back in the inbox'));
    expect(says()).toContain('130 emails back');
    expect(inbox().sort()).toEqual([...RECENT, ...old].map((f) => f.id).sort());
  });

  it('Undo takes as long as there is mail to put back, however much else is archived', () => {
    const before = Array.from({ length: 1500 }, (_, i) => mail(at(31 + i / 200, 5), ['Few'], { inbox: false }));
    start([...RECENT, ...before, ...olds(60).map((f, i) => ({ ...f, id: at(400 + i) }))]);
    offered();
    press('Archive');
    until(() => says().includes('60 emails archived'));
    const seen = searches(() => {
      press('Undo');
      until(() => says().includes('60 emails back in the inbox'));
    });
    expect(seen.map((s) => s.match(/after:/g)!.length)).toEqual([40, 20]);
    expect(Math.max(...seen.map((s) => s.length))).toBeLessThan(1500);
    expect(inbox().length).toBe(80);
  });

  it('and finds also what Gmail has under another time than its number says: the last of it by going through all old mail', () => {
    for (const other of [1, 60]) {
      const old = olds(60);
      start([...RECENT, ...old]);
      // (A later message in it, which the searches of this page do not go by.)
      for (const f of old.slice(0, other)) (w.gmail as unknown as { more: Map<ThreadId, number> }).more.set(f.id, later(5 * DAY_MS));
      offered();
      press('Archive');
      until(() => says().includes('60 emails archived'));
      const seen = searches(() => {
        press('Undo');
        until(() => says().includes('60 emails back in the inbox'));
      });
      expect(seen.map((s) => s.replace(/^\{.*\}$/, 'some'))).toEqual(other === 1 ? ['some', 'some', 'older_than:30d'] : ['some', 'older_than:30d', 'older_than:30d/p2']);
      expect(inbox().length).toBe(80);
      if (other === 1) w.dispose();
    }
  });

  it('a search that does not know of it yet takes nothing back, neither of the archiving nor of the Undo', () => {
    const old = olds(60);
    start([...RECENT, ...old]);
    offered();
    press('Archive');
    until(() => says().includes('60 emails archived') && w.app.runner.idle());
    const { core } = w.app;
    const late = (f: Facts): void => core.loaded(searchOf('is:starred OR in:inbox'), core.mail.tick(), [f], false, true);
    late(old[3]!);
    expect(core.rows(INBOX).length).toBe(20);
    press('Undo');
    until(() => says().includes('60 emails back in the inbox') && w.app.runner.idle());
    late({ ...old[3]!, inbox: false });
    expect(core.rows(INBOX).length).toBe(80);
  });

  it('Stop ends it, and says that there are others', () => {
    start([...RECENT, ...olds(300)]);
    offered();
    press('Archive');
    until(() => /^Archiving old mail(50|100) of/.test(says()));
    press('Stop');
    until(() => says().includes('archived'));
    const left = inbox().length;
    expect(left).toBeGreaterThan(100);
    w.sched.advance(30_000);
    expect([inbox().length, says()]).toEqual([left, expect.stringContaining('still in your inbox')]);
  });

  it('what the user does goes first, and it rests while an email is open', () => {
    const old = olds(300);
    start([...RECENT, ...old]);
    offered();
    press('Archive');
    until(() => says().includes('50 of'));
    const { core } = w.app;
    core.show(INBOX);
    // (Gmail has only just set out for the next page.)
    until(() => !w.gmail.address.startsWith('search/'));
    until(() => w.gmail.address.startsWith('search/'));
    const n = inbox().length;
    core.open(RECENT[0]!.id);
    until(() => w.app.engine.showing() === RECENT[0]!.id, 4_000);
    until(() => says().includes('no email is open'));
    w.sched.advance(20_000);
    expect(inbox().length).toBe(n);
    core.close();
    until(() => says().includes('emails archived'));
    expect(says()).toContain('300 emails archived');
    // (z is about what the user did, and never about this.)
    core.undo();
    w.sched.advance(10_000);
    expect(inbox().length).toBe(RECENT.length);
  });

  it('goes on in the very step in which Gmail has nothing else to do, and no clock runs while an email is open', () => {
    start([...RECENT, ...olds(300)]);
    offered();
    press('Archive');
    until(() => says().includes('50 of'));
    const { core, runner, engine } = w.app;
    core.open(RECENT[0]!.id);
    until(() => engine.showing() === RECENT[0]!.id && runner.idle(), 10_000);
    w.sched.advance(5_000);
    expect(says()).toContain('no email is open');
    const { goThrough, idle } = runner;
    let [free, went]: (number | null)[] = [null, null];
    runner.idle = () => {
      const is = idle.call(runner);
      if (is && core.view.open === null) free ??= w.sched.now;
      return is;
    };
    runner.goThrough = (...of) => ((went ??= w.sched.now), goThrough.apply(runner, of));
    // (Nothing looks again by the clock: an email can be open for hours.)
    const clocks: number[] = [];
    const { after } = w.gmail.env;
    w.gmail.env.after = (ms, fn) => (clocks.push(ms), after(ms, fn));
    w.sched.advance(60_000);
    expect(clocks.filter((ms) => ms === AGAIN_MS)).toEqual([]);
    core.close();
    until(() => went !== null, 10_000);
    expect(went).toBe(free);
  });

  it('what Gmail lets go by without a word is found again and archived', () => {
    start([...RECENT, ...olds(120)]);
    offered();
    press('Archive');
    until(() => says().includes('50 of'));
    // (Brought back as if Gmail had never made it.)
    const [one] = olds(120).filter((f) => !w.gmail.box.get(f.id)!.inbox);
    const [cmd] = (w.app.runner as unknown as { pages: Map<number, unknown> }).pages.keys();
    expect(cmd).toBeDefined();
    w.app.runner.handle({ type: 'silent', cmd: cmd! });
    w.gmail.elsewhere(one!.id, { type: 'inbox', from: 'archive' });
    until(() => says().includes('120 emails archived'));
    expect(inbox().length).toBe(RECENT.length);
  });

  it('the label rules go first, and nothing is archived where they come to nothing', async () => {
    let done: (ok: boolean) => void = () => {};
    const rules = vi.fn(() => new Promise<boolean>((r) => (done = r)));
    start([...RECENT, ...olds(80)], { offer: { rules } });
    offered();
    press('Archive');
    w.sched.advance(10_000);
    expect([says(), inbox().length]).toEqual([expect.stringContaining('Applying your label rules'), 100]);
    done(false);
    await new Promise((r) => setTimeout(r));
    expect(says()).toContain('Not all of your label rules');
    card()!.querySelector('input')!.click();
    press('Archive');
    done(true);
    await new Promise((r) => setTimeout(r));
    until(() => says().includes('80 emails archived'));
    expect(says()).toContain('Your label rules were applied first.');
    expect(rules).toHaveBeenCalledTimes(2);
  });

  it('another age has another number', () => {
    start([...RECENT, ...olds(100, () => ({})), ...Array.from({ length: 60 }, (_, i) => mail(at(120 + i)))]);
    offered();
    choose('90d');
    expect(says()).toContain('Counting');
    until(() => says().includes('About 60 emails.'));
    press('Archive');
    until(() => says().includes('60 emails archived'));
  });

  it('what is pressed while it is being counted holds: "Archive" goes on after that, and "Not now" ends it', () => {
    const begin = (): void => {
      start([...RECENT, ...Array.from({ length: 60 }, (_, i) => mail(at(120 + i)))]);
      offered();
      choose('90d');
    };
    begin();
    until(() => w.gmail.address.startsWith('search/'));
    press('Archive');
    until(() => says().includes('60 emails archived'));
    for (const counts of [false, true]) {
      w.dispose();
      begin();
      if (counts) until(() => w.gmail.address.startsWith('search/'));
      press('Not now');
      w.sched.advance(60_000);
      expect([card(), answered(), inbox().length], `with Gmail: ${counts}`).toEqual([null, true, 80]);
    }
  });

  it('where the label rules come to nothing before it was counted, it is counted then', async () => {
    start([...RECENT, ...olds(80)], { offer: { rules: () => Promise.resolve(false) } });
    offered();
    choose('30d');
    press('Archive');
    await new Promise((r) => setTimeout(r));
    expect(says()).toContain('Counting');
    until(() => says().includes('About 80 emails.'));
    expect(says()).toContain('Not all of your label rules');
  });

  it('is over in every tab once it was answered in one, but for a tab that is in the middle of it', () => {
    start([...RECENT, ...olds(130)]);
    const one = w;
    offered();
    const [two, three] = [0, 0].map(() => {
      w = appWorld([], { page: 50, quirks: { bySelf: 0 }, offer: {}, beside: one });
      offered();
      return w;
    }) as [AppWorld, AppWorld];
    w = two;
    press('Archive');
    until(() => says().includes('50 of'));
    w = three;
    press('Not now');
    w.sched.advance(1_000);
    w = one;
    expect(card()).toBeNull();
    w = two;
    until(() => says().includes('130 emails archived'));
    two.dispose();
    three.dispose();
    w = one;
  });

  it('is not made for a few, nor once it was answered', () => {
    start([...RECENT, ...olds(LEAST - 10)]);
    w.sched.advance(60_000);
    expect([card(), answered()]).toEqual([null, true]);
    w.dispose();
    start([...RECENT, ...olds(100)]);
    offered();
    press('Not now');
    expect([card(), answered()]).toEqual([null, true]);
  });
});
