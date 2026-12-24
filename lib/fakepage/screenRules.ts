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
 * - Between two emails our list stays as it stood beside the first: with
 *   an empty pane beside it, whatever the user set about that pane, and
 *   never with the whole width for the moment the next email takes.
 * - Our list has the rows of the bundle on screen, all of them, in order,
 *   each a row of ours, saying what the core says: read or unread, the
 *   cursor (while the keys are with the list: with the keys in the panel
 *   no row shows it), the ticks.
 * - At rest every row says what Gmail's mailbox says of its conversation.
 * - The panel of bundles stands beside whatever is on show, and is never
 *   there while Gmail's page is not as the engine knows it. It is folded
 *   to its rail exactly when the user folded it, or (unless turned off)
 *   while an email is read beside our list, the moment between two emails
 *   included.
 * - The panel has the core's entries, all of them, in order, each saying
 *   how much is in it; the bundle on screen is marked, and no bundle is
 *   while a view of Gmail's own is on show; it shows the keys' mark
 *   exactly when the keys are with it. The header above our list names
 *   the bundle on screen.
 */
import { INBOX, type ThreadId } from '../core/types';
import { HOST_ID, PANEL, PANEL_ID, STAGE } from '../engine/column';
import { shownBundle } from '../screen/around';
import { ROW } from '../screen/list';
import { freshOf } from '../widgets/header';
import { countOf, KEY } from '../widgets/panel';
import type { PageWorld } from './world';

const stageOf = (w: PageWorld): string | null => w.gmail.doc.documentElement.getAttribute(STAGE);
const panelOf = (w: PageWorld): string | null => w.gmail.doc.documentElement.getAttribute(PANEL);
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
 * Whether our list has stood beside an email since the reading began, and
 * beside nothing else but the empty pane it keeps between two emails
 * since: followed from every word the stage is given, however short it
 * stands, and from every change of the core's (the reading is over the
 * moment no email is being read).
 */
interface Beside {
  on: boolean;
  /** Our list was given the whole width in the middle of a reading it stood beside an email in. */
  wide: boolean;
}
const besides = new WeakMap<PageWorld, Beside>();
function besideOf(w: PageWorld): Beside {
  const kept = besides.get(w);
  if (kept) return kept;
  const beside: Beside = { on: false, wide: false };
  w.core.watch(() => {
    if (w.core.view.open === null) beside.on = false;
  });
  const root = w.gmail.doc.documentElement;
  const set = root.setAttribute.bind(root);
  root.setAttribute = (name: string, value: string): void => {
    set(name, value);
    if (name !== STAGE) return;
    const reading = w.core.view.open !== null;
    if (value === 'list' && beside.on && reading) beside.wide = true;
    beside.on = value === 'read-split' || (value === 'list-split' && beside.on && reading);
  };
  besides.set(w, beside);
  return beside;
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
  const stood = besideOf(w);
  // An email is being read, Gmail's reader shows none the user went to, and our list stood beside one just before.
  const between = stage === 'list-split' && v.open !== null && stood.on;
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
  if (stage === 'list-split' && w.prefs.hideEmptyPane && !between) fail('an empty pane stands beside our list, and the user set it not to');
  if (stage === 'list' && gmail.split && !w.prefs.hideEmptyPane) fail('our list has the whole width, and the user keeps the empty pane beside it');
  if (stood.wide) fail('our list was given the whole width between two emails: it stood beside the one before, and the next was still to come');
  if (beside || stage === 'list') {
    const narrow = !!gmail.doc.getElementById(HOST_ID)?.querySelector('.ae4.Zs');
    if (narrow !== beside) fail(`our rows are ${narrow ? 'narrow' : 'on one line'}`);
  }
  // The panel of bundles.
  const side = panelOf(w);
  if (engine.broken && side !== null) fail("the panel is there, and Gmail's page is not as the engine knows it");
  if (!engine.broken && stage !== 'boot' && side === null) fail('the panel is not there');
  if (side !== null) {
    if (!gmail.doc.getElementById(PANEL_ID)?.isConnected) fail('the panel is said to be there, and its place is not on the page');
    const rail = w.prefs.collapsed || (w.prefs.autoCollapse && (stage === 'read-split' || between));
    if ((side === 'rail') !== rail) fail(`the panel stands ${side}, and should be ${rail ? 'folded to its rail' : 'wide'}`);
  }
}

