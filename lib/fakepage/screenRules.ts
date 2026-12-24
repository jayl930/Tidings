/**
 * The rules of our screen, checked against the page made for the test
 * while it is used at random (random.test.ts): what a user would have in
 * front of them, going by the page itself. What is in sight is looked at
 * at every single moment of a run, what our list says whenever the user
 * has done something or some time has passed.
 *
 * - Gmail's own column is in sight only with the very email being read
 *   in it, or, on the way from one email to the next, with an email the
 *   user went to since the reader came up; or as Gmail's own: with
 *   something else than its inbox on show, or while its page is not as
 *   the engine knows it, or the inbox is empty. Gmail's list of the inbox
 *   is never in sight otherwise.
 * - With nothing under way, the email being read is in sight.
 * - Our list stands beside something only in Gmail's split layout: beside
 *   the email, or beside an empty pane when the user keeps that pane. Its
 *   rows are the narrow ones exactly when something stands beside it.
 * - Our list has the rows of the bundle on screen, all of them, in order,
 *   each a row of ours, saying what the core says: read or unread, the
 *   cursor, the ticks.
 * - At rest every row says what Gmail's mailbox says of its conversation.
 */
import { INBOX, type ThreadId } from '../core/types';
import { HOST_ID, STAGE } from '../engine/column';
import { ROW } from '../screen/list';
import type { PageWorld } from './world';

const stageOf = (w: PageWorld): string | null => w.gmail.doc.documentElement.getAttribute(STAGE);
/** Whatever stands where our rows go, top to bottom. */
const ourRows = (w: PageWorld): HTMLElement[] => [...(w.gmail.doc.getElementById(HOST_ID)?.querySelector('tbody')?.children ?? [])] as HTMLElement[];
/** Rows of ours that were looked through already: a row is made once and only marked after. */
const clean = new WeakSet<HTMLElement>();

/** The emails the user went to since one was opened, kept here from every change of the core's. */
const trails = new WeakMap<PageWorld, Set<ThreadId>>();
function trailOf(w: PageWorld): Set<ThreadId> {
  const kept = trails.get(w);
  if (kept) return kept;
  const trail = new Set<ThreadId>();
  const note = (): void => {
    const open = w.core.view.open;
    if (open === null) trail.clear();
    else trail.add(open);
  };
  w.core.watch(note);
  note();
  trails.set(w, trail);
  return trail;
}

/**
 * What is in sight, at every single moment: looked at each time the clock
 * of the run moves on, also in the middle of whatever is under way.
 */
export function screenSight(w: PageWorld): void {
  const { core, gmail, engine } = w;
  const stage = stageOf(w);
  const v = core.view;
  const trail = trailOf(w);
  const fail = (text: string): never => {
    throw new Error(`the screen (${stage}): ${text}`);
  };
  if (stage === null) fail('nothing says what is on show');
  if (stage === 'boot' && engine.homeView()) fail("Gmail's inbox is there and nothing of ours is on show");
  const reads = stage === 'read' || stage === 'read-split';
  const rest = w.runner.idle();
  if (reads) {
    const ok = v.open !== null && gmail.opened !== null && (rest ? gmail.opened === v.open : trail.has(gmail.opened));
    if (!ok) fail(`Gmail's column is in sight with ${gmail.opened ?? 'no email'} in it, and the email being read is ${v.open ?? 'none'}${rest ? '' : ` (on the way: ${[...trail].join(' ')})`}`);
  }
  // (Gmail's address is a list's again the moment the user leaves an email with Gmail's own Back: the email is on its way out.)
  if ((stage === 'list' || stage === 'list-split') && rest && v.open !== null && gmail.opened === v.open && !/^inbox(\/p\d+)?$/.test(gmail.address)) {
    fail(`${v.open} is being read and is up in Gmail, and our list stands in front of it`);
  }
  if (stage === 'native') {
    const list = gmail.onShow === 'home' || gmail.onShow === 'aside';
    if (list && !engine.broken && core.rows(INBOX).length) fail("Gmail's own list of the inbox is in sight");
  }
  // How it is laid out.
  const beside = stage === 'list-split' || stage === 'read-split';
  if (beside && !gmail.split) fail("our list stands beside something, and Gmail is not in its split layout");
  if (stage === 'read' && gmail.split) fail("Gmail's column has the whole width, and Gmail is in its split layout");
  if (stage === 'list-split' && w.prefs.hideEmptyPane) fail('an empty pane stands beside our list, and the user set it not to');
  if (stage === 'list' && gmail.split && !w.prefs.hideEmptyPane) fail('our list has the whole width, and the user keeps the empty pane beside it');
  if (beside || stage === 'list') {
    const narrow = !!gmail.doc.getElementById(HOST_ID)?.querySelector('.ae4.Zs');
    if (narrow !== beside) fail(`our rows are ${narrow ? 'narrow' : 'on one line'}`);
  }
}

