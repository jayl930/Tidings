/**
 * Random use against Gmail's page as the engine reads it: the same run and
 * the same rules as against the model (lib/sim/randomRun.ts), with the
 * engine, the runner, the core and our screen all in it, and the screen's
 * own rules on top (screenRules.ts). The user moves about, reads,
 * ticks rows, archives, deletes, marks read and unread, stars and unstars,
 * labels (one conversation, or all that are ticked; labels mostly with the
 * picker and its keys), clears whole bundles with the key in the panel or
 * the header's buttons, takes it back with z (at once, or long after, once
 * or twice), clicks the stars and the buttons of rows, presses Gmail's g and
 * a letter, opens the menu of the panel (onScreen.ts), refreshes and wanders
 * off in Gmail, while mail comes in and changes elsewhere. Gmail's own label
 * menu is in sight at no moment of it, and neither is a conversation it was
 * sent to behind our list.
 *
 * TIDINGS_PAGE_SEEDS=300 npx vitest run lib/fakepage runs more of them,
 * TIDINGS_FROM=301 the next ones. One run with its last steps:
 * TIDINGS_ONE=59 (add ",paged" for an inbox of several pages and ",calm"
 * for a Gmail without habits). Several, each by itself:
 * TIDINGS_ONE="59 60,paged". With ",reload" the run ends with the tab loaded
 * anew in the middle of things (reload.ts), and the panel started from the note
 * of the tab before (reloadNote.ts). With ",tabs" Gmail splits the
 * inbox into tabs by category, with ",sections" into sections (parts.ts):
 * only asked for by name. So is ",clicks": the user right-clicks rows of our
 * list as well, and picks something in Gmail's menu for them (randomClicks.ts).
 * And ",backs": they press the browser's Back time and again, with an email up,
 * during a trip and from a list (randomBacks.ts).
 *
 * Gmail stands on the list the user looks at when nothing else is asked of it
 * (lib/engine/ahead.ts), as it does for everybody, in every other run: of each
 * seed in the one with one page or in the one with several (`isAhead`). In the
 * others it stays at its inbox, where what goes there and back again is seen
 * more clearly. A run by name does as it does here. ",ahead" has it there
 * whatever the seed, ",home" has it at the inbox. (The dice are the same either
 * way. Seeds named in comments from before 2026-12-27 mean the one with ",home".)
 *
 * With ",numbers" Gmail's menu has its numbers, and what they tell of mail
 * changed elsewhere is searched for (lib/app/elsewhere.ts): by name only, too.
 *
 * With TIDINGS_GATHERS=0 no run clears a bundle by way of a search, with 1 all
 * do (else three of four).
 */
import { describe, expect, it } from 'vitest';
import type { ViewKey } from '../core/types';
import { HOST_ID, PANEL, PANEL_ID, stageOf } from '../engine/column';
import { labelMenu, notice } from '../engine/dom';
import { STILL_ID } from '../engine/emailStill';
import { VEIL } from '../engine/menu';
import { PICKER_ID } from '../screen/picker';
import { cleared, run, theirsTaken, type Profile } from '../sim/randomRun';
import { onItsWayOut } from '../sim/unseen';
import { KEY } from '../widgets/panel';
import { keptBy } from './changed';
import { onScreen, press } from './onScreen';
import { tooLong } from './oneLonger';
import { ALL_QUIRKS, gmailLongId, legacyOf, NO_QUIRKS, type Quirks } from './page';
import { readersButton } from './hands';
import type { Parts } from './parts';
import { backInTrip, pressBack, pressedBack } from './randomBacks';
import { byRowMenu, rightClick } from './randomClicks';
import { byOwnHand, inMenu, noMenu, ownHand } from './randomHands';
import { picksInPanel, screenAtRest, screenRules, screenSight } from './screenRules';
import { reloaded, reloads } from './reload';
import { notes } from './reloadNote';
import type { TestPage } from './testPage';
import { pageWorld, type PageWorld } from './world';

// With the screen on the page a run takes twice as long as without: fewer of them by default, to keep `npm test` short.
const SEEDS = Number(process.env.TIDINGS_PAGE_SEEDS ?? 24);
const FROM = Number(process.env.TIDINGS_FROM ?? 1);
const ONE = process.env.TIDINGS_ONE?.split(' ').map((s) => s.split(','));
const STEPS = 200;
// (A run takes 5s on a quiet machine, and more than half a minute on GitHub's where two of these go at once: five of them
// did not come through in three minutes there. With every habit there are two runs for each seed. This is no more than a
// limit for the whole of it: a run that would never end is stopped by its own clock, see `drain` in lib/sim/sched.ts.)
const TIMEOUT = 120_000 + SEEDS * 120_000;

