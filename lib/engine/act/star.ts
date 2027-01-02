/**
 * The star of a conversation, put on and taken off: in its row of the list
 * on show, or in Gmail's reader while the email is up there. How a star
 * comes off is known here and nowhere else (`takeOff`, `inReader`).
 *
 * What it goes by, looked up on real Gmail (2026-12-23, 2026-12-24,
 * 2026-12-26):
 * - One click on the star of a row puts the yellow star on, and the row
 *   says so 24 to 90ms later. Gmail gives no notice for a star, and so no
 *   Undo: z sets it back the same way.
 * - One more press takes it off, of whatever kind it is, where the last press
 *   on it is some 2s ago. Sooner than that it goes on to the next kind of
 *   star, where the user has set Gmail to use several, and after the last kind
 *   to none. A click on the star and Gmail's own key for it, s, are the same in
 *   that. How it is pressed until there is none is told in turns.ts.
 * - The key is about the row Gmail's cursor is on, and nothing else: whichever
 *   rows are ticked, it is none of theirs. A row gets that cursor as its box is
 *   ticked, and keeps it as the box is unticked again. So the tick is only for
 *   the cursor, and is gone before the key.
 * - Gmail's keys are turned off unless the user turned them on in its
 *   settings. A key does nothing then, and Gmail shows no cursor.
 *
 * So a star comes off by the key, and by a click where the key is of no use: at
 * once where that is known, and else once the key had its time.
 * Mostly that is one press. Where a click only brought the next kind the star is
 * not clicked through all of them: "Remove star" in the menu under More takes
 * it off whatever it is (starMenu.ts). Only where that is not to be had the clicks
 * go on.
 *
 * In Gmail's reader (2026-12-24, 2026-12-26): s puts a star on the email that
 * is up, or takes it off. The star in the head of the message changes at once,
 * the conversation's row, out of sight, 0.18s later. Each message has a star of
 * its own there, and the conversation has one as long as any of them has.
 * Not known yet: which message of several s is about, and what a click on a
 * star in a head does (taken to be the same as on a row's).
 *
 * After its own Undo Gmail builds the email that is up anew, and for a frame or
 * more there is no message in it (fakepage/rebuilt.ts has what was measured).
 * There is no star for the key to be about then, and none to be seen: a change
 * to it waits until the messages are back (`bare`).
 */
import type { ThreadId } from '../../core/types';
import { cursorRow, headStars, isOn, readRows, starOf, systemNames, type Row } from '../dom';
import { pressKey, tap } from '../press';
import { removeStar } from './starMenu';
import { clickOff, faceOf, Turns } from './turns';
import { later, notInReader, refused, type Act, type Tools, type Way } from './way';

/** How long Gmail gets to bring its cursor to a row that was ticked (0.05s), before its keys are taken to be turned off. */
export const CURSOR_MS = 300;
/** How long Gmail gets to show what a press made of a star (24 to 90ms). */
export const OFF_MS = 1_000;
/** By then it has shown it, as far as was ever seen. */
const SHOWN_MS = 300;
/** How long Gmail's key gets to show in the head of the email that is up (it does at once), before Gmail's keys are taken to be turned off. */
export const KEY_MS = 300;
/** How long a star gets in Gmail's reader in all, before it is left to the row in the list. */
export const HEAD_MS = 1_000;
/**
 * How long a star in the head has to say what was asked for before that
 * counts, where nothing was pressed here at that very moment: some 2.1s after
 * it changed, Gmail draws it for 26 to 43ms as it was before (headStar.ts).
 */
export const HOLDS_MS = 150;

/** The rows of a change in the list on show. None when one of them is not there. */
function rowsOf(job: Act, view: HTMLElement): Row[] | null {
  const wanted = new Set(job.ids);
  const rows = readRows(view, systemNames(view.ownerDocument)).filter((r) => wanted.has(r.id));
  return rows.length === wanted.size ? rows : null;
}