/** The rules that hold whenever the user has done something or some time has passed: what is in sight, and what our list says. */
export function screenRules(w: PageWorld): void {
  screenSight(w);
  const { core } = w;
  const stage = stageOf(w);
  const v = core.view;
  const fail = (text: string): never => {
    throw new Error(`the screen (${stage}): ${text}`);
  };
  if (stage !== 'list' && stage !== 'list-split' && stage !== 'read-split') return;
  const rows = ourRows(w);
  const ids = rows.map((r) => r.getAttribute(ROW) ?? '?');
  if (ids.join(' ') !== core.rows().join(' ')) fail(`our list has [${ids.join(' ')}], and the bundle on screen [${core.rows().join(' ')}]`);
  for (const r of rows) {
    const id = r.getAttribute(ROW)!;
    const f = core.facts(id);
    if (!f) return fail(`${id} is in our list and the core knows nothing of it`);
    if (r.classList.contains('zE') !== f.unread || r.classList.contains('yO') === f.unread) fail(`${id} does not show as ${f.unread ? 'unread' : 'read'}`);
    if (r.classList.contains('btb') !== (id === v.cursor)) fail(`the cursor is on ${v.cursor}, and ${id} shows ${id === v.cursor ? 'none' : 'one'}`);
    if (r.classList.contains('x7') !== v.picked.includes(id)) fail(`${id} is ${v.picked.includes(id) ? '' : 'not '}ticked and shows otherwise`);
    if (clean.has(r)) continue;
    if (r.querySelector('[id], [data-thread-id], [jsaction], [jslog]') || r.id) fail(`${id}: our row carries something of Gmail's own`);
    clean.add(r);
  }
}

/** Everything has come to rest on Gmail's inbox, and the whole of it was read: our list is Gmail's mailbox. */
export function screenAtRest(w: PageWorld): void {
  const { core, gmail, engine } = w;
  const stage = stageOf(w);
  const fail = (text: string): never => {
    throw new Error(`the screen at rest (${stage}): ${text}`);
  };
  if (engine.broken || !core.rows(INBOX).length) {
    if (stage !== 'native') fail("Gmail's own column should be in sight");
    return;
  }
  if (stage !== 'list' && stage !== 'list-split') fail('our list should be on show');
  for (const r of ourRows(w)) {
    const id = r.getAttribute(ROW)!;
    const f = gmail.box.get(id);
    if (!f) return fail(`${id} is in our list and not in Gmail's mailbox`);
    const subject = r.querySelector('.bog')?.textContent;
    if (subject !== f.subject) fail(`${id} says "${subject}", and Gmail "${f.subject}"`);
    const chips = [...r.querySelectorAll('.at')].map((c) => c.getAttribute('title')).sort();
    if (chips.join('|') !== [...f.labels].sort().join('|')) fail(`${id} shows the labels [${chips.join(', ')}], and Gmail has [${[...f.labels].sort().join(', ')}]`);
    const starred = !r.querySelector('.T-KT.aXw');
    if (starred !== f.starred) fail(`${id} shows ${starred ? 'a' : 'no'} star, and Gmail has it ${f.starred ? 'starred' : 'not starred'}`);
    if (r.classList.contains('zE') !== f.unread) fail(`${id} shows as ${f.unread ? 'read' : 'unread'}, and in Gmail it is not`);
  }
}
