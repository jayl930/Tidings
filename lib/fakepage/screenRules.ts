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
 *   is never in sight otherwise, nor with mail in it that was taken out of
 *   the inbox.
 * - With nothing under way, the email being read is in sight, and so is
 *   one the user went to in Gmail's own way that is not in the inbox.
 * - Our list stands beside something only in Gmail's split layout: beside
 *   the email, or beside an empty pane when the user keeps that pane. Its
 *   rows are the narrow ones exactly when something stands beside it.
 * - Between two emails our list stays as it stood beside the first: with
 *   an empty pane beside it, whatever the user set about that pane, and
 *   never with the whole width for the moment the next email takes.
 * - Our list has the rows of the bundle on screen, all of them that a list of
 *   Gmail's has shown yet, in order,
 *   each a row of ours, saying what the core says: read or unread, its
 *   star, its labels in Gmail's order (and on Home "Inbox" before them, for
 *   mail that is in the inbox, and with Gmail's tabs the tab the mail is in,
 *   as Gmail's own rows say it: `tabRules`), the cursor (while the keys are with the list: with the keys in the panel
 *   no row shows it), the ticks.
 * - At rest every row says what Gmail's mailbox says of its conversation.
 * - The panel of bundles stands beside whatever is on show, and is never
 *   there while Gmail's page is not as the engine knows it. It is folded
 *   to its rail exactly when the user folded it, or (unless turned off)
 *   while an email is read beside our list, the moment between two emails
 *   included.
 * - The panel has the core's entries, all of them, in order, each saying
 *   how much is in it; the bundle on screen is marked, also where it has
 *   nothing in it and Gmail's own empty list stands there. Beside a view of
 *   Gmail's own none is (nor while that is still on show for an email the
 *   user went to from there), unless the keys are with the panel: then it is the
 *   one they are on. It shows the keys' mark exactly when they are with it.
 *   The header above our list names the bundle on screen.
 * - A change the core gives up is on screen as our notice from that
 *   moment, in the words for it, until its time is over, a later one takes
 *   its place or a later notice of Gmail's own comes; then it is gone. So is
 *   what Gmail did not do of what was asked of it by a button of ours. It
 *   never shows when nothing was given up, stands right after Gmail's own
 *   and is never read as Gmail's (noticeRules).
 * - Nothing in our list is a view, a window, a menu, a list of choices or a
 *   notice: what the page is asked for those at every key passes our list
 *   over (`outside`, lib/engine/dom.ts), and would not see it.
 */
import { CATEGORIES } from '../core/ops';
import { bundleOf, HOME, INBOX, partOf, wideOf, type Facts, type ThreadId } from '../core/types';
import { HOST_ID, PANEL, PANEL_ID, STAGE } from '../engine/column';
import { notice, OUR_NOTICE, undoLink } from '../engine/dom';
import { STILL_ID } from '../engine/emailStill';
import { LOOK_MS } from '../engine/gmailPort';
import { HUSHED } from '../engine/notice';
import { shownBundle } from '../screen/around';
import { ROW } from '../screen/list';
import { NOTICE_MS, wordsFor } from '../screen/notice';
import { freshOf } from '../widgets/header';
import { countOf, KEY } from '../widgets/panel';
import { keptBy } from './changed';
import { gmailLongId, legacyOf } from './page';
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

