/**
 * The app, started in Gmail's tab: the core, the runner, the engine and the
 * screen wired together, and the few decisions that belong to none of them:
 * when Gmail's list is brought up to date without anyone asking.
 *
 * Gmail does not keep the list it has on show up to date by itself (seen
 * live, 2026-12-23), so its Refresh is pressed for it:
 * - when the tab is looked at again, or the network is back;
 * - when the number of unread mail in the tab's title moves (a cheap
 *   sign that something happened to the inbox);
 * - every two minutes while the tab is on show.
 * Never more often than once in ten seconds, and the engine only presses
 * when Gmail's list is on show and nothing else is asked of Gmail.
 * That is its first page. What was changed elsewhere on a further one the numbers
 * in Gmail's menu tell, after each of these: elsewhere.ts.
 *
 * A tab opened on Gmail's bare inbox starts on Home. Opened on anything else it
 * is where the user asked to be. (When Home asks Gmail: homeSearch.ts.)
 *
 * What the user set (lib/app/stored.ts) is read here too: how the screen
 * is laid out, and, once Gmail's page says whose mail it is, which labels
 * are bundles. Until the layout is known nothing of ours is on show.
 *
 * Bundles can be switched off and on with the tab open (onOff.ts): `stop`
 * takes everything away at once, `leave` as the user is to see it (leave.ts).
 */
import { Core } from '../core/core';
import { viewAt } from '../core/gmailViews';
import { lookedAt, onScreen } from '../core/ahead';
import { whereabouts } from '../core/gather';
import { CATEGORIES } from '../core/ops';
import { pinnedWith, type PanelSettings } from '../core/panel';
import { isJob, Runner } from '../core/runner';
import { bundleOf, HOME, INBOX, type ThreadId, type ViewKey } from '../core/types';
import { cardOf, middleOf, panelOf, stageOf, type Stage as Mode } from '../engine/column';
import { accountOf, accountSlot, inboxName, isHome, pageOf, senderIn, shortIn } from '../engine/dom';
import { openCompose } from '../engine/compose';
import { onSearchCleared } from '../engine/cross';
import type { Env, Wheel } from '../engine/env';
import { GmailPort } from '../engine/gmailPort';
import { hideInbox } from '../engine/headChip';
import { HeadLabels } from '../engine/headLabels';
import { offHidden } from '../engine/hiddenRow';
import { KeysStay } from '../engine/keysStay';
import { onInboxClick } from '../engine/nav';
import { installNotice } from '../engine/notice';
import { OtherApp } from '../engine/otherApp';
import { lastUp } from '../engine/peek';
import { typing, viewerUp } from '../engine/popups';
import { Quiet } from '../engine/quiet';
import { Picture } from '../engine/picture';
import { Rebuilt } from '../engine/rebuilt';
import { Shortcuts } from '../engine/shortcuts';
import { onTheme } from '../engine/theme';
import { Title, unreadIn } from '../engine/title';
import { Theirs } from '../engine/theirs';
import { shortId } from '../engine/token';
import { Around, countedIn, shownBundle } from '../screen/around';
import { Beside } from '../screen/beside';
import { heldKeys, soon } from '../screen/earlyKeys';
import { Fold } from '../screen/fold';
import { Further } from '../screen/further';
import { installKeys, type Hands, type KeyMode } from '../screen/keys';
import { entryOf } from '../screen/keyTable';
import { List } from '../screen/list';
import { MorePlace } from '../screen/more';
import { changesMail, NOT_DONE } from '../screen/nobodys';
import { withNoted } from '../screen/notedRows';
import { Notice } from '../screen/notice';
import { Picker } from '../screen/picker';
import { Reading } from '../screen/reading';
import { ReplyKeys } from '../screen/replyKeys';
import { ShownKeys, type ShownKey } from '../screen/shownKeys';
import { ours, Stage } from '../screen/stage';
import { Reopen } from '../screen/reopen';
import { Stay } from '../screen/stay';
import { Toolbar } from '../screen/toolbar';
import { Unseen } from '../screen/unseen';
import { ViewHead } from '../screen/viewHead';
import { notesIn, type Notes } from './atHand';
import { Elsewhere } from './elsewhere';
import { noteErrand } from './errand';
import { standsAhead } from './flag';
import { awaitFirst } from './handOver';
import { HomeSearch, isBareInbox } from './homeSearch';
import { InboxNote } from './inboxNote';
import type { Change } from './item';
import { LabelLog, type About, type Clock } from './labelLog';
import { leave } from './leave';
import { emptyLeftovers } from './leftovers';
import { LongRest } from './longRest';
import { OldMail, type Rules } from './oldMail';
import { Owed } from './owed';
import { OwedNotes } from './owedNotes';
import { Served } from './served';
import { DEFAULT_PREFS, Stored, type Kept, type Prefs } from './stored';
import { Steps } from './steps';
import type { Tabs } from './tabs';
import { Width } from './width';

/**
 * The user wants no email by this key: Escape on our list, and what leads to the panel or through its bundles (Core.zone). One
 * that is on its way without having been asked for here is none the core knows of and could close: Gmail turns back from it.
 */
const wantsNone = (m: KeyMode, key: string): boolean => (m === 'panel' ? /^(j|k|ArrowDown|ArrowUp|Home|End)$/ : /^(starting|rowless|list|empty)$/.test(m) ? /^(Escape|ArrowLeft)$/ : /^$/).test(key);

