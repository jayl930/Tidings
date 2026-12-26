/**
 * A tab with the whole of the new structure on it, looked at every ms: which
 * emails the user saw, which Gmail had up behind them, and which stages the
 * screen went through. For the scenes about Gmail being somewhere nobody of
 * the user's asked for (lib/engine/strays.ts).
 *
 * What holds at every look, until the user goes to a view of Gmail's own
 * (`gone`): an email Gmail has up that they are not at is behind our own
 * screen, and the page is told so.
 */
import type { ThreadId } from '../core/types';
import { STAGE } from '../engine/column';
import { emailIn, mainView } from '../engine/dom';
import { mail } from '../sim/world';
import { gmailLongId } from './page';
import { type } from './userHand';
import { appWorld, type AppWorld, type AppWorldOptions } from './world';

export const t = (n: number): ThreadId => 'thread-f:' + n;
export const num = (id: ThreadId | null): string => id?.slice(9) ?? '-';
const worlds: AppWorld[] = [];
const over = (): void => worlds.splice(0).forEach((w) => w.dispose());
/** After each test. (The test runner hears of its own worker only between two turns of the event loop, and gives it a minute: these files take longer than that on GitHub's machines.) */
export const letGo = (): Promise<void> => (over(), new Promise((done) => setImmediate(done)));

/** Nine unread emails, four on a page, at rest on our list. Whatever Gmail is sent on from comes up all the same (`late`: how often). */
export function watchedTab(seed: number, late = 1, o: AppWorldOptions = {}) {
  over();
  const w = appWorld([9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => mail(t(n))), { split: true, page: 4, seed, ...o, quirks: { bySelf: 0, comesLate: late, ...o.quirks } });
  worlds.push(w);
  const { gmail, app } = w;
  const { doc } = gmail;
  w.sched.advance(12_000);
  /** What was on show since the last call: the emails the user saw, those Gmail had up, and the stages. */
  let [saw, had, stages] = [new Set<string>(), new Set<string>(), new Set<string>()];
  const s = {
    /** The user goes to a view of Gmail's own, or is about to be at one: what was up shows until that is in, as in Gmail itself. */
    gone: false,
    w,
    gmail,
    core: app.core,
    doc,
    key(...keys: string[]): void {
      type(doc.body, ...keys);
    },
    /** The cursor comes to this one, a row at a time, at the pace of a person. */
    to(n: number): void {
      while (num(app.core.view.cursor) !== String(n)) {
        s.key('j');
        w.sched.advance(300);
      }
    },
    /** Enter on this one, and Gmail is on its way there. */
    sentTo(n: number): void {
      s.key('Enter');
      s.until(() => s.at(n));
      s.pass(20);
    },
    /** The email in Gmail's view. */
    up: (): string => num(emailIn(mainView(doc)!)),
    pass(ms: number, each: () => void = () => {}): void {
      const by = ms > 100 ? 4 : 1;
      for (let i = 0; i < ms; i += by) {
        w.sched.advance(by);
        stages.add(doc.documentElement.getAttribute(STAGE)!);
        const [up, shows] = [s.up(), num(app.engine.showing())];
        if (up !== '-') had.add(up);
        if (shows !== '-') saw.add(shows);
        // (An email Gmail has up and the user is not at: our own screen stands, and the page is told.)
        if (up !== '-' && up !== shows && !s.gone) if (!app.engine.atHome() || shows !== '-') throw new Error(`Gmail has ${up} up, and the user is not at it: ${app.engine.atHome() ? `${shows} shows` : 'our screen gives way'}`);
        each();
      }
    },
    until(is: () => boolean): number {
      let ms = 0;
      while (!is()) {
        if (++ms > 20_000) throw new Error('it never came to that');
        s.pass(1);
      }
      return ms;
    },
    seen(): { saw: string; had: string; native: boolean } {
      const is = { saw: [...saw].join(' '), had: [...had].join(' '), native: stages.has('native') };
      [saw, had, stages] = [new Set(), new Set(), new Set()];
      return is;
    },
    at: (n: number, under = 'inbox'): boolean => gmail.address === `${under}/${gmailLongId(t(n))}`,
    unread: (n: number): boolean[] => [app.core.mail.believed(t(n))!.unread, gmail.box.get(t(n))!.unread],
  };
  return s;
}
