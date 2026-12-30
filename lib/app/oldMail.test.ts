/** The offer to archive the old mail of an inbox that was never cleared. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { INBOX, type Facts, type ThreadId } from '../core/types';
import { TODAY } from '../fakepage/search';
import { ACCOUNT, appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';
import { cameAt, LEAST, offerKey } from './oldMail';

vi.setConfig({ testTimeout: 60_000 });

const DAY_MS = 86_400_000;
/** A conversation whose first message came so many days ago. */
const at = (days: number, more = 0): ThreadId => 'thread-f:' + ((BigInt(TODAY - days * DAY_MS) << 20n) + BigInt(more));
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
    const box = card()!.querySelector('select')!;
    box.value = '90d';
    box.dispatchEvent(new (w.gmail.doc.defaultView as unknown as { Event: typeof Event }).Event('change'));
    expect(says()).toContain('Counting');
    until(() => says().includes('About 60 emails.'));
    press('Archive');
    until(() => says().includes('60 emails archived'));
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