const AWAY = ['sent', 'search/in%3Asent', 'settings/general', 'label/A'];
/** How often Gmail made a change to several conversations at once, in all the runs so far (counted at each rest). */
let several = 0;
/** How often Gmail put a label on or took one off, and how often the user went through the picker to the end, in all the runs so far. */
let labelled = 0;
let picks = 0;
/** How often Gmail stood on another list than its inbox for the user as the rules were looked at, in all the runs so far. */
let stood = 0;

/** The user presses something of Gmail's: the mouse goes down and up on it, and the click follows. */
function mouse(page: TestPage, el: Element): void {
  const view = page.doc.defaultView as unknown as { MouseEvent: typeof MouseEvent };
  page.byUser(() => {
    for (const type of ['mousedown', 'mouseup', 'click']) if (el.isConnected) el.dispatchEvent(new view.MouseEvent(type, { bubbles: true, cancelable: true }));
  });
}

/** They type a key of Gmail's, with the numbers a browser gives its events. */
function key(page: TestPage, name: string): void {
  const view = page.doc.defaultView as unknown as { KeyboardEvent: typeof KeyboardEvent };
  const down = name === '!' ? 49 : name === 'Escape' ? 27 : name.toUpperCase().charCodeAt(0);
  page.byUser(() => {
    for (const type of name.length === 1 ? ['keydown', 'keypress', 'keyup'] : ['keydown', 'keyup']) {
      const init = { key: name, keyCode: type === 'keypress' ? name.charCodeAt(0) : down, bubbles: true, cancelable: true, composed: true };
      (page.doc.activeElement ?? page.doc.body).dispatchEvent(new view.KeyboardEvent(type, init as KeyboardEventInit));
    }
  });
}

/** Gmail's label menu is in sight, or a notice of Gmail's while our picker is up: which. (The document here keeps what it worked out about an element until that itself changes: so it does.) */
let looks = 0;
const seenOf = keptBy((doc) => {
  const seen = (el: Element | null): boolean => {
    el?.setAttribute('data-looked-at', String(++looks));
    return !!el && doc.defaultView!.getComputedStyle(el).visibility !== 'hidden';
  };
  if (seen(labelMenu(doc))) return "Gmail's label menu is in sight";
  return doc.getElementById(PICKER_ID) && seen(notice(doc)) ? "Gmail's notice is in sight beside the label picker" : null;
});
/** Neither is. */
function menuUnseen(doc: Document): void {
  const wrong = seenOf(doc);
  if (wrong) throw new Error(wrong);
}

/** Two in five are in another tab than Primary: which, their number says. (With sections nothing goes by it.) */
const categoryOf = (id: string): string | undefined => ({ 0: 'Social', 1: 'Promotions' })[Number(id.split(':')[1]) % 5];
/** How Gmail splits the inbox in a run that was asked for by name. */
const partsOf = (one: readonly string[]): Parts | undefined => (one.includes('tabs') ? 'tabs' : one.includes('sections') ? (['important', 'unread', 'starred'] as const)[Number(one[0]) % 3] : undefined);

/** Whether Gmail stands on the list the user looks at in this run. (By fours, for the layout goes by twos, and other habits by threes and fives.) */
const isAhead = (seed: number, paged: boolean): boolean => (Math.floor(seed / 4) % 2 === 1) !== paged;

/** What is only asked for by name, or for a few runs. `ahead`: Gmail stands there, or not, whatever the seed says. */
interface Kind {
  divided?: Parts;
  reload?: boolean;
  clicks?: boolean;
  numbers?: boolean;
  backs?: boolean;
  ahead?: boolean;
}
/** One run of random use. */
const use = (quirks: Quirks, seed: number, paged: boolean, o: Kind = {}): void => run(page(quirks, { ahead: isAhead(seed, paged), ...o }), seed, paged, STEPS);

