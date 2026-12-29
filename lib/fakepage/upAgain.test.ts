/**
 * An email the user has closed stays closed: from an email that is up they go to a
 * view of Gmail's own and back again, within a second or so, by every way there is,
 * and Gmail has whatever it was sent on from up all the same some time later
 * (`comesLate`; lib/engine/strays.ts has the facts).
 *
 * What holds at every look, whatever they do: from the moment no email is up for
 * them, and Gmail's address names none, none comes up until they do the next thing;
 * and Gmail's column is in sight with an email in it or as Gmail's own
 * (`screenSight`). At rest the email is up where Gmail's address names it, and
 * nowhere else. With TIDINGS_SAY=1 a scene that fails says all that was on show.
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { ThreadId } from '../core/types';
import { PANEL_ID, STAGE } from '../engine/column';
import { rng } from '../sim/sched';
import { mail } from '../sim/world';
import { KEY } from '../widgets/panel';
import { screenSight } from './screenRules';
import { type } from './userHand';
import { pageStarted, type PageWorld } from './world';

const t = (n: number): ThreadId => 'thread-f:' + n;
const AN_EMAIL = /^(inbox|all)\/(?!p\d+$)/;

let w: PageWorld;
afterEach(() => w.dispose());

/** What the user does: they go to something of Gmail's by its menu, or press the browser's Back, or Escape, or click a bundle in the panel, or open the email in our list. */
type Way = 'Sent' | 'Starred' | 'a search' | 'a label' | 'Inbox' | 'Back' | 'Escape' | 'the bundle' | 'Home' | 'open';
const AWAY: readonly Way[] = ['Sent', 'Starred', 'a search', 'a label'];
/** After these they want no email, also where one was on its way to them. */
const NO_EMAIL: readonly Way[] = ['Inbox', 'Escape', 'the bundle', 'Home'];
const PLACES: Partial<Record<Way, string>> = { Sent: 'sent', Starred: 'starred', 'a search': 'search/tea', 'a label': 'label/Work', Inbox: 'inbox' };

/** A user with an email up beside the list of Work. `far`: one that is not in the inbox, which Gmail has under '#all'. */
function reads(o: { seed: number; far: boolean; ahead?: boolean; late?: number }) {
  w = pageStarted(
    [4, 3, 2, 1].map((n) => mail(t(n), n % 2 ? ['Work'] : [], { inbox: n !== 3 })),
    { seed: o.seed, screen: true, split: true, standsAhead: !!o.ahead, quirks: { bySelf: 0, comesLate: o.late ?? 1 } },
  );
  const { core, engine, gmail, sched } = w;
  const its = t(o.far ? 3 : 1);
  const said: string[] = [];
  /** No email is up for them, nor on its way, since they did the last thing. */
  let closed = false;
  const up = (): ThreadId | null => core.view.open ?? core.view.guest;
  const wrong = (what: string): never => {
    throw new Error([what, ...(process.env.TIDINGS_SAY ? said : [])].join('\n'));
  };
  const look = (): void => {
    const now = `${gmail.address}: Gmail has ${gmail.opened}, the user is on ${up()}, ${gmail.doc.documentElement.getAttribute(STAGE)}`;
    if (!said.at(-1)?.endsWith(now)) said.push(`${sched.now} ${now}`);
    try {
      screenSight(w);
    } catch (e) {
      wrong((e as Error).message);
    }
    if (closed && up() !== null) wrong(`${up()} is up again`);
    if (up() === null && !AN_EMAIL.test(gmail.address)) closed = true;
  };
  const u = {
    up,
    pass(ms: number, by = 5): void {
      for (let i = 0; i < ms; i += by) {
        sched.advance(by);
        look();
      }
    },
    does(way: Way): void {
      closed = false;
      said.push(way);
      const to = PLACES[way];
      if (to) gmail.visit(to);
      else if (way === 'Back') gmail.step && gmail.browserBack();
      else if (way === 'Escape') type(gmail.doc.body, 'Escape');
      else if (way === 'open') engine.atHome() && up() === null && core.open(its);
      else click(way === 'Home' ? 'home' : 'label:Work');
      sched.advance(0);
      if (NO_EMAIL.includes(way)) closed = true;
      look();
    },
    /** All has come to rest: what is up is what Gmail's address names. */
    rests(): void {
      u.pass(4000, 20);
      const named = AN_EMAIL.test(gmail.address);
      // (With a view of Gmail's own on show no email is: one asked for before that is kept for the browser's Back to it.)
      const on = engine.atHome() ? up() : null;
      if (named !== (on !== null) || (named && (on !== its || gmail.opened !== its))) wrong(`at rest Gmail is at ${gmail.address}, and the user on ${on}`);
    },
  };
  function click(bundle: string): void {
    const { doc } = gmail;
    const row = [...doc.getElementById(PANEL_ID)!.shadowRoot!.querySelectorAll(`[${KEY}]`)].find((r) => r.getAttribute(KEY) === bundle)!;
    row.dispatchEvent(new doc.defaultView!.MouseEvent('click', { bubbles: true, cancelable: true }) as unknown as Event);
  }
  core.show(o.far ? 'all:Work' : 'label:Work', 'list');
  sched.advance(4000);
  core.open(its);
  u.pass(3000, 20);
  expect([gmail.opened, up()]).toEqual([its, its]);
  return u;
}

