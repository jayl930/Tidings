/**
 * A tab that is loaded, and everything that can get lost while it reads the
 * inbox for the first time: a page that never comes or comes 20s late, an
 * address Gmail lets go by, a Refresh it does not take, its list drawn anew,
 * mail that comes in or leaves, a change or an email of the user's in the
 * middle, one of the last tab's, some seconds without a network, a tab that is
 * out of sight. All of it by chance, in the first half a minute.
 *
 * The one question is whether the whole inbox is in our list ASKED_MS after the
 * last of it. (Live 2026-12-27, round 26: a tab stayed at 104 rows of 287 for
 * more than two minutes, with nobody touching it. What had got lost was not
 * seen.) `standing` says so; the runs are in randomStart.test.ts.
 */
import { OWED_KEY } from '../app/owedNotes';
import { HOME, INBOX, labelView, type Facts, type ThreadId } from '../core/types';
import { rng } from '../sim/sched';
import { mail } from '../sim/world';
import { appWorld, type AppWorld } from './world';

/** So long after the last thing that got in the way the whole inbox is there. */
export const ASKED_MS = 60_000;
/** What gets in the way does so in this time from the start, ms. */
const MIDST_MS = 25_000;
/** A tab that is out of sight has its timers run once a second. */
const HIDDEN_MS = 1_000;

const t = (n: number): ThreadId => 'thread-f:' + n;

export interface Start {
  w: AppWorld;
  /** What got in the way, and when. */
  readonly story: string[];
  /** When the last of it was over. */
  over: number;
  /** The mail of the inbox that has no row in our list. */
  missing(): ThreadId[];
}

/** The timers of a tab that is out of sight are held back, as the browser does it. (What Gmail draws is heard of at once all the same.) */
export function holdsTimers(w: AppWorld, every = HIDDEN_MS): void {
  const { env } = w.gmail;
  const after = env.after.bind(env);
  env.after = (ms, fn) => {
    if (w.shown) return after(ms, fn);
    const at = w.sched.now + ms;
    return after(Math.ceil(at / every) * every - w.sched.now, fn);
  };
}

/** Gmail throws its list of the inbox away and draws it anew. */
function drawnAnew(w: AppWorld): void {
  const page = w.gmail as unknown as { home: { el: HTMLElement } | null; build(n: number): { el: HTMLElement }; show(what: 'home'): void };
  if (w.gmail.onShow !== 'home' || w.gmail.address !== 'inbox') return;
  page.home!.el.remove();
  page.home = page.build(1);
  page.show('home');
}

