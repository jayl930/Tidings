/**
 * The star of a conversation, put on and taken off: in its row of the list
 * on show, or in Gmail's reader while the email is up there. How a star
 * comes off is known here and nowhere else (`takeOff`, `inReader`).
 *
 * What it goes by, looked up on real Gmail (2026-12-23, 2026-12-24):
 * - One click on the star of a row puts the yellow star on, and the row
 *   says so 0.07-0.3s later. Gmail gives no notice for a star, and so no
 *   Undo: z sets it back the same way.
 * - One more click takes it off, but only where the user has set Gmail to
 *   use one kind of star. Where there are several, each click brings the
 *   next kind: 14 clicks in a row did not come back to none.
 * - Gmail's own key for it, s, takes it off there too, 0.05s after it was
 *   pressed. It is about the row Gmail's cursor is on, while none is
 *   ticked. A row gets that cursor as its box is ticked, and is taken to
 *   keep it as the box is unticked again (not looked up yet).
 * - Gmail's keys are turned off unless the user turned them on in its
 *   settings. A key does nothing then, and Gmail shows no cursor.
 *
 * So a star comes off by the key, and by a click where the key is of no
 * use. The click is made once, and only on a yellow star: it either takes
 * that off, or brings another kind, and one more click would only bring the
 * next. (That other kind is then left behind on the mail: with Gmail's keys
 * turned off nothing known here takes it off.)
 *
 * In Gmail's reader (2026-12-24): s puts a star on the email that is up, or
 * takes it off. The star in the head of the message changes at once, the
 * conversation's row, out of sight, 0.18s later. Each message has a star of
 * its own there, and the conversation has one as long as any of them has.
 * Not known yet: which message of several s is about, and what a click on a
 * star in a head does (taken to be the same as on a row's).
 */
import type { ThreadId } from '../../core/types';
import { cursorRow, headStars, isOn, isYellow, readRows, starOf, systemNames, type Row } from '../dom';
import { pressKey, tap } from '../press';
import { notInReader, refused, type Act, type Way } from './way';

/** How long Gmail gets to bring its cursor to a row that was ticked (0.05s), before its keys are taken to be turned off. */
export const CURSOR_MS = 300;
/** How long Gmail gets to show that a star came off, after its key and after a click (0.05-0.3s). */
export const OFF_MS = 1_000;
/** How long Gmail's key gets to show in the head of the email that is up (it does at once), before Gmail's keys are taken to be turned off. */
export const KEY_MS = 300;
/** How long a star gets in Gmail's reader in all, before it is left to the row in the list. */
export const HEAD_MS = 1_000;
/**
 * How long a star in the head has to say what was asked for before that
 * counts, where nothing was pressed here at that very moment: some 2s after
 * it changed, Gmail draws it for 26ms as it was before (headStar.ts).
 */
export const HOLDS_MS = 150;

/** The rows of a change in the list on show. None when one of them is not there. */
function rowsOf(job: Act, view: HTMLElement): Row[] | null {
  const wanted = new Set(job.ids);
  const rows = readRows(view, systemNames(view.ownerDocument)).filter((r) => wanted.has(r.id));
  return rows.length === wanted.size ? rows : null;
}

/** A star is put on: one click on each. As with a row's own buttons, all of the rows have to be there and have none yet, and no tick made here may stand. */
export const putOn: Way = (job, view, change, { loop, ticks, answers }) => {
  if (ticks.standing(view)) {
    if (ticks.stuck()) loop.over(refused(job));
    return;
  }
  const stars = (rowsOf(job, view) ?? []).flatMap((r) => (r.facts.starred ? [] : (starOf(r.el) ?? [])));
  if (stars.length !== job.ids.length) return loop.over(refused(job));
  for (const star of stars) tap(star);
  answers.tell(job.cmd, job.op, job.ids, false, change);
};

/** The star that is coming off, and how far that is. */
interface Taking {
  id: ThreadId;
  /** What was done for it last: its row was ticked, for Gmail's cursor; Gmail's key was pressed; the star was clicked. */
  did: 'tick' | 'key' | 'click';
  /** Until when Gmail has time to show what comes of it. */
  until: number;
  /** No cursor came to a row that was ticked for this change: Gmail's keys are turned off. */
  deaf: boolean;
}
const taking = new WeakMap<Act, Taking>();

/**
 * Stars are taken off, one row after the other, each looked at again until
 * it says that it has none. Gmail is said to have been told once all of
 * them are off: its rows have shown it by then, and that is the proof. When
 * it comes to a star that does not come off, the change is refused, and
 * what has come off so far a read of the inbox tells.
 */