/** What they do, and how long they wait after it, ms. */
const SCENES: [string, (Way | number)[]][] = [
  // (Random use, "20,paged,backs".)
  ["to Gmail's Sent and back before that is there, and on to the list", ['Sent', 80, 'Back', 60, 'Back']],
  ['to it and away again, twice, and to the list before it is up', ['Starred', 400, 'Back', 90, 'Starred', 90, 'Back', 250, 'Back']],
  ['to it and away again, twice, and to the list once it is up', ['Starred', 400, 'Back', 90, 'Starred', 90, 'Back', 700, 'Back']],
  ["back to it, to the list, and on to a label of Gmail's", ['Starred', 400, 'Back', 60, 'Back', 60, 'a label']],
  // (Back again, and before it is up they want something else: lib/engine/gmailPort.ts, `toEmail`.)
  ['back to it, and Escape', ['Starred', 400, 'Back', 90, 'Escape']],
  ['back to it, and a bundle', ['Starred', 400, 'Back', 90, 'the bundle']],
  ['back to it, and Home', ['Starred', 400, 'Back', 90, 'Home']],
  // (Opened again while Gmail has it on show still: Gmail loads it once more, and that comes late.)
  ["to Gmail's Inbox, opened again at once, and to its Inbox", ['Inbox', 80, 'open', 150, 'Inbox']],
  ["to the list by the browser's Back, opened again at once, and back", ['Back', 80, 'open', 150, 'Back']],
];

describe('an email the user has closed stays closed, also where Gmail has it up late', () => {
  it.each(SCENES)('%s', (_, ways) => {
    for (let seed = 1; seed <= 8; seed++) {
      const u = reads({ seed, far: true });
      for (const what of ways) typeof what === 'number' ? u.pass(what) : u.does(what);
      u.rests();
      expect([u.up(), w.gmail.address], `seed ${seed}`).toEqual([null, PLACES[ways.at(-1) as Way] ?? 'inbox']);
      w.dispose();
    }
  });
});

/** So many walks, and more by hand: TIDINGS_WALKS=300. */
const WALKS = Number(process.env.TIDINGS_WALKS ?? 40);

/**
 * What they do in a walk: from the email on, each thing 40 to 1500 ms after the one before, and mostly soon. From a view of
 * Gmail's own they often go back, and then often want something else before the email is up.
 */
function walk(seed: number): (Way | number)[] {
  const dice = rng(seed);
  const one = (of: readonly Way[]): Way => of[Math.floor(dice() * of.length)]!;
  const any: Way[] = ['Back', ...NO_EMAIL, ...AWAY, 'open', 'open'];
  const ways: Way[] = [];
  for (let n = 4 + Math.floor(dice() * 7); n > 0; n--) {
    const last = ways.at(-1);
    const often = dice() < 0.6;
    ways.push(often && AWAY.includes(last!) ? 'Back' : often && last === 'Back' ? one(NO_EMAIL) : one(any));
  }
  return ways.flatMap((way) => [way, Math.round(40 + 1460 * dice() ** 2)]);
}

it(`at random: ${WALKS} walks to and from an email`, () => {
  const wrong: string[] = [];
  for (let seed = 1; seed <= WALKS; seed++) {
    const ways = walk(seed);
    try {
      const u = reads({ seed, far: seed % 2 === 0, ahead: seed % 4 > 1, late: seed % 3 ? 1 : 0 });
      for (const what of ways) typeof what === 'number' ? u.pass(what, 10) : u.does(what);
      u.rests();
    } catch (e) {
      wrong.push(`walk ${seed} (${ways.join(', ')}): ${(e as Error).message}`);
    } finally {
      w.dispose();
    }
  }
  expect(wrong).toEqual([]);
});