/** One start, run until ASKED_MS after the last thing that got in the way. */
export function randomStart(seed: number, watch: (w: AppWorld) => void = () => {}): Start {
  const dice = rng(seed * 7919 + 17);
  const chance = (p: number): boolean => dice() < p;
  const between = (a: number, b: number): number => Math.round(a + dice() * (b - a));
  const n = between(7, 15);
  const mails: Facts[] = Array.from({ length: n }, (_, i) => mail(t(n - i), (n - i) % 3 ? [] : ['Work'], { unread: chance(0.3) }));
  // (What the last tab had left to do, in the form of its note.)
  const owed = chance(0.2) ? [{ id: t(between(1, n)), op: { type: 'archive' } }].map((o) => ({ ...o, msg: Number(o.id.slice(9)).toString(16) })) : [];
  const divided = chance(0.15) ? ({ divided: 'tabs' } as const) : {};
  const w = appWorld(mails, { seed, page: 3, home: chance(0.6), split: chance(0.5), quirks: { bySelf: 0 }, stored: { [`${OWED_KEY}:u0`]: JSON.stringify(owed) }, ...divided });
  const { gmail, app, sched } = w;
  const start: Start = {
    w,
    story: owed.map(({ id }) => `the last tab has left ${id} to archive`).concat(divided.divided ? ['an inbox in tabs'] : []),
    over: 0,
    missing: () => {
      const rows = new Set(app.core.rows(INBOX));
      return [...gmail.box.values()].filter((f) => f.inbox && !rows.has(f.id) && mails.some((m) => m.id === f.id)).map((f) => f.id);
    },
  };
  const at = (ms: number, what: string, fn: () => void): void => {
    start.over = Math.max(start.over, ms);
    start.story.push(`${ms} ${what}`);
    sched.after(ms, fn);
  };
  const from = (): number => between(0, MIDST_MS);
  /** Something is not as it should be for a while. */
  const during = (what: string, most: number, on: () => void, off: () => void): void => {
    const begin = chance(0.4) ? 0 : from();
    at(begin, what, on);
    at(begin + between(500, most), `${what}: over`, off);
  };
  const some = (): ThreadId => t(between(1, n));
  const quirk = (k: 'stalls' | 'deaf' | 'refused', on: number) => () => void (gmail.quirks[k] = on);
  holdsTimers(w);
  watch(w);
  const ways: (() => void)[] = [
    () => during('no further page comes', 20_000, quirk('stalls', 1), quirk('stalls', 0)),
    () => {
      // (All that are asked for in that time.)
      const ms = between(3_000, 21_000);
      const begin = from();
      const end = begin + between(500, 20_000);
      at(begin, `pages come after ${ms}`, () => (gmail.pageAfter = () => ms));
      at(end, 'pages come as ever', () => (gmail.pageAfter = null));
      start.over = Math.max(start.over, end + ms);
    },
    () => {
      const begin = from();
      const ms = between(300, 6_000);
      at(begin, `Gmail lets addresses go by for ${ms}`, () => (gmail.deafUntil = sched.now + ms));
      start.over = Math.max(start.over, begin + ms);
    },
    () => during('Refresh is not taken', 15_000, quirk('deaf', 1), quirk('deaf', 0)),
    () => at(from(), 'the list is drawn anew', () => drawnAnew(w)),
    () => at(from(), 'new mail', () => gmail.arrive(mail(t(100 + between(1, 800))))),
    () => at(from(), 'mail leaves elsewhere', () => gmail.elsewhere(some(), { type: 'archive' })),
    () => at(from(), 'e on a row of ours', () => app.core.rows(INBOX).length && app.core.actOn([app.core.rows(INBOX)[0]!], { type: 'archive' })),
    () => at(from(), 'e on mail further down', () => app.core.rows(INBOX).length && app.core.actOn([app.core.rows(INBOX).at(-1)!], { type: 'archive' })),
    () => {
      const begin = from();
      at(begin, 'an email is opened', () => app.core.rows(INBOX).length && app.core.open(app.core.rows(INBOX)[0]!));
      at(begin + between(200, 6_000), 'and closed', () => app.core.close());
    },
    () => {
      const begin = from();
      at(begin, 'the user goes to Sent', () => gmail.visit('sent'));
      at(begin + between(200, 6_000), 'and back', () => gmail.visit('inbox'));
    },
    () => {
      const begin = from();
      const { doc } = gmail;
      for (let ms = 0; ms < 8_000; ms += 400) at(begin + ms, 'j', () => doc.body.dispatchEvent(new (doc.defaultView!.KeyboardEvent)('keydown', { key: 'j', code: 'KeyJ', bubbles: true, cancelable: true }) as unknown as Event));
    },
    () => at(from(), 'to a bundle', () => app.core.show(labelView('Work'))),
    () => at(from(), 'home', () => app.core.show(HOME)),
    () =>
      during('no network', 20_000, () => void Object.assign(gmail.quirks, { stalls: 1, deaf: 1, refused: 1 }), () => {
        Object.assign(gmail.quirks, { stalls: 0, deaf: 0, refused: 0 });
        w.wake();
      }),
    () => during('the tab is out of sight', 25_000, () => w.sight(false), () => w.sight(true)),
    () => at(0, 'the tab is out of sight, and stays so', () => w.sight(false)),
  ];
  for (let i = between(1, 5); i > 0; i--) ways[between(0, ways.length - 1)]!();
  sched.advance(start.over + ASKED_MS);
  return start;
}

/** What is wrong once that time is over. Null: all of the inbox is there, and it is known to be. */
export function standing({ w, missing }: Start): string | null {
  const { core } = w.app;
  const out = missing();
  if (out.length) return `${out.length} of the inbox have no row: ${out.join()}`;
  if (!core.readThrough || core.inboxShort()) return 'it is not known to be all';
  return null;
}