/** Gmail's page with these habits, the engine reading it. */
const page = (quirks: Quirks, { divided, reload = false, clicks = false, ahead = false, numbers = false, backs: goesBack = false }: Kind): Profile => ({
  ...(reload ? { leaves: reloads(quirks, ahead) } : {}),
  // What the engine does to mail so far: one conversation or several at once, with Gmail's own buttons.
  acts: ['archive', 'trash', 'read', 'star', 'label'],
  ticksMany: true,
  // The list is back 0.1-0.4s after Gmail's Back button.
  backMs: 450,
  // The user can press Gmail's Back on an email our screen shows (Gmail's reader is on screen for that email
  // alone), and while Gmail is not on its way back to the list already: then the press changes nothing. Nor while it
  // is about to leave the email by itself, for a change to it: that it left is then taken for Gmail's own doing.
  // (With no email up there is nothing of its reader in sight: behind our list Gmail may be on its way to one.)
  readerUp(w) {
    const gmail = w.gmail as TestPage;
    return gmail.opened !== null && (w.core.view.open ?? w.core.view.guest) === gmail.opened && w.runner.showing() === gmail.opened && !gmail.leaving && !/^inbox(\/p\d+)?$/.test(gmail.address);
  },
  // The button over the email, or the browser's Back where that leads to the list.
  back(w) {
    const gmail = w.gmail as TestPage;
    const button = readersButton(gmail, '19');
    if (button && w.sched.now % 2) mouse(gmail, button);
    else gmail.back();
  },
  theirs: (w) => ((w as PageWorld).engine.atHome() ? null : (w.gmail as TestPage).address),
  finds: (w, list) => (w.gmail as TestPage).finds(list),
  // Ids as Gmail makes them: the engine works the address of an email out from its id.
  id: (n) => 'thread-f:' + (1000 + n),
  // Every other run has Gmail in its split layout: our list then stands beside the email, and in half of those
  // the user keeps the empty pane beside the list to begin with. One in five is a tab opened with no address at all.
  // One in three has the panel never folding beside an email, one in seven has it folded by hand to begin with.
  // Every other one has Gmail's keys on, one in three has several kinds of star, one in five shows no importance markers.
  make(mails, o) {
    const w = pageWorld(mails, {
      ...(reload ? { owes: true, notes: {} } : {}),
      // (Many conversations go by way of a search, lib/core/gather.ts. In one run of four they go the old way: that is what is left where nothing comes of the search.)
      gathers: process.env.TIDINGS_GATHERS ? process.env.TIDINGS_GATHERS !== '0' : o.seed % 4 !== 1,
      seed: o.seed,
      page: o.page,
      quirks,
      grouping: o.grouping,
      before: o.before,
      screen: true,
      split: o.seed % 4 >= 2,
      prefs: { hideEmptyPane: o.seed % 4 !== 3, autoCollapse: o.seed % 3 !== 0, collapsed: o.seed % 7 === 3, autoAdvance: o.goesOn },
      at: o.seed % 5 === 0 ? '' : undefined,
      knowsKeys: true,
      standsAhead: ahead,
      numbers,
      unmarked: o.seed % 5 === 2,
      divided,
      categories: divided && Object.fromEntries(mails.flatMap((f) => (categoryOf(f.id) ? [[f.id, categoryOf(f.id)!]] : []))),
    });
    if (divided) {
      const { gmail } = w;
      const arrive = gmail.arrive.bind(gmail);
      gmail.arrive = (f) => {
        if (categoryOf(f.id)) gmail.category.set(f.id, categoryOf(f.id)!);
        arrive(f);
      };
    }
    if (reload) w.gmail.numbered();
    w.gmail.keys = o.seed % 2 === 1;
    w.gmail.kinds = o.seed % 3 === 2 ? 3 : 1;
    return w;
  },
  // A click on the bundle's row in the panel, as the page has it. (Where the panel is not there, the core is told.)
  pick(w, key) {
    const doc = (w.gmail as TestPage).doc;
    const row = doc.documentElement.hasAttribute(PANEL) ? [...(doc.getElementById(PANEL_ID)?.shadowRoot?.querySelectorAll(`[${KEY}]`) ?? [])].find((r) => r.getAttribute(KEY) === key) : undefined;
    if (!row) return w.core.show(key, 'list');
    picksInPanel(w as PageWorld);
    row.dispatchEvent(new doc.defaultView!.MouseEvent('click', { bubbles: true, cancelable: true }) as unknown as Event);
  },
  // e or d, or a click on one of the header's buttons, where the bundle has them. (Where our list is not on show the core is told.)
  clear(w, how, dice) {
    const doc = (w.gmail as TestPage).doc;
    if (!['list', 'list-split'].includes(stageOf(doc) ?? '')) return void w.core.clear({ type: how });
    const was = w.core.passage;
    const button = dice() < 0.4 ? doc.querySelector(`#${HOST_ID} .tidings-head`)?.shadowRoot?.querySelector(`[aria-label="${how === 'archive' ? 'Archive all' : 'Trash all'}"]`) : undefined;
    button?.dispatchEvent(new doc.defaultView!.MouseEvent('click', { bubbles: true, cancelable: true }) as unknown as Event);
    // (A click does nothing while the bundle has not come in yet after the one before.)
    if (w.core.passage === was) press(w as PageWorld, how === 'archive' ? 'e' : 'd');
  },
  // v, where our list has the keys or the panel beside it. (Where it is not on show the core is told.)
  viewAll(w) {
    if (['list', 'list-split'].includes(stageOf((w.gmail as TestPage).doc) ?? '')) press(w as PageWorld, 'v');
    else w.core.viewAll();
  },
  ours: (w) => (w as PageWorld).engine.atHome(),
  // l, a letter or two that find one label, Enter, on to the next one or Esc: as fast as keys can come, or slower.
  label(w, dice, pass) {
    const doc = (w.gmail as TestPage).doc;
    const gap = [0, 0, 20, 120, 400][Math.floor(dice() * 5)]!;
    const keys = ['l'];
    do keys.push(...['a', 'b', 'x', 'y', 'c/x', 'c/y'][Math.floor(dice() * 6)]!, 'Enter', ...(dice() < 0.2 ? ['Enter'] : []));
    while (dice() < 0.3);
    keys.push('Escape');
    const pressed: string[] = [];
    for (const key of keys) {
      // (It is not there where nothing of ours is on show, and goes when its conversations do.)
      if (key !== 'l' && !doc.getElementById(PICKER_ID)) return `${pressed.join(' ')}, and it is not up`;
      press(w as PageWorld, key);
      pressed.push(key);
      if (gap) pass(gap);
    }
    picks++;
    return `${pressed.join(' ')} (${gap}ms from key to key)`;
  },
  picking: (w) => (w.gmail as TestPage).doc.getElementById(PICKER_ID) !== null,
  onScreen: (w, dice, pass, change) => onScreen(w as PageWorld, dice, pass, change),
  check(w) {
    const gmail = w.gmail as TestPage;
    if ((w as PageWorld).engine.ahead.rests) stood++;
    screenRules(w as PageWorld);
    // The browser's Back shows something of the user's (lib/app/steps.ts): a screen of ours, an email they had up, or
    // whatever they or Gmail itself had the tab at. Never where Gmail was sent behind our list.
    backs(w as PageWorld);
    const long = tooLong(gmail.tab);
    if (long) throw new Error(`${long}: ${steps(gmail)}`);
  },
  // Gmail's reader is on show with the email they are on, or a still picture stands in its place. (Or they have sent Gmail on from it.)
  sees(w) {
    const { gmail, core } = w as PageWorld;
    const on = core.view.open ?? core.view.guest;
    const out = on !== null && gmail.opened === on && onItsWayOut(gmail.address, [gmailLongId(on), legacyOf(on)]);
    const perhaps = out || gmail.doc.getElementById(STILL_ID) !== null;
    return { id: perhaps || (/^(read|native)/.test(stageOf(gmail.doc) ?? '') && gmail.onShow === 'reader' && gmail.opened === on) ? on : null, perhaps };
  },
  moment(w) {
    screenSight(w as PageWorld);
    menuUnseen((w.gmail as TestPage).doc);
  },
  atRest(w) {
    screenAtRest(w as PageWorld);
    // Nor would Back change nothing: a step an email left behind goes once it is closed.
    if ((w.gmail as TestPage).tab.spare()) throw new Error(`the browser's Back would change nothing: ${steps(w.gmail as TestPage)}`);
    const { doc } = w.gmail as TestPage;
    if (labelMenu(doc) || doc.documentElement.hasAttribute(VEIL)) throw new Error("the engine is not done with Gmail's label menu");
    const ticks = (w.gmail as TestPage).ticks();
    if (ticks.length) throw new Error(`rows are left ticked in Gmail's own list: ${ticks.join(' ')}`);
    const pressed = (w.gmail as TestPage).outOfSight;
    if (pressed.length) throw new Error(`something was pressed that is not on show: ${pressed.join(', ')}`);
    several += w.gmail.did.filter((d) => d.ids.length > 1 && d.op.type !== 'inbox').length;
    labelled += w.gmail.did.filter((d) => d.op.type === 'label').length;
  },
  // Our screen takes the failures out of the core: what the user was told is what its notice said.
  told: (w) => (w as PageWorld).screen!.notice.told.map((n) => n.command.id),
  /**
   * The user goes somewhere else in Gmail (another list, the settings), or to an email by its address or the
   * browser's Forward, or comes back to the inbox, or comes back to the tab, or sets the empty pane beside the list the other way, or folds or unfolds the panel (on the
   * options page, or in another tab). Nobody looks at the page before it has heard of another address: the browser
   * says so at once.
   */
  extra(w, dice) {
    const gmail = w.gmail as TestPage;
    const pw = w as PageWorld;
    const roll = dice();
    const visit = (hash: string): void => {
      gmail.visit(hash);
      went.set(gmail, { step: gmail.tab.steps.at()!, key: w.core.view.key, way: w.core.passage });
      w.sched.advance(0);
    };
    if (roll < 0.3) {
      pw.engine.freshen();
      return 'the user comes back to the tab';
    }
    if (roll < 0.4 && gmail.split) {
      pw.prefs = { ...pw.prefs, hideEmptyPane: !pw.prefs.hideEmptyPane };
      pw.screen?.update();
      return `the user sets the empty pane beside the list to ${pw.prefs.hideEmptyPane ? 'hidden' : 'kept'}`;
    }
    if (roll < 0.5) {
      pw.prefs = { ...pw.prefs, collapsed: !pw.prefs.collapsed };
      pw.screen?.update();
      return `the user ${pw.prefs.collapsed ? 'folds' : 'unfolds'} the panel`;
    }
    if (roll < 0.7) {
      if (dice() < 0.25) {
        // The browser's Back, from our list. (From an email it is in `back` above. Which of the two the clock says, not
        // the dice: a seed goes its way as before in all the rest.)
        if (w.sched.now % 2 && gmail.step > 0 && w.core.view.open === null && w.core.view.guest === null) {
          gmail.browserBack();
          w.sched.advance(0);
          return `the browser's Back, to ${pw.engine.atHome() ? w.core.view.key : gmail.address}`;
        }
        gmail.browserForward();
        w.sched.advance(0);
        return "the browser's Forward";
      }
      // Whichever there is, in the inbox or not, and now and then one Gmail does not know.
      const all = [...gmail.box.keys()];
      const id = all[Math.floor(dice() * all.length)]!;
      const known = dice() < 0.9;
      visit('inbox/' + (known ? gmailLongId(id) : 'FMfcgzNothing'));
      return `the user goes to the address of ${known ? id : 'an email that is none'}`;
    }
    // (Where our screen stands, Gmail is at its inbox for the user, wherever it is behind that.)
    const away = !pw.engine.atHome();
    const to = away ? 'inbox' : AWAY[Math.floor(dice() * AWAY.length)]!;
    visit(to);
    return `the user goes to ${to} in Gmail`;
  },
  // The user's own hand on Gmail's buttons, menus and keys (randomHands.ts).
  hand(w, dice, pass) {
    if (clicks && dice() < 0.5) return rightClick(w as PageWorld, dice, pass, { mouse, key });
    return ownHand(w as PageWorld, this.readerUp!(w), dice, pass, { mouse, key });
  },
  // (And what they press before anything else, in the runs that are for that.)
  inFront: (w, dice) => inMenu(w as PageWorld, dice, { mouse, key }) ?? (goesBack ? pressBack(w as PageWorld, dice) : undefined),
  ...(goesBack ? { inQuiet: (w, did) => backInTrip(w as PageWorld, did) } : {}),
  settle(w) {
    const gmail = w.gmail as TestPage;
    // What the user went to last may not be up yet, with what was there before still on show: an email, or a view of Gmail's
    // own. It would come up with nobody there to leave it.
    const up = w.runner.showing();
    const email = /^inbox\/[^p]/.test(gmail.address) && (up === null || gmail.address !== 'inbox/' + gmailLongId(up));
    const view = !gmail.history[gmail.step]!.ours && !/^(inbox|$)/.test(gmail.address);
    if (!(w as PageWorld).engine.atHome() || email || view) gmail.visit('inbox');
    noMenu(w as PageWorld, { mouse, key });
  },
});