export const takeOff: Way = (job, view, change, { loop, inbox, ticks, answers, offInRow }) => {
  const now = loop.env.now();
  const refuse = (): void => loop.over(refused(job));
  const rows = rowsOf(job, view);
  // (A star put on a moment ago goes off and on again by itself: a row that has none just then proves nothing.)
  if (rows && !inbox.starsStand(rows)) return;
  let at = taking.get(job);
  if (!rows || (!at && rows.some((r) => !r.facts.starred))) return refuse();
  const row = rows.find((r) => r.facts.starred);
  if (!row) {
    const told = answers.tell(job.cmd, job.op, job.ids, false, change);
    for (const id of job.ids) told.seen.add(id);
    return;
  }
  const did = (what: Taking['did'], ms: number, deaf: boolean): Taking => {
    at = { id: row.id, did: what, until: now + ms, deaf };
    taking.set(job, at);
    if (what !== 'tick' && job.ids.length === 1) offInRow.add(job.cmd);
    return at;
  };
  const deaf = !!at?.deaf;
  const t = at?.id === row.id ? at : did('tick', deaf ? 0 : CURSOR_MS, deaf);
  const late = now >= t.until;
  const star = starOf(row.el)!;
  if (t.did === 'click') return late || !isYellow(star) ? refuse() : undefined;
  if (t.did === 'key' && !late) return;
  if (t.did === 'tick') {
    const onIt = (): boolean => cursorRow(view) === row.el;
    // The row stays ticked until Gmail's cursor is on it.
    job.ticking = !onIt() && !late;
    if (job.ticking) return void ticks.exactly(view, [row]);
    // Neither the key nor the click while a row is ticked: they could be taken to be about that one.
    if (!ticks.exactly(view, [])) return now >= t.until + OFF_MS ? refuse() : undefined;
    if (onIt()) {
      pressKey(view.ownerDocument, 's');
      return void did('key', OFF_MS, false);
    }
    t.deaf = true;
  }
  if (!isYellow(star)) return refuse();
  tap(star);
  did('click', OFF_MS, t.deaf);
};

/** What was done about the star of the email in Gmail's reader. */
interface Trying {
  since: number;
  /** The messages that had a star before. */
  had: Set<HTMLElement>;
  /** The conversation's row, out of sight, had one before. Null: it has no row there. */
  row: boolean | null;
  /** Stars were clicked: Gmail's key did nothing, or not all there was to do. */
  clicked: HTMLElement[] | null;
}
const trying = new WeakMap<Act, Trying>();
/** Since when the stars of the email that is up have said what was asked for. */
const saying = new WeakMap<Act, number>();

/**
 * The email that is up gets a star, or loses it, by Gmail's own key, and by
 * a click where the key does nothing. Which of its messages the key was
 * about shows in the one that changes. Gmail is said to have been told once
 * the stars there say what was asked for (else the row out of sight, for a
 * head this does not know its way in): that is the proof. At the very moment
 * of the key it is Gmail's answer to that. At any other it has to hold
 * (HOLDS_MS): a star of 2s ago, taken off just as Gmail drew it as it was,
 * was called off with Gmail's keys turned off, and stayed on. Where none of
 * it shows in time nothing more is tried here, and the row in the list is
 * next.
 */
export const inReader: Way = (job, view, change, tools) => {
  const { loop, inbox, answers, offInRow } = tools;
  const id = job.ids[0]!;
  const now = loop.env.now();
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
    inbox.starredUnseen(id, wanted);
    answers.tell(job.cmd, job.op, job.ids, false, change).seen.add(id);
  };
  if (!asked()) saying.delete(job);
  else if (!saying.has(job)) {
    saying.set(job, now);
    loop.env.after(HOLDS_MS, () => loop.settle());
  }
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
    t = { since: now, had: new Set(on()), row: inRow, clicked: null };
    trying.set(job, t);
    pressKey(view.ownerDocument, 's');
    if (asked()) return made();
  }
  const { had, clicked } = t;
  if (holds || (t.row !== null && t.row !== wanted && inRow === wanted && stands)) return made();
  if (says) return;
  const late = now >= t.since + HEAD_MS;
  if (clicked) {
    // (One that is of another kind now is not clicked on: that would bring the next.)
    if (late || clicked.some((star) => !wanted && isOn(star) && !isYellow(star))) notInReader(job, tools);
    return;
  }
  // The key was about a message that had none: that one goes again.
  const wrong = !wanted && on().some((star) => !had.has(star));
  if (wrong) pressKey(view.ownerDocument, 's');
  if (!wrong && on().length === had.size && now < t.since + KEY_MS) return;
  const next = wanted ? headStars(view).slice(-1) : on();
  if (!next.length || (!wanted && !next.every(isYellow))) return notInReader(job, tools);
  t.clicked = next;
  for (const star of next) tap(star);
  if (asked()) made();
};
