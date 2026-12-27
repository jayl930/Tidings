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
import { mail } from '../sim/world';
import { KEY } from '../widgets/panel';
import { gmailLongId } from './page';
import { screenSight } from './screenRules';
import { type } from './userHand';
import { pageStarted, type PageWorld } from './world';

const t = (n: number): ThreadId => 'thread-f:' + n;
const AN_EMAIL = /^(inbox|all)\/(?!p\d+$)/;

let w: PageWorld;
afterEach(() => w.dispose());

/** What the user does: they go to something of Gmail's by its menu, or press the browser's Back, or Escape, or click a bundle in the panel, or open the email in our list. */
type Way = 'Sent' | 'Starred' | 'a search' | 'a label' | 'Inbox' | 'Back' | 'Escape' | 'the bundle' | 'Home' | 'open';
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
    if (up() === null && !AN_EMAIL.test(gmail.address)) closed = true;
    else if (closed && up() !== null) wrong(`${up()} is up again`);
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
      else if (way === 'Back') back();
      else if (way === 'Escape') type(gmail.doc.body, 'Escape');
      else if (way === 'open') engine.atHome() && up() === null && core.open(its);
      else click(way === 'Home' ? 'home' : 'label:Work');
      sched.advance(0);
      look();
    },
    /** All has come to rest: what is up is what Gmail's address names. */
    rests(): void {
      u.pass(4000, 20);
      const named = AN_EMAIL.test(gmail.address);
      if (named !== (up() !== null) || (named && (up() !== its || gmail.opened !== its))) wrong(`at rest Gmail is at ${gmail.address}, and the user on ${up()}`);
    },
  };
  function back(): void {
    if (gmail.step === 0) return;
    gmail.browserBack();
    // (By the browser's Back the user has gone to that email, as by its Forward: the page made for tests knows it of that alone.)
    if (gmail.address === 'all/' + gmailLongId(its)) gmail.wanted = its;
  }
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