/** What the browser's Back would show in a run, and what the step below is where it is none of the user's. */
const had = new WeakMap<TestPage, Set<string>>();
/** The step of the tab's history the user went to last by themselves, and our screen then, or where that went by itself since. */
const went = new WeakMap<TestPage, { step: string; key: ViewKey; way: PageWorld['core']['passage'] }>();
/**
 * The step below is that one, at the address they went to, and they have gone to no other screen of ours since: an email opened
 * before that view was in has it below, and Back undoes what they went to last (lib/app/steps.ts). Seeds "1760,paged", "9014,paged".
 */
function wentBelow({ gmail, core }: PageWorld): boolean {
  const last = went.get(gmail);
  if (last && core.passage !== last.way) {
    if (core.passage?.from === last.key) last.key = core.passage.to;
    last.way = core.passage;
  }
  const { tab, history, step } = gmail;
  return !!last && last.step === tab.steps.below() && last.key === core.view.key && history[step - 1]!.hash === tab.madeFor(step - 1);
}
function backs(w: PageWorld): void {
  const { gmail, core, runner } = w;
  if (!had.has(gmail)) had.set(gmail, new Set());
  const theirs = had.get(gmail)!;
  // (Up, or asked for: the user can go on before it is there.)
  for (const id of [runner.showing(), core.view.open, core.view.guest]) if (id !== null) theirs.add(gmailLongId(id));
  const { tab, history, step } = gmail;
  const to = tab.sentTo(step - 1);
  const wrong = to !== null && !theirs.has(to.replace(/^.*\//, ''));
  const below = wentBelow(w);
  if (wrong || !(gmail.backLeadsToList() || below)) throw new Error(`the browser's Back would lead to ${history[step - 1]?.hash ?? 'nothing'}, which is not the user's: ${steps(gmail)}`);
}
/** The tab's history, for a message. */
const steps = ({ tab, history, step }: TestPage): string => history.map((h, i) => `${h.ours ? 'ours ' : ''}${tab.holds(i) ? 'a screen ' : ''}${h.hash}${i === step ? ' <' : ''}`).join(', ');

describe.runIf(ONE)('one run', () => {
  for (const one of ONE ?? []) {
    it(`seed ${one}`, { timeout: 60_000 }, async () => {
      await breathe();
      const stands = one.includes('ahead') ? { ahead: true } : one.includes('home') ? { ahead: false } : {};
      use(one.includes('calm') ? NO_QUIRKS : ALL_QUIRKS, Number(one[0]), one.includes('paged'), { divided: partsOf(one), reload: one.includes('reload'), clicks: one.includes('clicks'), numbers: one.includes('numbers'), backs: one.includes('backs'), ...stands });
    });
  }
});

/**
 * Lets the test runner breathe after each seed: a long sweep in one go keeps it from hearing of its own worker,
 * and what a page's look-ups remember is only let go of between two turns of the event loop: ten runs in one
 * turn came to more than 3.5 GB.
 */
const breathe = () => new Promise<void>((done) => setImmediate(done));

describe.skipIf(ONE)('random use against the page the engine reads', () => {
  it(`Gmail on its best behaviour, ${SEEDS} runs`, { timeout: TIMEOUT }, async () => {
    for (let seed = FROM; seed < FROM + SEEDS; seed++) {
      use(NO_QUIRKS, seed, seed % 2 === 0);
      await breathe();
    }
  });

  it(`Gmail with every habit it has, ${SEEDS} runs with the inbox on one page and ${SEEDS} with it on several`, { timeout: TIMEOUT }, async () => {
    for (let seed = FROM; seed < FROM + SEEDS; seed++) {
      use(ALL_QUIRKS, seed, false);
      // (In between as well: two in one go were more than the minute the test runner waits for a word of its worker.)
      await breathe();
      use(ALL_QUIRKS, seed, true);
      await breathe();
    }
  });

  it(`the tab loaded anew in the middle of it, ${SEEDS} runs`, { timeout: TIMEOUT }, async () => {
    for (let seed = FROM; seed < FROM + SEEDS; seed++) {
      use(ALL_QUIRKS, seed, seed % 2 === 0, { reload: true });
      await breathe();
    }
    expect(reloaded.tabs).toBeGreaterThan(SEEDS - 1);
    if (SEEDS < 20) return;
    const what = `of ${JSON.stringify(reloaded)}, ${JSON.stringify(notes)}`;
    expect(reloaded.archives, what).toBeGreaterThan(SEEDS / 4);
    // (All else the user did that Gmail had not made yet.)
    if (SEEDS >= 24) expect(reloaded.others, what).toBeGreaterThan(0);
    // (Every kind of note was there, and bundles were cleared with only some of their mail known.)
    for (const kind of ['as it was', 'an older one', 'of another account', 'of other bundles', 'none']) expect(notes[kind] ?? 0, `${kind}, ${what}`).toBeGreaterThan(0);
    expect(notes['cleared with some of it unknown'] ?? 0, what).toBeGreaterThan(0);
  });

  // (A few of them, and none where only a part of the seeds is asked for: more are run by name, ",clicks".)
  it.skipIf(SEEDS < 20)('the user right-clicks rows of our list as well, a few runs', { timeout: TIMEOUT }, async () => {
    for (let seed = FROM; seed < FROM + 7; seed++) {
      use(ALL_QUIRKS, seed, seed % 2 === 0, { clicks: true });
      await breathe();
    }
    const { 'no menu': none = 0, ...menus } = byRowMenu;
    expect(Object.values(menus).reduce((a, b) => a + b, 0), `and ${none} times there was no menu`).toBeGreaterThan(6);
    expect(Object.keys(menus).length).toBeGreaterThan(4);
  });

  // (The same: more of them by name, ",backs". Of these 3 is the one in which Gmail has left the email by itself as Back is pressed.)
  it.skipIf(SEEDS < 20)("the user presses the browser's Back time and again, a few runs", { timeout: TIMEOUT }, async () => {
    for (let seed = FROM; seed < FROM + 3; seed++) {
      use(ALL_QUIRKS, seed, seed % 2 === 1, { backs: true });
      await breathe();
    }
    expect(pressedBack.email + pressedBack.trip, JSON.stringify(pressedBack)).toBeGreaterThan(6);
  });

  // (Seven a seed on the whole, but one can have none at all: how many is asked where there are enough of them, as in the
  // ordinary run, and that there are any where a part of GitHub's checks has a few seeds. The long checks go seed by seed
  // in groups of five, and what is left of a group once one of them has failed.)
  it.skipIf(SEEDS < 3)('several conversations were changed at once in these runs, whole bundles cleared and brought back, and labels put on and taken off, time and again', () => {
    const many = SEEDS < 20 ? 0 : SEEDS;
    expect(several).toBeGreaterThan(many);
    expect(cleared.bundles).toBeGreaterThan(many);
    if (many) expect(cleared.back).toBeGreaterThan(0);
    expect(labelled).toBeGreaterThan(many * 3);
    expect(picks).toBeGreaterThan(many * 3);
  });

  // (The same: one seed can have no Undo at all, 1180.)
  it.skipIf(SEEDS < 3)("the user did things with Gmail's own buttons, menus and keys in these runs, took them back with Gmail's Undo, and with z", () => {
    const times = Object.values(byOwnHand).reduce((a, b) => a + b, 0);
    expect(times).toBeGreaterThan(SEEDS * 3);
    expect(byOwnHand.Undo ?? 0).toBeGreaterThan(0);
    expect(theirsTaken.back).toBeGreaterThan(0);
  });

  it.skipIf(SEEDS < 3)('Gmail stood on the list the user looked at in these runs, time and again', () => {
    expect(stood).toBeGreaterThan(SEEDS);
  });

  it('a run comes out the same from the same seed', () => {
    const record = () => {
      const w = pageWorld(
        Array.from({ length: 9 }, (_, i) => ({ id: 'thread-f:' + (100 + i), inbox: true, unread: true, starred: false, important: false, attachment: false, labels: [], labelColors: {}, senders: ['S'], subject: 's' })),
        { seed: 42, page: 4, quirks: ALL_QUIRKS },
      );
      w.runner.refresh();
      w.sched.advance(4000);
      w.core.open('thread-f:103');
      w.sched.advance(3000);
      w.gmail.arrive({ id: 'thread-f:900', inbox: true, unread: true, starred: false, important: false, attachment: false, labels: [], labelColors: {}, senders: ['S'], subject: 'new' });
      w.core.close();
      w.sched.drain();
      const out = w.said.map((e) => JSON.stringify(e));
      w.dispose();
      return out;
    };
    const first = record();
    expect(record()).toEqual(first);
    expect(first.length).toBeGreaterThan(5);
  });
});