/** What our notice has to say, followed here from the core's own commands and from Gmail's page. */
interface Due {
  /** The words for the last change that was given up (or the last thing asked of Gmail itself that came to nothing), and when that was. None yet: nothing was. */
  words: string | null;
  at: number;
  /** When Gmail showed a notice of its own after that. (One that is kept out of sight, hush.ts, is none.) */
  gmails: number | null;
  /** When the last one came, while it can still turn out to be one that nobody sees. */
  maybe: number | null;
  /** One of Gmail's came since and was gone in the same moment. Nobody saw it: ours may stay, or go. */
  either: boolean;
  /** How many notices Gmail had shown by the last moment. */
  shown: number;
  /** Changes given up since the last moment. */
  fresh: boolean;
}
const dues = new WeakMap<PageWorld, Due>();
function dueOf(w: PageWorld): Due {
  const kept = dues.get(w);
  if (kept) return kept;
  const due: Due = { words: null, at: 0, gmails: null, maybe: null, either: false, shown: w.gmail.noticesShown, fresh: false };
  const over = new Set<number>();
  let from = 1;
  w.core.watch(() => {
    // (Every command has its number, one after the other. The ones at the start that are over are not gone through again.)
    for (let id = from, c = w.core.commands.get(id); c; c = w.core.commands.get(++id)) {
      if (over.has(id)) {
        if (id === from) from++;
        continue;
      }
      if (c.state !== 'failed' && c.state !== 'done' && c.state !== 'cancelled') continue;
      over.add(id);
      // (One the user took back meanwhile, or may have, is nothing to tell.)
      // (Given up for a part of its conversations, it is that part the user hears of.)
      const rest = c.state === 'failed' ? c.ids : (c.missed ?? []);
      // (Nothing is said of what the user did with Gmail itself: they see that there. A z only Gmail's own Undo could carry out may name no mail.)
      if ((rest.length || c.state === 'failed') && c.undoneBy === undefined && !c.takenBack && !c.mends && c.hand === undefined) Object.assign(due, { words: wordsFor({ ...c, ids: rest }), at: w.sched.now, gmails: null, maybe: null, either: false, fresh: true });
    }
  });
  // What the user asked Gmail itself for with a button or a key of ours, and Gmail did not do, is said there as well.
  const say = w.engine.onWords;
  w.engine.onWords = (words) => {
    Object.assign(due, { words, at: w.sched.now, gmails: null, maybe: null, either: false, fresh: true });
    say?.(words);
  };
  dues.set(w, due);
  return due;
}

/** The notices on the page: ours, all there are, what the first of them says, and whether whoever reads Gmail's takes ours for it; and Gmail's own. */
const noticesOn = keptBy((doc) => {
  const all = [...doc.querySelectorAll<HTMLElement>(`[${OUR_NOTICE}]`)];
  const ours = all[0] ?? null;
  const mistaken = !!ours && (notice(doc) === ours || (!!undoLink(doc) && ours.contains(undoLink(doc))));
  return { all, ours, said: ours?.textContent ?? null, mistaken, gmails: [...doc.querySelectorAll<HTMLElement>('div.b8.UC')].find((el) => !all.includes(el))! };
}, `.b8, [${OUR_NOTICE}]`);
/** Our rows are the narrow ones, that stand beside something. */
const narrowOn = keptBy((doc) => !!doc.getElementById(HOST_ID)?.querySelector('.ae4.Zs'));
/** What stands in our list and may not: something the page is asked for with our list passed over. */
const strayOn = keptBy((doc) => doc.getElementById(HOST_ID)?.querySelector('div[role="main"], [role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [aria-modal="true"], div.wa, div.b8.UC') ?? null, `#${HOST_ID}`);

/** Our notice, at every single moment. */
function noticeRules(w: PageWorld, fail: (text: string) => never): void {
  const { doc } = w.gmail;
  const { now } = w.sched;
  const due = dueOf(w);
  const { all, ours, said, mistaken, gmails } = noticesOn(doc);
  const came = w.gmail.noticesShown !== due.shown;
  due.shown = w.gmail.noticesShown;
  // (A Refresh can take it away in the very moment it came: seed 2941. The mark that hides it is gone with it then, so what
  // it was for cannot be told any more: ours goes for one the user pressed a key for, and stays for any other.)
  if (came && due.words !== null && due.gmails === null) {
    if (gmails?.textContent) due.maybe = now;
    else due.either = true;
  }
  if (due.maybe !== null) {
    const hidden = doc.documentElement.hasAttribute(HUSHED);
    if (!hidden) due.gmails = due.maybe;
    // (In the moment it came the mark may still be that of the one before.)
    if (!hidden || now > due.maybe) due.maybe = null;
  }
  // (Both within one moment: either may have been the later one.)
  const both = due.gmails === due.at;
  const fresh = due.fresh;
  due.fresh = false;
  if (all.length > 1) fail(`${all.length} notices of ours are up at once`);
  if (ours) {
    if (due.words === null) return fail(`our notice says "${said}", and nothing was given up`);
    if (said !== due.words) fail(`our notice says "${said}", and the last change given up is "${due.words}"`);
    if (now - due.at >= NOTICE_MS) fail(`our notice is still up ${now - due.at}ms after "${said}" was given up`);
    if (due.gmails !== null && !both && now - due.gmails > LOOK_MS) fail(`our notice is still up ${now - due.gmails}ms after Gmail showed a later one`);
    if (ours.previousElementSibling !== gmails) fail("our notice does not stand right after Gmail's own");
    if (mistaken) fail("our notice is read as Gmail's own");
  } else if (due.words !== null && now - due.at < NOTICE_MS && due.gmails === null && !due.either) {
    fail(`"${due.words}" was given up ${fresh ? 'at this moment' : `${now - due.at}ms ago`}, and no notice says so`);
  }
}