/** What the app needs to know of the world around Gmail's page. */
export interface Outside {
  /** `fn` runs when the tab is looked at again, or the network is back. Returns the call that stops it. */
  onWake(fn: () => void): () => void;
  /** `fn` runs when the tab goes out of sight, as it also does on its way to being closed, and when it is on show again. Returns the call that stops it. */
  onSight(fn: (on: boolean) => void): () => void;
  /** The tab is on show. */
  visible(): boolean;
  /** Our options page opens, on this account, and on the user's labels where that is said. Null: Gmail's page did not say yet whose mail it is. */
  options(account: string | null, page?: 'labels'): void;
  /** The time of day, for what is written down with it. */
  clock: Clock;
  /** Applies the user's label rules to the mail that is there, in Gmail's settings (it knows them in English only). Left out: nothing can. */
  rules?: Rules;
  /** This page is one of the browser's tabs on this site from now on, until it says that it is not. */
  joins(): Tabs;
}

/** What the user set, as far as the screen goes by it. */
export interface Setup {
  /** How the screen is laid out. */
  prefs(): Prefs;
  /** The layout is the user's own, not just the defaults for want of it. */
  prefsKnown(): boolean;
  /** The user changed it on the screen itself: these fields of it. They count at once. */
  setPrefs(change: Partial<Prefs>): void;
  /** The bundles are the user's own choice, not just the defaults for want of it. */
  settingsKnown(): boolean;
  /** The user changed something about the bundles on the screen itself. It counts at once. */
  setSettings(change: Change<PanelSettings>): void;
}

/** The screen of someone who never set anything, and whose changes are kept nowhere. */
export const PLAIN_SETUP: Setup = { prefs: () => DEFAULT_PREFS, prefsKnown: () => true, settingsKnown: () => true, setPrefs: () => {}, setSettings: () => {} };

/** What the user asks for on the screen that is not the screen's own to do. */
export interface Asks {
  /** The user asks for a refresh: the inbox is read afresh, and Gmail is asked what is on Home. */
  refresh(): void;
  /** What that can bring now is still to come. */
  brings(): boolean;
  /** Our options page opens. */
  options(page?: 'labels'): void;
  /** Runs whenever the screen was made to show how things stand. */
  laidOut?(): void;
  /** The email that is up has been up for a while (`Screen.fresh`). */
  rested?(): void;
  /** Gmail's keyboard shortcuts: whether they are off, and the way to turn them on. Left out: nothing is said of them. */
  shortcuts?: Pick<Shortcuts, 'says' | 'turnOn'>;
  /** The offer to archive old mail. */
  old?: OldMail;
}

export interface Screen {
  /** The screen is made to show how things stand now. */
  update(): void;
  /**
   * `fn` runs, and the screen is drawn once after it, however many changes
   * it made: for whoever hands the runner a word of the engine's.
   */
  during(fn: () => void): void;
  /** What the user is told of changes that could not be made. */
  notice: Notice;
  /** What stands open over our list, and over Gmail's page, closes: the label picker, the menu of the panel, the notice. */
  close(): void;
  /** Gmail is about to leave the email that is up for a moment: it stays to be seen (stay.ts). `away`: it is not back yet. */
  stay(away: () => boolean): void;
  /** The email came up only a moment ago, and is not to be left for that yet: `rested` says when. */
  readonly fresh: boolean;
  /** How far down in sight the row of the cursor stands in our list, px. Null: it is not in it, or that is not on show. */
  down(): number | null;
  /** The tab was loaded anew, and that row stood there before: our list is scrolled for it to stand there again. */
  stoodAt(id: ThreadId, down: number): void;
  /** What we draw takes Gmail's colours as they are now. */
  recolor(): void;
  /** Nothing of ours stays on the page, and no key is taken any more. */
  stop(): void;
}

export interface App {
  core: Core;
  runner: Runner;
  engine: GmailPort;
  /** What the user is told of changes that could not be made. */
  notice: Notice;
  /** What the user set, as it was read so far. */
  stored: Stored;
  /** Everything is read afresh, as when the user asks for that. */
  refresh(): void;
  /**
   * The user switches bundles off: what they did already is still told to
   * Gmail, and then all of ours goes (`stop`), with Gmail on its inbox or
   * where the user has it. `moves`: the panel folds away in front of them.
   * `done` runs once it is all over.
   */
  leave(moves: boolean, done: () => void): void;
  /** Gmail as it is without us: nothing of ours stays on the page, nothing more is asked of Gmail. */
  stop(): void;
}

/** Gmail's list gets this long to come at the start of a tab, ms. After that Gmail's own page is on show, with what it says. */
export const SLOW_MS = 12_500;

/** The row of an email that was closed before any list had shown it gets this long to come in, ms, counted from the last rows that did. */
export const ROW_MS = 12_000;

/** The notes in the storage of the page's own site. */
const notesAt = (env: Env): Notes => notesIn(() => env.doc.defaultView?.localStorage, () => env.doc.defaultView?.sessionStorage);

/** After the inbox was brought up to date, the next time is this much later at the earliest. */
export const FRESHEN_GAP_MS = 10_000;
/** While the tab is on show the inbox is brought up to date this often, whatever else tells. */
export const FRESHEN_EVERY_MS = 120_000;

/**
 * How long Gmail's page gets to say whose mail it is once its inbox is
 * there. After that its place among the signed-in accounts stands in for the
 * address.
 */
export const ACCOUNT_WAIT_MS = 5000;
/** How often it is asked meanwhile. */
export const ACCOUNT_ASK_MS = 250;
/**
 * Before the inbox is there it is asked this often, for as long as the list may
 * take to come: Gmail's top bar, which says it, is there up to a second
 * before the list, and the panel is listed as it was the last time from then
 * on (inboxNote.ts).
 */