/** A star is put on: one click on each. As with a row's own buttons, all of the rows have to be there and have none yet, and no tick made here may stand. */
export const putOn: Way = (job, view, change, { loop, inbox, ticks, answers }) => {
  if (ticks.standing(view)) {
    if (ticks.stuck()) loop.over(refused(job));
    return;
  }
  const rows = rowsOf(job, view) ?? [];
  // (Taken off a moment ago, the row may be behind: that it has one says nothing just then.)
  if (!inbox.starsStand(rows)) return;
  const stars = rows.flatMap((r) => (r.facts.starred ? [] : (starOf(r.el) ?? [])));
  if (stars.length !== job.ids.length) return loop.over(refused(job));
  for (const star of stars) tap(star);
  answers.tell(job.cmd, job.op, job.ids, false, change);
};

/** The star that is coming off, and how far that is. */
interface Taking {
  id: ThreadId;
  /** What was done for it last: its row was ticked, for Gmail's cursor; Gmail's key was pressed; the star was clicked; it is being taken off by Gmail's menu. */
  did: 'tick' | 'key' | 'click' | 'menu';
  /** Until when Gmail has time to show what comes of it. */
  until: number;
  /** No cursor came to a row that was ticked for this change: Gmail's keys are turned off. */
  deaf: boolean;
  /** What the presses have made of it so far. */
  turns: Turns;
}
const taking = new WeakMap<Act, Taking>();

/** The change goes back to the core until the first of these stars has had its rest. Nothing is wrong with it. */
function rest(job: Act, ids: readonly ThreadId[], { loop, rests }: Tools): void {
  const { cmd } = job;
  loop.env.after(Math.min(...ids.map((id) => rests.left(id, loop.env.now()))), () => {
    loop.say({ type: 'rested', cmd });
    loop.settle();
  });
  loop.over({ type: 'refused', cmd, held: true, rests: true });
}

/**
 * Stars are taken off, one row after the other, each looked at again until
 * it says that it has none. Gmail is said to have been told once all of
 * them are off: its rows have shown it by then, and that is the proof. Some
 * may have to be left alone for a while (turns.ts): then it is told of the
 * others, and those are asked for again. When it comes to a star that does
 * not come off, the change is refused, and what has come off so far a read
 * of the inbox tells.
 */