/**
 * Nothing is asked of Gmail, and it has lost the email being read all the same, for one it was sent on from a moment
 * before that came up late (lib/engine/strays.ts). It was sent back in that very look, and the runner hears nothing of
 * it. Not where its address is another one, nor once none can come up like that any more: then nobody fetches it.
 */
function comesBack({ core, gmail, engine }: PageWorld): boolean {
  const { open } = core.view;
  return open !== null && engine.mayLose && [gmailLongId(open), legacyOf(open)].includes(/^(?:inbox|all)\/([^?]+)/.exec(gmail.address)?.[1] ?? '');
}

/** There is something for our list to show: mail in the inbox, or on Home, where that is on screen. */
const something = ({ core }: PageWorld): boolean => core.rows(INBOX).length > 0 || (core.view.key === HOME && (core.waiting || core.rows().length > 0)) || (wideOf(core.view.key) !== null && core.rows().length > 0);
/** Gmail's address is an email's. */
const named = (w: PageWorld): boolean => /^(inbox|all)\/(?!p\d+$)/.test(w.gmail.address);
/**
 * There is nothing for it to show: Gmail's own empty list stands in its place, and the screen is ours all the same. (Not
 * while a view of Gmail's own is on show until an email is up that the user went to from there: no empty list comes.)
 */
