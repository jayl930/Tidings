/**
 * Random use of the browser's Back (random.test.ts, by name: ",backs"). In the
 * ordinary runs it is pressed about once in thirty, and never with an email up:
 * the seeds that have a name go their way by the dice of those, so this is a kind
 * of run of its own. Here it is pressed time and again, most of all with an email
 * up, and while Gmail is away from that email for something else (a trip: the head
 * of lib/core/runner.ts).
 *
 * What has to be true then (lib/app/steps.ts):
 * - An email that was up is not any more, from that moment on, and does not come
 *   back by itself. The user looks at what is there for a moment, half of the times.
 * - Back leads to the list it was opened from, or to whatever of Gmail's own it was
 *   opened from. One they went to by its address was opened from no list: with no row
 *   on the screen they were on it is up over the whole inbox (`takeIn` in
 *   lib/core/core.ts), and Back leads to that screen (seed 5: from Home). So it does
 *   where a view of Gmail's own is on show all the time, whatever our screen would
 *   have by then (seed 15: Sent, gone to from Home).
 * Whether what Back would show is something of the user's is looked at all along
 * (`backs` in random.test.ts), as is what becomes of the changes.
 */
import { bundleOf, INBOX, wideOf, type ThreadId, type ViewKey } from '../core/types';
import type { TestPage } from './testPage';
import type { PageWorld } from './world';

/** How often Back was pressed in all the runs so far: with an email up, during a trip, and from a list. */
export const pressedBack = { email: 0, trip: 0, list: 0 };

/** How likely it is at a time when they could press anything. */
const OFTEN = { trip: 1, email: 0.12, list: 0.04 };
/** A trip that goes on for so long at the most is met somewhere in it, ms. */
const TRIP_MS = 1200;
/** So long they look at what is there, in so many steps, ms. */
const LOOKS = { ms: 900, step: 30 };

/**
 * The screen that was on show on each step of the tab's history as they were last on it with no email up, by what the step is known by.
 * For the step of an email: the one that was up over (seed 3, ",paged,backs": back to it from Gmail's Starred, with our screen on another list since).
 */
const shown = new WeakMap<PageWorld, Map<string, ViewKey>>();
function lookAt(w: PageWorld): Map<string, ViewKey> {
  const known = shown.get(w) ?? new Map<string, ViewKey>();
  shown.set(w, known);
  const { key, open, guest } = w.core.view;
  const at = (w.gmail as TestPage).tab.steps.at()!;
  const up = open !== null && w.runner.showing() === open && !known.has(at);
  if (w.engine.atHome() && ((open === null && guest === null) || up)) known.set(at, key);
  return known;
}

/**
 * The step the tab is on is one the user made: by a link to an email, or its address. (Not what its address says at the
 * moment: on from that email to the next one Gmail can be at its list for 0.2s, over the same step: seed 5, ",calm,backs".)
 */
function byAddress({ tab, step, history }: TestPage): boolean {
  return !history[step]!.ours && !tab.holds(step) && /^(inbox|all)\/(?!p\d+$)/.test(tab.madeFor(step) ?? '');
}

/** What that screen is by now: all mail of a label is its bundle again once the label is not pinned any more, for there is no "View all" then (seed 2888). */
const byNow = ({ core }: PageWorld, key: ViewKey): ViewKey => (wideOf(key) !== null && !core.bundles().some((b) => b.key === bundleOf(key) && b.pinned) ? bundleOf(key) : key);

/** The user presses the browser's Back, or not. Says what came of it. (Asked before each thing they do: what is on show then is what they were on.) */
export function pressBack(w: PageWorld, dice: () => number): string | undefined {
  const page = w.gmail as TestPage;
  const { core, sched, runner } = w;
  const { key, open, guest } = core.view;
  const up = open ?? guest;
  const known = lookAt(w);
  const how = up === null ? 'list' : runner.away ? 'trip' : 'email';
  const roll = dice();
  // (On the first step it leaves the page.)
  if (page.step === 0 || roll >= OFTEN[how]) return undefined;
  pressedBack[how]++;
  const from = page.address;
  const theirs = !w.engine.atHome() || (key === INBOX && byAddress(page));
  const came = theirs ? known.get(page.tab.steps.below()!) : undefined;
  const list = came === undefined ? key : byNow(w, came);
  // (Asked for with a view of Gmail's own on show, that email was never up. Back leads out of that view, to whatever is on
  // the step below, and so to an email they had gone to it from: that can be this one, seed 52.)
  const never = !w.engine.atHome() && runner.showing() !== up;
  page.browserBack();
  sched.advance(0);
  const said = `the browser's Back, ${{ list: 'from the list', trip: `with Gmail away from ${up}`, email: `from ${up}` }[how]} (${from}), to ${w.engine.atHome() ? core.view.key : page.address}`;
  if (up === null) return said;
  const was = never ? null : up;
  closed(w, was, list, said);
  if (dice() < 0.5) {
    for (let ms = 0; ms < LOOKS.ms; ms += LOOKS.step) {
      sched.advance(LOOKS.step);
      closed(w, was, list, said);
    }
  }
  return said;
}

/**
 * The same in the middle of a trip, half of the times. The page hears nothing of the browser's own button, so the user
 * touches nothing by it: the trip goes on until Back tells of itself. When it is, the clock says.
 */
export function backInTrip(w: PageWorld, did: (what: string) => void): void {
  const { sched, runner } = w;
  if (sched.now % 2 || !runner.away) return;
  sched.after(((sched.now * 7919) % 997) * (TRIP_MS / 997), () => {
    const said = runner.away ? pressBack(w, () => 0.9) : undefined;
    if (said !== undefined) did(said);
  });
}

/** `was`: the email that was up. Null: none was, whatever they had asked for. */
function closed({ core, engine }: PageWorld, was: ThreadId | null, list: string, said: string): void {
  const { key, open, guest } = core.view;
  if (was !== null && (open === was || guest === was)) throw new Error(`the email is still up, or up again, after ${said}`);
  // (The step below can be that of another email, one they had gone to by its address.)
  if (engine.atHome() && (open ?? guest) === null && key !== list) throw new Error(`it was opened from ${list}, and our screen is on ${key} after ${said}`);
}