export const takeOff: Way = (job, view, change, tools) => {
  const { loop, inbox, ticks, answers, offInRow, rests, menu, keysOff } = tools;
  const now = loop.env.now();
  const refuse = (): void => loop.over(refused(job));
  const rows = rowsOf(job, view);
  let at = taking.get(job);
  // (A star put on a moment ago goes off and on again by itself: a row that has none just then proves nothing.)
  if (rows && !inbox.starsStand(rows, at && (at.did === 'key' || at.did === 'click') ? at.id : null)) return;
  if (!rows || (!at && rows.some((r) => !r.facts.starred))) return refuse();
  const left = rows.filter((r) => r.facts.starred);
  const off = job.ids.filter((id) => !left.some((r) => r.id === id));
  /** Gmail has made it to these. The others are asked for again. `pressed`: it was told of this one too, and has not shown what it made of that. */
  const tell = (pressed: readonly ThreadId[] = []): void => {
    const told = answers.tell(job.cmd, job.op, [...off, ...pressed], false, change, left.length > pressed.length);
    answers.saw(told, off);
    for (const id of off) rests.end(id);
    // (Their rows have shown it by now: from here on one that says the opposite for a moment is not gone by.)
    inbox.starsStand(rows.filter((r) => !r.facts.starred));
  };
  const row = left.find((r) => !rests.left(r.id, now));
  if (!row) return off.length ? tell() : rest(job, job.ids, tools);
  const did = (what: Taking['did'], ms: number, deaf: boolean): Taking => {
    at = { id: row.id, did: what, until: now + ms, deaf, turns: at?.id === row.id ? at.turns : new Turns() };
    taking.set(job, at);
    if (what !== 'tick' && job.ids.length === 1) offInRow.add(job.cmd);
    if (what === 'key' || what === 'click') job.pressed = true;
    return at;
  };
  // (Known to be turned off, or found to be at a row before this one.)
  const deaf = !!at?.deaf || keysOff();
  let t = at?.id === row.id ? at : did('tick', deaf ? 0 : CURSOR_MS, deaf);
  const star = starOf(row.el)!;
  if (t.did === 'key' || t.did === 'click') {
    const came = t.turns.came(faceOf(star));
    // Another kind: the key is next, on the row its cursor is on still. Or, where the keys are turned off, the menu.
    if (came === 'next') t = t.did === 'key' ? did('tick', CURSOR_MS, false) : did('menu', 0, true);
    else if (came === 'round' && rests.begin(row.id, now)) return loop.settle();
    else if (came !== 'same') return refuse();
  }
  // (An email is asked for, and Gmail has not shown yet what it made of the press. Mostly it has by now, but it took it all
  // the same where its page was busy: so this is said as it is, as in putOff. Refused, it was one Gmail was never told of,
  // and stayed owed for as long as an email was up: found by e2e/v2-hammer.mjs, seed 41 of live round 24.)
  const late = now >= t.until - (job.hurried ? OFF_MS - SHOWN_MS : 0);
  const between = t.did === 'tick' || t.did === 'menu';
  if (job.hurried && late && !between) return tell([row.id]);
  if (t.did === 'click') return late ? refuse() : undefined;
  if (t.did === 'key' && !late) return;
  // An email is asked for. Nothing of this one is on its way to Gmail at this moment, and what is still to be done takes a while.
  if (job.due !== undefined && between) return off.length ? tell() : loop.over(later(job));
  if (t.did === 'tick') {
    const onIt = (): boolean => cursorRow(view) === row.el;
    // The row stays ticked until Gmail's cursor is on it.
    job.ticking = !onIt() && !late;
    if (job.ticking) return void ticks.exactly(view, [row]);
    // Neither the key nor the click while a row is ticked: they could be taken to be about that one.
    if (!ticks.exactly(view, [])) return now >= t.until + OFF_MS ? refuse() : undefined;
    if (onIt()) {
      t.turns.pressed(faceOf(star));
      pressKey(view.ownerDocument, 's');
      return void did('key', OFF_MS, false);
    }
    t.deaf = true;
  }
  if (t.did === 'menu') {
    // For all that are left at once, with a notice and an Undo for them.
    const done = removeStar(job, view, left, tools);
    if (done === 'wait') return;
    job.ticking = false;
    if (done === 'pressed') {
      const told = answers.tell(job.cmd, job.op, job.ids, false, {});
      inbox.starsSaid(job.ids, () => told.said);
      answers.saw(told, off);
      for (const id of job.ids) rests.end(id);
      return;
    }
    if (!ticks.exactly(view, [])) return menu.soon();
  }
  t.turns.pressed(faceOf(star));
  tap(star);
  did('click', OFF_MS, t.deaf);
};

/** What was done about the star of the email in Gmail's reader. */
interface Trying {
  since: number;
  /** What Gmail's key has made of the star it is about. How all of them looked as it was last pressed, and when that was. */
  turns: Turns;
  faces: string[];
  at: number;
  /** The conversation's row, out of sight, had one before. Null: it has no row there. */
  row: boolean | null;
  /** Stars are clicked, each with what that made of it: Gmail's key did nothing, or not all there was to do. */
  clicked: ReadonlyMap<HTMLElement, Turns> | null;
}
const trying = new WeakMap<Act, Trying>();
/** Since when the stars of the email that is up have said what was asked for. */
const saying = new WeakMap<Act, number>();
/** Since when the email that is up has no message in it. */
const bareSince = new WeakMap<Act, number>();

/** Gmail is building the email that is up anew: there is its subject, and no message under it. (A head this does not know its way in has a text all the same.) */
const bare = (view: HTMLElement): boolean => !headStars(view).length && !view.querySelector('div.a3s');

/** Nothing was pressed yet, and the messages are not there: they are waited for, HEAD_MS at most. */
function awaits(job: Act, tools: Tools): void {
  const { loop } = tools;
  const now = loop.env.now();
  // (Another email is asked for: nothing was tried here.)
  if (job.hurried) return loop.over(later(job));
  if (!bareSince.has(job)) {
    bareSince.set(job, now);
    loop.env.after(HEAD_MS, () => loop.settle());
  }
  if (now >= bareSince.get(job)! + HEAD_MS) notInReader(job, tools);
}