export const ACCOUNT_SOON_MS = 50;

/**
 * Our screen on Gmail's page: our own list, the panel of bundles and the
 * header around it, what is on show, the keys. It
 * is one computation from how things stand, made again after anything
 * changed: in the core, in what the engine saw of Gmail's page, in
 * Gmail's address. Whoever hands the engine's words to the runner does so
 * through `during`: a word can change the core several times over, and
 * the screen is drawn once for it. The engine has to be started already,
 * so that it has heard of a change of address before the screen goes by
 * it. Whoever knows of a change in what the user set calls `update`.
 * `byHand`: bundles were switched on with the tab open (stage.ts). `notes`:
 * where it is noted how the screen stands, for the next tab (atHand.ts).
 */
export function startScreen(env: Env, core: Core, engine: GmailPort, asks: Asks, setup: Setup = PLAIN_SETUP, byHand = false, notes: Notes = notesAt(env)): Screen {
  const doc = env.doc;
  let on = true;
  /** Inside `during`: the screen is drawn when it is over. */
  let held = 0;
  let owed = false;
  /** Something our list is drawn from changed since it was last drawn: the core, or what the engine read of Gmail's rows. */
  let stale = true;
  /**
   * Gmail was looked at since. That is for every small thing on its page, and
   * mostly nothing our list is made of is another then: only where it is, the
   * list is drawn, which goes through all of its rows.
   */
  let seen = false;
  /** What the list was last drawn for, apart from the core: what is on show, and the engine's rows. */
  let made = '';
  const list = new List(core, withNoted(core, engine), env);
  const fold = new Fold(() => setup.prefs(), (collapsed) => setup.setPrefs({ collapsed }));
  /** The user folds the panel, or unfolds it. */
  const toggle = (): void => {
    fold.toggle();
    update();
  };
  const more = new MorePlace({
    visit: (view) => engine.leaveFor(() => engine.env.go('user', view, true, true)),
    at: () => env.hash(),
    options: (page) => asks.options(page),
    // (Until it is known which the user chose, none stand there.)
    views: () => (setup.prefsKnown() ? setup.prefs().views : []),
    off: () => setup.prefs().keysOff,
    changed: () => redraw(),
  });
  const width = new Width(
    env,
    () => setup.prefs().width,
    (to) => {
      stage.drag(to);
      update();
    },
    (to) => setup.setPrefs({ width: to }),
  );
  // (Before the keys of the list: one pressed on a button of it, or with its menu open, is the toolbar's.)
  const bar = new Toolbar(env, core, {
    gmails: () => engine.homeView(),
    drawn: (id) => engine.row(id) !== undefined || core.mail.isNoted(id),
    rowOf: (id) => list.rowOf(id),
    refresh: () => refresh(),
    label: () => void picker.open(),
    unseen: () => list.unseen || core.goesOnward,
    beside: () => stage.sideBySide,
    own: () => engine.gmails,
  });
  engine.gmails.finds = whereabouts(core.mail, core.commands);
  list.onSnooze = (id, at) => void bar.snooze(id, at);
  list.onMenu = (id, at) => bar.rowMenu(id, at);
  const around = new Around(core, {
    known: () => setup.settingsKnown(),
    // (From a view of Gmail's own: that stays a step of the tab's history, below the bundle's.)
    goHome: () => engine.goHome(true),
    fold: toggle,
    drag: (by) => width.drag(by),
    compose: () => (openCompose(engine.env), reply.newMessage()),
    pin: (label, on) => setup.setSettings((now) => ({ pinned: pinnedWith(now, label, on) })),
    // (The second click of a double click comes when the header names the next bundle already: nobody has seen that one yet.)
    clear: (op) => void (list.unseen || core.goesOnward || core.clear(op)),
    partKeys: () => {
      const off = setup.prefs().keysOff;
      return { ...(!off.includes('viewSent') && { sent: '⇧v' }), ...(!off.includes('viewAll') && { all: 'v' }) };
    },
    keys: () => asks.shortcuts?.says ?? null,
    turnOn: () => engine.leaveFor(() => asks.shortcuts?.turnOn()),
    ...(asks.old && { old: asks.old }),
  }, more, notes.home, bar);
  around.grey = notes.look.read()?.bundles ?? null;
  /** The user asked for a refresh, and what it can bring is not in yet. (Once it is, nobody waits for what is still read behind that.) */
  let reading = false;
  const refresh = (): void => {
    core.resort();
    reading = true;
    asks.refresh();
    redraw();
  };
  /** What the panel and the header were last drawn for, apart from the core: what is on show, the rail, the theme, the views at the panel's foot. */
  let drawn = '';
  /** There is more to read of all mail of a label. */
  const further = new Further(env, core);
  /** Gmail's mail is on show, or another app of Gmail's. */
  const other = new OtherApp(env, () => update());
  const viewHead = new ViewHead(env);
  const stage = new Stage(
    env,
    core,
    {
      homeView: () => engine.homeView(),
      atHome: () => engine.atHome(),
      get broken() {
        return engine.broken;
      },
      showing: () => engine.showing(),
      listed: () => engine.listed(),
      partly: () => engine.partly(),
      leaves: () => list.leaves,
      note: () => list.note(),
      before: () => list.before(),
      get staying() {
        return engine.staying;
      },
      app: () => other.look(),
      get arriving() {
        return engine.arriving;
      },
      get pictured() {
        return picture.on;
      },
      get picturedOf() {
        return picture.of;
      },
      get reopened() {
        return picture.is('again');
      },
      again: () => update(),
    },
    (frame) => {
      list.into(frame);
      further.into(frame);
      stale = true;
    },
    { known: () => setup.prefsKnown(), hidePane: () => setup.prefs().hideEmptyPane, width: () => setup.prefs().width, fold: (beside) => fold.stand(beside) },
    byHand,
  );
  /** Whether Gmail is on a trip: the email is up by itself again after it. */
  let away = (): boolean => false;
  /** The still picture of an email that stands in its place. */
  const picture = new Picture(env, { open: () => core.view.open, up: () => (away() || engine.moving ? null : engine.showing()) }, () => {
    steps.look();
    if (picture.look()) update();
  });
  /** From one email to the next, and through the one that is up. */
  const steps = new Reading(env, core, list, {
    showing: () => engine.showing(),
    moving: () => engine.moving,
    beside: () => stageOf(doc) === 'read-split',
  }, picture);
  const stay = new Stay(env, { open: () => core.view.open, showing: () => engine.showing(), mayLose: () => engine.mayLose }, picture, () => asks.rested?.());
  const rebuilt = new Rebuilt(env, { open: () => core.view.open, showing: () => (engine.moving ? null : engine.showing()), changes: (id) => core.commands.open().some((c) => c.ids.includes(id)) }, picture);
  /** The labels that were just taken off the email being read. */
  const headLabels = new HeadLabels(env);
  const reopen = new Reopen(env, core, picture);
  const unseen = new Unseen(env, core, {
    email: () => {
      if (stage.pictured) return engine.arrivesOn;
      if (picture.is('again')) return core.view.open;
      if (picture.on || !/^(read|native)/.test(stageOf(doc) ?? '')) return null;
      // (One the user has gone on from as it comes up is kept out of sight: reading.ts.)
      const up = engine.showing();
      return up === (core.view.open ?? core.view.guest) ? up : null;
    },
    alone: () => stageOf(doc) !== 'read-split',
  });
  /** A view of Gmail's own on show: whose the keys are beside it, and what they do there. */
  const beside = new Beside(env, core, () => engine.atHome());
  const theirs = new Theirs(env, (go) => engine.leaveFor(go));
  /** The screens in the tab's history, for the browser's Back. */
  const history = new Steps(engine.env, core, { atHome: () => engine.atHome(), arriving: () => engine.arriving !== null, away: () => away() || engine.moving, showing: () => engine.showing(), walked: () => engine.walked() }, notes.steps);
  // (With nothing left in the inbox Gmail's own list has its turn once the last row has left ours.)
  list.onRest = () => update();
  engine.arrives = () => stage.picture();
  /** The key's work, as things stand once the email it was pressed on is known. */
  const workOf = ({ key, shift }: ShownKey) => entryOf(core.view.open !== null ? (stage.sideBySide ? 'coming' : 'changing') : core.view.guest !== null ? 'guest' : 'list', key, shift, setup.prefs().keysOff);
  const shown = new ShownKeys({ pictured: () => (stage.pictured ? engine.arrivesOn : null), up: () => core.view.open ?? core.view.guest, act: (k) => void workOf(k)?.does(hands, false) });
  /** Gmail went somewhere by itself, and the key may be meant for what was there before: it is nobody's. (In the panel the keys are about our bundles.) */
  const nobodys = (k: ShownKey): boolean => {
    if (core.view.zone === 'panel' || !changesMail(k) || !engine.withholds()) return false;
    engine.onWords?.(NOT_DONE);
    // (What is typed behind it was for the box of the picker, or of Gmail's menu.)
    if (k.key === 'l' || k.key === 'v') reply.unopened();
    return true;
  };
  /** An email is seen and not known yet: a key that is about one is kept for it, and what is pressed after that with it. */
  const keep = (k: ShownKey, e: KeyboardEvent, m: KeyMode): boolean => (k.key === 'Escape' && engine.comeHome()) || (wantsNone(m, k.key) && engine.turnBack() && k.key === 'Escape') || nobodys(k) || reply.asks(e, k.key, m) || !!(entryOf('changing', k.key, k.shift, setup.prefs().keysOff) ?? (shown.some && entryOf('list', k.key, k.shift, setup.prefs().keysOff))) && shown.keep(k);
  const update = (): void => {
    if (!on) return;
    if (held) {
      owed = true;
      return;
    }
    beside.look();
    // (The row the user is on stays where it stands when the rows change their shape.)
    const at = core.view.open ?? core.view.cursor;
    reopen.before();
    stay.before();
    rebuilt.look();
    const mode = stage.update(at === null ? null : list.rowOf(at));
    const { open } = core.view;
    hideInbox(doc, open !== null && core.facts(open)?.inbox === false);
    headLabels.look((open !== null && core.facts(open)) || null);
    steps.look();
    picture.look();
    stay.look();
    unseen.look();
    // (Another app of Gmail's has the page: nothing of ours stands over that either.)
    if (mode === null) close();
    viewHead.look(mode, stage.dark);
    const places = stage.places;
    const fresh = !!places && around.into(places);
    note(mode);
    const look = `${mode}|${stage.empty}|${stage.rail}|${stage.dark}|${asks.shortcuts?.says}|${JSON.stringify(asks.old?.state)}|${more.views()}|${ours(mode) ? '' : viewAt(env.hash())}`;
    // (What our list has is not said around it before its rows are seen.)
    if (fresh || (!stage.waiting && (stale || seen || look !== drawn))) {
      drawn = look;
      if (!asks.brings()) reading = false;
      around.render(mode ?? 'native', stage.rail, stage.dark, reading, stage.empty);
    }
    const from = `${mode}|${engine.turn}`;
    if (stale || (seen && (from !== made || !!stage.reshaped || !list.stands))) {
      stale = false;
      made = from;
      list.render(stage.reshaped);
    } else if (seen) list.looked();
    seen = false;
    if (early && setup.prefsKnown()) {
      early = false;
      for (const { key, shift } of heldKeys(doc)) entryOf(core.view.zone === 'panel' ? 'panel' : 'starting', key, shift, setup.prefs().keysOff)?.does(hands, false);
    }
    // (The user has gone to the panel while the email the tab was opened on was still to come: they want no email now, as with a click on a bundle.)
    if (engine.arriving && core.view.zone === 'panel') engine.goHome();
    shown.look();
    answer(mode);
    awaitRow();
    further.look();
    history.look();
    asks.laidOut?.();
  };
  /** How our screen stands, for the first frame of the next tab (firstLook.ts). */
  const note = (mode: Mode | null): void => {
    if (mode === null || mode === 'boot' || core.resorting || !setup.prefsKnown() || !setup.settingsKnown()) return;
    const { width, collapsed, hideEmptyPane, autoCollapse } = setup.prefs();
    notes.look.keep({ width: collapsed ? null : width, card: cardOf(doc), shares: hideEmptyPane ? null : stage.shared, mail: stage.shared && { ...stage.shared, rail: collapsed || autoCollapse }, bundles: countedIn(core.bundles()), cards: core.groups(HOME) !== null });
  };
  /** The list has to be drawn again, not only what is on show. */
  const redraw = (): void => {
    stale = true;
    update();
  };
  const close = (): void => {
    picker.close();
    if (more.open) more.close();
    bar.close();
    notice.close();
  };
  /** Gmail may have other colours than before. */
  const recolor = (): void => {
    const was = stage.dark;
    stage.recolor();
    // Everyone who draws by the core draws once more: our list with what is around it, the label picker.
    if (stage.dark !== was) core.update(() => {});
  };
  /** Our list has no rows yet: it is only about to be there, or it is not known yet what is on Home, or those of the bundle on screen are on their way. */
  const starting = (): boolean => soon(doc) || (core.view.key === HOME && core.waiting) || core.bundleComes;
  /** The keys are still the first script's: until it is known which of them the user has turned off. */
  let early = true;
  /** What the user asked for before there were any, and the screen they asked it on. */
  let asked: { on: ViewKey; row: ThreadId | null; fn: () => void }[] = [];
  /** They pressed a key that did nothing for want of a row: what they ask for after it is about another row than they mean, and is not done. */
  let shut = false;
  /** It is done once there are. Not when there is none after all, when they have gone somewhere else meanwhile, or type something. */
  const answer = (mode: Mode | null): void => {
    if ((!asked.length && !shut) || mode === 'boot' || (ours(mode) && (starting() || core.astray))) return;
    const due = asked;
    asked = [];
    shut = false;
    if (!ours(mode) || !core.rows().length || typing(doc, { target: null })) return;
    // (From the row they were on: where that never came, it is about no other.)
    const { key, cursor } = core.view;
    for (const { fn } of due.filter((d) => d.on === key && (d.row === null || d.row === cursor))) if (core.view.key === key) fn();
  };
  /** The cursor waits for its row, with so many rows there: it does not wait for ever. */
  let rowDue: { rows: number; stop(): void } | null = null;
  const awaitRow = (): void => {
    const rows = (core.astray || (core.waitsFor !== null && core.rows().length)) && on ? core.rows().length : null;
    if (rows === (rowDue?.rows ?? null)) return;
    rowDue?.stop();
    rowDue = rows === null ? null : { rows, stop: env.after(ROW_MS, () => core.giveUp()) };
  };
  /** What the keys go by, as things stand at the moment of the key. */
  const keyMode = (): KeyMode => {
    update();
    if (viewerUp(env)) return 'off';
    if (more.open && panelOf(doc) === 'wide') return more.open;
    const s = stageOf(doc);
    if (s === 'list' || s === 'list-split' || soon(doc)) return core.view.open !== null || core.goesOnward ? 'coming' : core.view.zone === 'panel' ? 'panel' : core.astray === 'read' && !asked.length && !shut ? 'rowless' : starting() || core.astray ? 'starting' : 'list';
    // (Behind Gmail's empty card its list comes and goes: no key is for that.)
    if (engine.arriving === 'now') return 'changing';
    // (While Gmail's page is not as the engine knows it nothing of ours is there, the panel neither.)
    if (s === 'native' && panelOf(doc)) {
      if (core.view.guest !== null) return 'guest';
      if (stage.empty && !engine.moving) return core.view.zone === 'panel' ? 'panel' : 'empty';
      // (An email the tab was opened on was closed, and stays on show until Gmail's list is there.)
      if (engine.moving) return 'changing';
      return core.view.zone === 'panel' ? 'gmail-panel' : theirs.email() ? 'gmail-email' : 'gmail';
    }
    if (s !== 'read' && s !== 'read-split') return 'off';
    // Gmail's own keys are about the email in its reader: they get through only while that is the email being
    // read and Gmail is not on its way to another.
    if (engine.moving || engine.showing() !== core.view.open) return s === 'read' ? 'changing' : 'coming';
    return s === 'read' ? 'reading' : 'reading-split';
  };
  // (Before the keys of the list: while it is open it is the first to hear each of them.)
  const picker = new Picker(doc, core, engine.labels, { area: () => middleOf(doc), dark: () => stage.dark, beside: () => stage.sideBySide, reveal: () => list.reveal() });
  // (Archived with Gmail's own button, the email goes as it does with our key.)
  core.goes = () => (stage.sideBySide ? 'next' : 'list');
  /** What the keys do their work with. */
  const hands: Hands = {
    core,
    later: (fn) => {
      shut ||= !fn;
      if (fn && !shut) asked.push({ on: core.view.key, row: core.astray && core.view.cursor, fn });
    },
    beside: () => stage.sideBySide,
    fold: toggle,
    unfold: () => {
      fold.unfold();
      update();
    },
    refresh,
    pin: () => around.pin(core.view.key),
    label: () => picker.open(),
    unopened: () => reply.unopened(),
    gmails: (act) => bar.gmails(act),
    toolbar: () => bar.enter(),
    tick: (which) => bar.tickThose(which),
    unseen: () => list.unseen || core.goesOnward,
    reading: steps,
    // (Gmail goes there too, by the key itself, where its keys are turned on. It is a step of the tab's history all the same.)
    inbox: () => {
      engine.goHome(true);
      core.show(INBOX, 'list');
    },
    // (With Gmail's keys turned off nothing comes of it: should Gmail go there now, that is by itself.)
    allMail: () => {
      if (asks.shortcuts?.says !== 'off') engine.allMail();
    },
    home: () => engine.goHome(true),
    theirs,
    more,
  };
  const notice = new Notice(core, engine, (ms, fn) => env.after(ms, fn));
  // (Before the keys: what is typed for a reply whose box is still to come is none of ours.)
  const reply = new ReplyKeys(env, {
    // (Seen in its picture, not known yet: the one the tab was opened on. And one that was closed Gmail can have up a moment longer.)
    id: () => core.view.open ?? core.view.guest ?? (stage.pictured ? engine.arrivesOn : stageOf(doc) === 'native' && !engine.moving ? engine.showing() : null),
    there: () => !engine.moving && engine.showing() !== null && engine.showing() === (core.view.open ?? core.view.guest),
    keysOff: () => engine.keysOff(),
    menuComes: () => engine.gmails.moveComes,
    menuBox: () => engine.gmails.moveBox,
  });
  engine.gmails.typing = { asked: () => reply.menu(), keeps: (e) => reply.keepsForMenu(e) };
  // (Before the keys of the list: it goes by which of them they take.)
  const keysStay = new KeysStay(env);
  // (Before the keys: one pressed on the notice's own button is the notice's, not the list's.)
  const removeNotice = installNotice(doc, () => notice.close());
  const stops = [core.watch(redraw), installKeys(doc, keyMode, hands, () => setup.prefs().keysOff, keep), env.onHash(update)];
  keysStay.begin();
  stops.push(() => keysStay.stop());
  stops.push(core.watch(() => notice.take()));
  // The whole inbox has no entry in our panel: Gmail's own is the way to it.
  stops.push(onInboxClick(doc, () => core.show(INBOX, 'list')));
  // The search is emptied with its results on show: back to the bundle and the row it was started from, one step on in the history.
  stops.push(onSearchCleared(env, () => engine.goHome(true)));
  stops.push(onTheme(env, recolor), () => other.stop());
  stops.push(offHidden(env));
  stops.push(
    env.after(SLOW_MS, () => {
      stage.slow = true;
      update();
    }),
  );
  engine.onLook = () => {
    seen = true;
    update();
  };
  engine.onLeave = () => history.look();
  engine.keysOff = () => asks.shortcuts?.says === 'off';
  // (What z takes back by itself, too: Gmail's Undo of that would do what they have just undone. Back into the inbox
  // nothing else brings mail, so that is a z also where the tab before left it to this one, owed.ts.)
  engine.unasked = (cmd) => isJob(cmd) || ((c) => !!c && (!!c.mends || c.undoes !== undefined || c.op.type === 'inbox'))(core.commands.get(cmd));
  stops.push(awaitFirst(doc, redraw));
  const screen: Screen = {
    update,
    notice,
    close,
    get fresh() {
      return stay.fresh;
    },
    stay(is) {
      away = is;
      stay.begin();
    },
    recolor,
    down: () => list.down(),
    stoodAt: (id, down) => void (list.stood = { id, down }),
    during(fn) {
      held++;
      try {
        fn();
      } finally {
        if (!--held && owed) {
          owed = false;
          update();
        }
      }
    },
    stop() {
      if (!on) return;
      on = false;
      rowDue?.stop();
      engine.onLook = engine.onLeave = null;
      for (const s of stops.splice(0)) s();
      picker.stop();
      steps.stop();
      stay.end();
      rebuilt.stop();
      reopen.stop();
      engine.gmails.typing = null;
      reply.stop();
      unseen.stop();
      list.stop();
      further.stop();
      history.stop();
      width.stop();
      around.stop();
      bar.stop();
      beside.stop();
      viewHead.stop();
      stage.stop();
      hideInbox(doc, false);
      headLabels.stop();
      notice.stop();
      removeNotice();
    },
  };
  whole(update, screen.stop);
  return screen;
}