const bare = (w: PageWorld): boolean =>
  stageOf(w) === 'native' && !w.engine.broken && w.engine.atHome() && !!w.engine.homeView() && w.engine.showing() === null && !something(w) && !(w.gmail.onShow === 'other' && named(w));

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
  noticeRules(w, fail);
  const stray = strayOn(gmail.doc);
  if (stray) fail(`our list has a ${stray.getAttribute('role') ?? stray.className} in it, where nothing that is asked of the page finds it`);
  if (stage === null) fail('nothing says what is on show');
  if (stage === 'boot' && engine.homeView()) fail("Gmail's inbox is there and nothing of ours is on show");
  const reads = stage === 'read' || stage === 'read-split';
  const rest = w.runner.idle();
  if (reads) {
    // (Between two emails a still picture of the one that left may stand there, over whatever Gmail has up, if anything: lib/engine/emailStill.ts. Once all is done the email itself has to be there, or on its way back: `comesBack`.)
    const pictured = (!rest || comesBack(w)) && gmail.doc.getElementById(STILL_ID) !== null;
    const ok = v.open !== null && (pictured || (gmail.opened !== null && (rest ? gmail.opened === v.open : trail.has(gmail.opened))));
    if (!ok) fail(`Gmail's column is in sight with ${gmail.opened ?? 'no email'} in it, and the email being read is ${v.open ?? 'none'}${rest ? '' : ` (on the way: ${[...trail].join(' ')})`}`);
  }
  // (Gmail's address names something else from the moment the user leaves an email with Gmail's own Back, or Gmail leaves it by itself: the email is on its way out.)
  if ((stage === 'list' || stage === 'list-split') && rest && v.open !== null && gmail.opened === v.open && named(w)) {
    fail(`${v.open} is being read and is up in Gmail, and our list stands in front of it`);
  }
  // An email the user went to in Gmail's own way that is not in the inbox is in sight as Gmail's own.
  if (v.guest !== null && v.open !== null) fail(`${v.guest} is a guest beside ${v.open}, which is being read`);
  if (v.guest !== null && rest && gmail.opened === v.guest && named(w) && stage !== 'native') fail(`the user went to ${v.guest}, and it is not in sight`);
  if (stage === 'native') {
    const list = gmail.onShow === 'home' || gmail.onShow === 'aside';
    if (list && !engine.broken && something(w)) fail("Gmail's own list of the inbox is in sight");
    if (list && !engine.broken && engine.listed()) fail("Gmail's own list is in sight with mail in it, and nothing is left in the inbox");
  }
  // How it is laid out.
  const beside = stage === 'list-split' || stage === 'read-split';
  if (beside && !gmail.split) fail("our list stands beside something, and Gmail is not in its split layout");
  if (stage === 'read' && gmail.split) fail("Gmail's column has the whole width, and Gmail is in its split layout");
  if (stage === 'list-split' && w.prefs.hideEmptyPane && !between) fail('an empty pane stands beside our list, and the user set it not to');
  if (stage === 'list' && gmail.split && !w.prefs.hideEmptyPane) fail('our list has the whole width, and the user keeps the empty pane beside it');
  if (stood.wide) fail('our list was given the whole width between two emails: it stood beside the one before, and the next was still to come');
  if (beside || stage === 'list') {
    const narrow = narrowOn(gmail.doc);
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

/**
 * The row says "Trash", as Gmail's search does of mail that was put there elsewhere, and that is so: nothing was heard of it
 * here (`trash` is not known, which is not to say that it is not there). Seeds "1119,paged" and "1146,paged".
 */
const inTrash = (w: PageWorld, f: Facts): boolean => f.trash === undefined && !!w.gmail.box.get(f.id)?.trash;
/** The chips a row of ours should have, first to last, by their titles. */
const chipsDue = (w: PageWorld, f: Facts): string[] => [...((w.core.view.key === HOME || wideOf(w.core.view.key) !== null) && f.inbox ? ['Inbox'] : []), ...f.labels.slice().sort((a, b) => a.localeCompare(b))];
const allChips = (row: HTMLElement): string[] => [...row.querySelectorAll('.at')].map((c) => c.getAttribute('title') ?? '?');
/** Without the one that says which of Gmail's tabs the mail is in: that is no label of the user's, and `tabRules` looks at it. */
const chipsOf = (row: HTMLElement): string[] => allChips(row).filter((c) => !CATEGORIES.has(c));

/** The tabs each conversation has been in since the run began, as Gmail has it; '' for Primary. */
const tabsOf = new WeakMap<PageWorld, Map<ThreadId, Set<string>>>();
function seeTabs(w: PageWorld): Map<ThreadId, Set<string>> {
  let seen = tabsOf.get(w);
  if (!seen) tabsOf.set(w, (seen = new Map()));
  for (const id of w.gmail.box.keys()) seen.set(id, (seen.get(id) ?? new Set()).add(w.gmail.category.get(id) ?? ''));
  return seen;
}

/**
 * Where Gmail splits the inbox into tabs, its rows of mail in another one than
 * Primary have a grey chip for that, in a search (which is how all of the
 * inbox is read then), behind "Inbox" and before the labels. Ours are copies
 * and show the same. The core knows nothing of tabs, so a row of mail that was
 * moved to another one says the old one until Gmail's own row is read again:
 * at rest it has been (`rest`). In any other inbox there is no such chip.
 */
function tabRules(w: PageWorld, row: HTMLElement, id: ThreadId, rest: boolean, fail: (text: string) => never): void {
  const all = allChips(row);
  const shown = all.filter((c) => CATEGORIES.has(c));
  const now = w.gmail.category.get(id) ?? '';
  const may = w.gmail.divided !== 'tabs' ? [''] : rest ? [now] : [...(seeTabs(w).get(id) ?? [now])];
  if (!may.includes(shown.join(' '))) fail(`${id} shows the tab "${shown.join(' ')}", and Gmail has it in "${may.join('" or "')}"`);
  if (shown.length && all.indexOf(shown[0]!) !== (all[0] === 'Inbox' ? 1 : 0)) fail(`${id} shows its tab in the wrong place: [${all.join(', ')}]`);
}

/** The worlds whose user has clicked a bundle in the panel: from then on it is marked there, in the first moments of the tab too. */
const pickers = new WeakSet<PageWorld>();
export const picksInPanel = (w: PageWorld): void => void pickers.add(w);

/** The inbox was not read, no row of it is known, and nothing is noted of the last time. */
const unknown = ({ core }: PageWorld): boolean => core.resorting && !core.remembers && !core.readThrough && !core.rows(INBOX).length;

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
  const keys = stage !== 'boot' && v.zone === 'panel';
  if (aside.classList.contains('focused') !== keys) fail(`the keys are ${keys ? '' : 'not '}with the panel, and it shows otherwise`);
  const rows = [...root.querySelectorAll<HTMLElement>(`[${KEY}]`)];
  const drawn = rows.map((r) => r.getAttribute(KEY)).join(' ');
  // (Until a row of the inbox or a note of it is there nobody knows what the bundles are: Home stands alone, or with rows
  // in grey under it, also where a pinned label is a bundle whatever is in it. widgets/panel.ts.)
  const entries = core.bundles().filter((b) => drawn !== HOME || b.key === HOME || !unknown(w));
  if (drawn !== entries.map((b) => b.key).join(' ')) fail(`the panel has [${drawn}], and the core's entries are [${entries.map((b) => b.key).join(' ')}]`);
  rows.forEach((r, i) => {
    const b = entries[i]!;
    const on = (ours || keys || bare(w) || (stage === 'boot' && pickers.has(w))) && b.key === bundleOf(v.key);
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
  const part = partOf(v.key);
  const tab = [...(head?.querySelectorAll('.bh-tab.on') ?? [])].map((t) => t.textContent!.toLowerCase()).join();
  if (tab !== (core.viewsAll ? part : '')) fail(`the header has "${tab}" lit, and on screen is ${v.key}`);
  const says = part === 'inbox' ? freshOf(b) : core.viewsAll ? '' : part === 'all' ? 'All mail' : 'Sent mail';
  if (fresh !== says) fail(`the header says "${fresh}" of what is new, and should say "${says}"`);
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
  if (w.gmail.divided === 'tabs') seeTabs(w);
  if (stage !== 'list' && stage !== 'list-split' && stage !== 'read-split') return;
  const rows = ourRows(w);
  const ids = rows.map((r) => r.getAttribute(ROW) ?? '?');
  // (Mail that no list of Gmail's has shown yet, as an email of a further page that the user went to by its address, gets its row with the page it is on: Core.astray.)
  const due = core.rows().filter((id) => ids.includes(id) || !core.mail.isAdrift(id));
  if (ids.join(' ') !== due.join(' ')) fail(`our list has [${ids.join(' ')}], and the bundle on screen [${due.join(' ')}]`);
  for (const r of rows) {
    const id = r.getAttribute(ROW)!;
    const f = core.facts(id);
    if (!f) return fail(`${id} is in our list and the core knows nothing of it`);
    if (r.classList.contains('zE') !== f.unread || r.classList.contains('yO') === f.unread) fail(`${id} does not show as ${f.unread ? 'unread' : 'read'}`);
    if (!!r.querySelector('.T-KT.aXw') === f.starred) fail(`${id} is ${f.starred ? '' : 'not '}starred and shows otherwise`);
    const [chips, due] = [chipsOf(r).filter((c) => c !== 'Trash' || !inTrash(w, f)), chipsDue(w, f)].map((x) => x.join(', '));
    if (chips !== due) fail(`${id} shows the chips [${chips}], and should show [${due}]`);
    tabRules(w, r, id, false, fail);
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
  if (engine.broken || !something(w)) {
    if (stage !== 'native') fail("Gmail's own column should be in sight");
    return;
  }
  if (stage !== 'list' && stage !== 'list-split') fail('our list should be on show');
  for (const r of ourRows(w)) {
    const id = r.getAttribute(ROW)!;
    const f = gmail.box.get(id);
    // (Home has mail that is not in the inbox too. How that is only a search tells, and the engine cannot make one yet.)
    if ((core.view.key === HOME || wideOf(core.view.key) !== null) && !f?.inbox) continue;
    if (!f) return fail(`${id} is in our list and not in Gmail's mailbox`);
    const subject = r.querySelector('.bog')?.textContent;
    if (subject !== f.subject) fail(`${id} says "${subject}", and Gmail "${f.subject}"`);
    const [chips, due] = [chipsOf(r), chipsDue(w, f)].map((x) => x.join(', '));
    if (chips !== due) fail(`${id} shows the chips [${chips}], and going by Gmail's mailbox they should be [${due}]`);
    tabRules(w, r, id, true, fail);
    const starred = !r.querySelector('.T-KT.aXw');
    if (starred !== f.starred) fail(`${id} shows ${starred ? 'a' : 'no'} star, and Gmail has it ${f.starred ? 'starred' : 'not starred'}`);
    if (r.classList.contains('zE') !== f.unread) fail(`${id} shows as ${f.unread ? 'read' : 'unread'}, and in Gmail it is not`);
  }
}