/**
 * The email that is up gets a star, or loses it, by Gmail's own key, and by
 * a click where the key does nothing. Which of its messages the key was
 * about shows in the one that changes, and it is pressed until that one has
 * none (turns.ts). Gmail is said to have been told once
 * the stars there say what was asked for (else the row out of sight, for a
 * head this does not know its way in): that is the proof. At the very moment
 * of the key it is Gmail's answer to that. At any other it has to hold
 * (HOLDS_MS): a star of 2s ago, taken off just as Gmail drew it as it was,
 * was called off with Gmail's keys turned off, and stayed on. Where none of
 * it shows in time nothing more is tried here, and the row in the list is
 * next.
 */
export const inReader: Way = (job, view, change, tools) => {
  const { loop, inbox, answers, offInRow, rests, keysOff } = tools;
  const id = job.ids[0]!;
  const now = loop.env.now();
  if (!trying.has(job) && bare(view)) return awaits(job, tools);
  const wanted = job.op.type === 'star' && job.op.on;
  const kept = inbox.row(id);
  const rowStar = kept ? starOf(kept.el) : null;
  const inRow = rowStar && isOn(rowStar);
  // (A star put on a moment ago goes off and on again by itself in the row: that proves nothing.)
  const stands = inRow === null || inbox.starsStand([{ ...kept!, facts: { ...kept!.facts, starred: inRow } }]);
  /** The messages with a star, as they are at this moment. */
  const on = (): HTMLElement[] => headStars(view).filter(isOn);
  const asked = (): boolean => (wanted ? on().length > 0 : headStars(view).length > 0 && !on().length);
  const made = (): void => {
    rests.end(id);
    inbox.starredUnseen(id, wanted);
    answers.saw(answers.tell(job.cmd, job.op, job.ids, false, change), [id]);
  };
  if (!asked()) saying.delete(job);
  else if (!saying.has(job)) {
    saying.set(job, now);
    loop.env.after(HOLDS_MS, () => loop.settle());
  }
  const press = (one: Trying): void => {
    one.at = now;
    one.faces = headStars(view).map(faceOf);
    pressKey(view.ownerDocument, 's');
  };
  const changed = ({ faces }: Trying): { star: HTMLElement; was: string } | null => {
    const stars = headStars(view);
    // (Drawn with more messages, or with fewer: which is which cannot be told.)
    const n = stars.length === faces.length ? stars.findIndex((star, i) => faceOf(star) !== faces[i]) : -1;
    return n < 0 ? null : { star: stars[n]!, was: faces[n]! };
  };
  const says = saying.has(job);
  const holds = says && now >= saying.get(job)! + HOLDS_MS;
  let t = trying.get(job);
  if (!t) {
    // (Taken off by this very change a moment ago, in its row, which left the list before it could say so: it says so
    // here. Also where Gmail was somewhere else by then, and the change is told anew.)
    if (says && !holds) return;
    if (says && (wanted || offInRow.has(job.cmd))) return made();
    // The star is on a message that is not drawn. The key would put one more on.
    if (!wanted && !on().length) return notInReader(job, tools);
    if (!wanted && rests.left(id, now)) return rest(job, [id], tools);
    t = { since: now, turns: new Turns(), faces: [], at: -Infinity, row: inRow, clicked: null };
    trying.set(job, t);
    if (!keysOff()) press(t);
  }
  const { clicked, turns } = t;
  /** The star the key was about: it is the one that has changed since. */
  let about = changed(t);
  while (!wanted && !clicked && about && isOn(about.star)) {
    turns.pressed(about.was);
    const came = turns.came(faceOf(about.star));
    if (came === 'round' && rests.begin(id, now)) return rest(job, [id], tools);
    if (came !== 'next') return notInReader(job, tools);
    press(t);
    about = changed(t);
  }
  if (!wanted && clicked) clickOff(clicked, (star) => {
    t.at = now;
    tap(star);
  });
  if (asked() && t.at === now) return made();
  if (holds || (t.row !== null && t.row !== wanted && inRow === wanted && stands)) return made();
  if (says) return;
  const late = now >= t.since + HEAD_MS;
  if (clicked) {
    if (late) notInReader(job, tools);
    return;
  }
  if (!about && now < t.at + KEY_MS) return;
  const next = wanted ? headStars(view).slice(-1) : on();
  if (!next.length) return notInReader(job, tools);
  t.clicked = new Map(next.map((star) => [star, new Turns()]));
  if (wanted) for (const star of next) tap(star);
  else clickOff(t.clicked, tap);
  if (asked()) made();
};