/** `start` runs. Should it fail, all that was begun is ended by `stop` before anyone hears of it: never half a screen, never a key taken for one that is not there. */
function whole(start: () => void, stop: () => void): void {
  try {
    start();
  } catch (e) {
    try {
      stop();
    } catch {
      // (It says what was wrong at the start: that comes first.)
    }
    throw e;
  }
}

/**
 * `kept`: where the user's settings are kept (the browser's synced storage,
 * in Gmail's tab). `byHand`: bundles were switched on with the tab open, and
 * Gmail's own page is on show.
 */
export function startApp(env: Wheel, outside: Outside, kept: Kept, byHand = false, notes: Notes = notesAt(env)): App {
  const doc = env.doc;
  let on = true;
  let screen: Screen | null = null;

  // ---- what the user set ----
  /** The bundle settings the core's lists were last made by. */
  let rules: PanelSettings | null = null;
  const settled = (): void => {
    // (An answer that came while the settings' own door was being made: nothing goes by them yet.)
    if (!on || rules === null) return;
    const now = stored.settings();
    const regroup = now !== rules;
    rules = now;
    if (!screen) {
      if (regroup) core.regroup();
      note.tell();
      return home.told();
    }
    screen.during(() => {
      note.tell();
      // Which labels are bundles changed: every list is as the settings say now.
      if (regroup) core.regroup();
      screen!.update();
    });
    home.told();
  };
  const stored = new Stored(kept, settled);
  rules = stored.settings();
  const core = new Core(
    () => stored.settings(),
    () => stored.prefs().autoAdvance,
  );

  const title = new Title(env);
  const engine: GmailPort = new GmailPort(
    env,
    (ev) => {
      who();
      if (!screen) return runner.handle(ev);
      screen.during(() => {
        runner.handle(ev);
        if (ev.type === 'rows' && ev.list === INBOX) owed.read(ev.stamp, ev.complete);
        elsewhere.heard(ev);
        screen!.update();
      });
      title.look();
    },
    () => core.mail.tick(),
  );
  const runner = new Runner(core, engine);
  core.lastMessage = (id) => engine.lastMessage(id);
  core.readsAtOnce = () => stored.prefs().markReadOnOpen;
  engine.noted = (id) => core.noted(id);
  engine.awaited = (id) => core.view.open === id;
  engine.rowless = () => core.rowDue !== null;
  /** Loaded anew the tab is on the screen it was on (lastView.ts). */
  const last = byHand ? null : notes.view.read();
  if (isBareInbox(env.hash())) {
    core.comeBack(last?.key ?? HOME, last?.cursor ?? null);
    if (core.view.key === HOME) core.await(true);
  } else if (last && last.key !== HOME && isHome(env.hash(), false) && pageOf(env.hash()) === null) {
    // (An email: beside it the mail of "View all" is not there yet. The bundle is.)
    core.comeBack(bundleOf(last.key), last.cursor);
  }
  const noteView = (down: number | null = null): void => {
    const { key, cursor, open, guest } = core.view;
    // (Before there are any rows the cursor is nowhere, and what was noted of it stands. So it does while it waits for its row.)
    if (core.rows().length || open || guest || key !== last?.key) notes.view.keep({ key, cursor: open ?? guest ?? cursor ?? core.waitsFor, bundle: shownBundle(core), ...(down === null ? {} : { down }) });
  };
  core.watch(() => noteView());
  const served = new Served(env, core);
  const home = new HomeSearch(env, core, runner, () => stored.settingsKnown());
  const elsewhere = new Elsewhere(env, core, runner, () => engine.numbers, () => stored.settings().hidden);
  const { now } = outside.clock;
  const owing = new OwedNotes(() => doc.defaultView?.localStorage, accountSlot(doc.location?.pathname ?? ''), outside.joins(), now);
  const owed = new Owed(core, runner, (id) => engine.lastMessage(id), owing, { now, after: env.after }, () => engine.arrivesOn, (id) => lastUp(doc, id));
  core.takenOut = (id) => owed.takes(id);

  // ---- what is written down for the options page ----
  const log = new LabelLog(kept, outside.clock, () => stored.prefs());
  const note = new InboxNote(env, core, kept, () => outside.clock.now(), () => stored.settingsKnown());
  engine.labels.onRead = (all) => note.labelsRead(all.map((l) => l.label).filter((l) => !CATEGORIES.has(l)));
  core.noteDue = () => note.due;
  core.noteSought = () => note.sought;
  core.watch(() => {
    for (const c of core.labelled()) log.add(c, about(c.id));
  });
  /** What the label log says of a conversation besides its labels. */
  const about = (id: ThreadId): About => {
    const row = engine.row(id);
    const f = core.facts(id);
    const short = (row && shortIn(row)) ?? shortId(id);
    const slot = accountSlot(doc.location?.pathname ?? '').slice(1);
    return { subject: f?.subject ?? '', from: (row && senderIn(row)) || (f?.senders.join(', ') ?? ''), link: short ? `https://mail.google.com/mail/u/${slot}/#all/${short}` : '' };
  };

  // ---- whose mail this is: the bundle settings are kept per account ----
  let account: string | null = null;
  let waiting: (() => void) | null = null;
  let early: (() => void) | null = null;
  const began = env.now();
  const use = (name: string): void => {
    account = name;
    early?.();
    waiting?.();
    waiting = null;
    stored.use(name);
    log.use(name);
    note.use(name);
    old.use(name);
    stops.push(emptyLeftovers(env, kept, name));
  };
  /** Gmail's page is asked whose it is, until it says. */
  const who = (): void => {
    if (!on || account !== null) return;
    const found = accountOf(doc);
    if (found !== null) return use(found);
    // The inbox is there and the page still does not say: it is asked a while longer (its account button can come
    // with nothing else that is noticed here), then the account's place in the address stands in.
    if (waiting) return;
    if (!engine.homeView()) {
      if (env.now() - began < SLOW_MS) early ??= env.after(ACCOUNT_SOON_MS, () => ((early = null), who()));
      return;
    }
    let left = ACCOUNT_WAIT_MS;
    const ask = (): void => {
      waiting = env.after(Math.min(ACCOUNT_ASK_MS, left), () => {
        waiting = null;
        if (!on || account !== null) return;
        left -= ACCOUNT_ASK_MS;
        const late = accountOf(doc);
        if (late !== null) use(late);
        else if (left > 0) ask();
        else use(accountSlot(doc.location?.pathname ?? ''));
      });
    };
    ask();
  };

  // ---- bringing Gmail's list up to date ----
  let cool: (() => void) | null = null;
  let wanted = false;
  /**
   * Not under the user's hands: Gmail is sent to its inbox and back for it, and
   * draws a list anew each time. A key was up to 0.2 s late meanwhile (live
   * 2026-12-30). So it waits until they pause (Quiet).
   */
  const freshen = (): void => {
    if (!on) return;
    wanted = !!cool || !quiet.still;
    if (wanted) return;
    engine.freshen();
    home.freshen();
    core.freshen();
    cool = env.after(FRESHEN_GAP_MS, () => {
      cool = null;
      if (wanted) freshen();
    });
  };
  let unread = unreadIn(doc.title, inboxName(doc)) ?? '';
  const retitled = (): void => {
    who();
    title.look();
    const now = unreadIn(doc.title, inboxName(doc));
    if (now === null || now === unread) return;
    unread = now;
    freshen();
  };
  let tick: (() => void) | null = null;
  const every = (): void => {
    tick = env.after(FRESHEN_EVERY_MS, () => {
      if (outside.visible()) woken();
      every();
    });
  };
  /** The tab is looked at (again): the screen is seen to as well, should anything have gone unnoticed. */
  const woken = (): void => {
    who();
    screen?.recolor();
    screen?.update();
    freshen();
  };

  // The title is not in the page yet when Gmail starts (seen live, 2026-12-24): its place is watched, not the title itself.
  // (Before the others hear that the tab is on show again: until then nobody's hands are in it, and the inbox is brought up to date at once. Gmail is at it, and goes on to the list the user looks at right after that.)
  const stops = [outside.onWake(() => (engine.anew(), quiet.back(), woken())), env.watch(doc.head ?? doc.documentElement, retitled), () => title.stop()];
  const rest = new LongRest(env.after, () => runner.rested());
  const quiet = new Quiet(env, { up: () => core.view.open, beside: () => stageOf(doc) === 'read-split' }, (is, ends) => {
    runner.quiet(is, ends);
    rest.quiet(is);
    if (is && wanted) freshen();
  });
  runner.leaves = (asked) => {
    if (!screen || quiet.refuses()) return false;
    // (Nobody is kept from an email in a tab that is out of sight, nor by what they asked for.)
    if (!runner.hidden && !asked && screen.fresh) return false;
    screen.stay(() => runner.away);
    return true;
  };
  stops.push(outside.onSight((seen) => (runner.seen(seen), quiet.sight(seen))), () => quiet.stop(), () => rest.stop());
  // (How our list stands is noted as the page goes: it can be scrolled with nothing else changed.)
  stops.push(outside.onSight((seen) => void (seen || noteView(screen?.down() ?? null))));
  stops.push(core.watch(() => owed.look()));
  // Gmail stands on the list the user looks at. (Noted as it goes there: the browser can throw the tab away, or copy it, without a word.)
  if (standsAhead(() => doc.defaultView!.sessionStorage)) engine.ahead.finds = lookedAt(core, runner, () => stored.settings());
  engine.owes = () => core.owes();
  engine.ahead.tells = (at) => noteErrand(() => doc.defaultView!.sessionStorage, at);
  engine.ahead.sight(outside.visible());
  const lookAhead = (): void => engine.ahead.look(onScreen(core));
  lookAhead();
  stops.push(core.watch(lookAhead), outside.onSight((seen) => engine.ahead.sight(seen)));
  let at = core.view.key;
  stops.push(core.watch(() => {
    if (core.view.key === at) return;
    at = core.view.key;
    if (at !== HOME) engine.wants();
  }));
  stops.push(core.watch(() => core.runsLow && !old.works && engine.readOn()));
  const refresh = (asked = false): void => {
    engine.anew();
    runner.refresh(asked);
    home.ask();
  };
  const old: OldMail = new OldMail(env, core, runner, kept, () => (inboxName(doc) === 'Inbox' && outside.rules) || null, outside.clock, () => screen?.update());
  const shortcuts = new Shortcuts(engine.env, () => engine.resting(), () => screen?.update());

  const stop = (): void => {
    if (!on) return;
    on = false;
    for (const s of stops.splice(0)) s();
    cool?.();
    tick?.();
    waiting?.();
    early?.();
    home.stop();
    elsewhere.stop();
    served.stop();
    shortcuts.stop();
    old.leave();
    note.stop();
    stored.stop();
    engine.stop();
    screen?.stop();
    owed.stop();
  };
  whole(() => {
    engine.start(!byHand);
    // (Before the keys of the screen, which let none of theirs go on: a trip is over before the key does its work.)
    quiet.start();
    screen = startScreen(env, core, engine, { refresh: () => refresh(true), brings: () => runner.brings, options: (page) => outside.options(account, page), laidOut: () => quiet.look(), rested: () => runner.wake(), shortcuts, old }, stored, byHand, notes);
    if (last?.cursor && last.down !== undefined) screen.stoodAt(last.cursor, last.down);
    who();
    refresh();
    every();
    shortcuts.start();
  }, stop);

  return {
    core,
    runner,
    engine,
    notice: screen!.notice,
    stored,
    refresh: () => refresh(true),
    leave(moves, done) {
      // (Whatever takes this app away before that is over, by `stop`, ends it.)
      if (on) stops.push(leave({ env, runner, engine, close: () => screen!.close(), stop }, moves, done));
    },
    stop,
  };
}