/** What the panel and the header say, against the core. */
function aroundRules(w: PageWorld, fail: (text: string) => never): void {
  const { core, gmail } = w;
  const stage = stageOf(w);
  const v = core.view;
  const side = panelOf(w);
  const root = gmail.doc.getElementById(PANEL_ID)?.shadowRoot;
  if (side === null || !root) return;
  const ours = stage !== 'native' && stage !== 'boot';
  const rail = side === 'rail';
  const aside = root.querySelector('aside');
  if (!aside) return fail('the panel is there with nothing drawn in it');
  if (aside.classList.contains('rail') !== rail) fail(`the panel stands ${side} and is drawn ${rail ? 'wide' : 'as the rail'}`);
  const keys = ours && v.zone === 'panel';
  if (aside.classList.contains('focused') !== keys) fail(`the keys are ${keys ? '' : 'not '}with the panel, and it shows otherwise`);
  const rows = [...root.querySelectorAll<HTMLElement>(`[${KEY}]`)];
  const entries = core.bundles();
  const drawn = rows.map((r) => r.getAttribute(KEY)).join(' ');
  if (drawn !== entries.map((b) => b.key).join(' ')) fail(`the panel has [${drawn}], and the core's entries are [${entries.map((b) => b.key).join(' ')}]`);
  rows.forEach((r, i) => {
    const b = entries[i]!;
    const on = ours && b.key === v.key;
    if (r.classList.contains('on') !== on) fail(`${b.key} is ${on ? '' : 'not '}on screen, and its row in the panel shows otherwise`);
    if (r.classList.contains('cur') !== (on && keys)) fail(`${b.key} ${on && keys ? 'has' : 'has not'} the keys, and its row in the panel shows otherwise`);
    if (rail) return;
    const count = r.querySelector('.c')?.textContent;
    if (count !== countOf(b)) fail(`the panel says ${count} of ${b.key}, and there is ${countOf(b)}`);
    if (r.querySelector('.name')?.textContent !== b.name) fail(`the panel calls ${b.key} "${r.querySelector('.name')?.textContent}"`);
    if (!!r.querySelector('.new') !== (b.unread > 0 && !b.done)) fail(`${b.key} has ${b.unread} unread, and its row in the panel shows otherwise`);
  });
  // The header above our list, wherever our list is in sight.
  if (stage !== 'list' && stage !== 'list-split' && stage !== 'read-split') return;
  const head = gmail.doc.getElementById(HOST_ID)?.firstElementChild?.shadowRoot;
  const b = shownBundle(core);
  const title = head?.querySelector('h1')?.textContent;
  if (title !== b.name) fail(`the header says "${title}", and the bundle on screen is ${v.key}`);
  const fresh = head?.querySelector('.bh-new')?.textContent ?? '';
  if (fresh !== freshOf(b)) fail(`the header says "${fresh}" of what is new, and should say "${freshOf(b)}"`);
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
  aroundRules(w, fail);
  if (stage !== 'list' && stage !== 'list-split' && stage !== 'read-split') return;
  const rows = ourRows(w);
  const ids = rows.map((r) => r.getAttribute(ROW) ?? '?');
  if (ids.join(' ') !== core.rows().join(' ')) fail(`our list has [${ids.join(' ')}], and the bundle on screen [${core.rows().join(' ')}]`);
  for (const r of rows) {
    const id = r.getAttribute(ROW)!;
    const f = core.facts(id);
    if (!f) return fail(`${id} is in our list and the core knows nothing of it`);
    if (r.classList.contains('zE') !== f.unread || r.classList.contains('yO') === f.unread) fail(`${id} does not show as ${f.unread ? 'unread' : 'read'}`);
    const marked = v.zone === 'list' && id === v.cursor;
    if (r.classList.contains('btb') !== marked) fail(`the cursor is on ${v.cursor} with the keys in the ${v.zone}, and ${id} shows ${marked ? 'none' : 'one'}`);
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
