/**
 * Random use against a stand-in for Gmail. A run is a few hundred random
 * things a user does (move, tick, open, archive, label, z, switch bundle
 * by a click or with the keys in the panel, clear a whole bundle, go to
 * Home and set its sections), at random speed, while Gmail answers late,
 * keeps rows, drops actions and the mailbox changes from outside. After
 * every step the rules below must hold, and whenever everything comes to
 * rest the screen must be Gmail's mailbox, and Gmail's mailbox what the
 * keys said.
 *
 * The same run goes against either stand-in: the model of Gmail that
 * speaks the Port (fakeGmail.ts), which tests the core, and the page the
 * engine reads (lib/fakepage), which tests the engine with it. The rules
 * are written against what both offer (truth.ts).
 *
 * A failure prints its seed and the last steps: the same seed runs the same
 * way again.
 */
import { expect } from 'vitest';
import { inView, type Grouping } from '../core/bundles';
import type { Core } from '../core/core';
import { canGather, FROM } from '../core/gather';
import { DEFAULT_HOME, isSearch, planOf, sectionOf, type HomeSection } from '../core/home';
import { applyOp, aspect, CATEGORIES, inverse, isNoop } from '../core/ops';
import type { PanelSettings } from '../core/panel';
import type { PortEvent } from '../core/port';
import type { Runner } from '../core/runner';
import type { Then } from '../core/view';
import { allOf, allView, BY_ID, bundleOf, HOME, INBOX, labelView, NO_LABEL, type Command, type Facts, type ListKey, type Op, type ThreadId, type ViewKey } from '../core/types';
import { atHand } from './atHand';
import { keptRight } from './keptRight';
import { keysDue, ownView } from './lentKeys';
import { BY_MESSAGE, madeBefore } from './madeBefore';
import { outdone, Stood, takenBack, undoneSince } from './outdone';
import { rng, type Sched } from './sched';
import type { Truth } from './truth';
import { TripLooks } from './tripLooks';
import { Undone } from './undone';
import { SeenMail, stillUp, takenIn, unreadSince } from './unseen';
import { mail, type Call } from './world';

/** How many of the last steps a failure prints. */
const TAIL = Number(process.env.TIDINGS_TAIL ?? 60);
const LABELS = ['A', 'B', 'C/x', 'C/y'];

/** Sections a user may have set on Home: the ones it comes with, none, some of the inbox alone, one by a label, and two a row cannot answer for. */
const section = (name: string, query: string): HomeSection => ({ id: name.toLowerCase(), name, query });
const HOMES: readonly (readonly HomeSection[])[] = [
  DEFAULT_HOME,
  [],
  [section('New', 'is:unread in:inbox')],
  [section('Letters', 'label:a -is:unread'), section('Starred', 'is:starred')],
  [section('Starred', 'is:starred'), section('Boss', 'from:boss')],
  [section('Boss', '{from:boss is:important} in:inbox'), section('Read', 'is:read has:nouserlabels')],
];

/** A stand-in for Gmail with the core and the runner wired to it. */
export interface Stack {
  sched: Sched;
  gmail: Truth;
  core: Core;
  runner: Runner;
  /** The user sets something about the bundles or about Home. */
  set(change: Partial<PanelSettings>): void;
  dispose?(): void;
}

/** What a run goes against. */
export interface Profile {
  /**
   * The stack, wired up. Nothing has been read yet. `page`: rows of the inbox on one page of Gmail's (0: all).
   * `goesOn`: after a bundle is emptied the screen goes on to the next one.
   */
  make(mails: readonly Facts[], o: { seed: number; page: number; grouping: Grouping; goesOn: boolean; before: (call: Call) => void }): Stack;
  /**
   * The keys that change mail are pressed too. False while the stack only
   * reads and shows; a list of changes while it makes only those (z is
   * pressed then as well).
   */
  acts: boolean | readonly Op['type'][];
  /** The user mostly ticks a few rows in one go, and often changes them right then: a run then has many changes to several conversations at once. */
  ticksMany?: boolean;
  /** How long Gmail takes at most to be out of its reader once its Back button was pressed. 0: it is at once. */
  backMs: number;
  /** The view of Gmail's own that is on show (Sent, a search), if one is: the keys are Gmail's from the moment it comes up, also where they were with the panel. Left out: there are none. */
  theirs?(stack: Stack): string | null;
  /** Gmail's reader is up in a way that lets the user press its Back button. Left out: whenever it shows an email. */
  readerUp?(stack: Stack): boolean;
  /** They press it, where the stack has one on a page. Left out: Gmail is told directly. */
  back?(stack: Stack): void;
  /** What a search of Gmail's shows: its first page. */
  finds(stack: Stack, list: ListKey): Facts[];
  /** A conversation's id, from its number in the run. */
  id?(n: number): ThreadId;
  /** Something only this stack's user can do. Says what it did, for the trace; nothing when there was nothing to do. */
  extra?(stack: Stack, dice: () => number): string | undefined;
  /**
   * The user does something with Gmail's own buttons, menus or keys, or takes it back with Gmail's own Undo; `pass`
   * is for the time in between. Says what they did, for the trace; nothing when there was nothing to press.
   */
  hand?(stack: Stack, dice: () => number, pass: (ms: number) => void): string | undefined;
  /**
   * Something of Gmail's stands in front of the user and has the keys (a menu they asked for a while ago): they are
   * done with it before they do anything else. Says what they did; nothing when there is none.
   */
  inFront?(stack: Stack, dice: () => number): string | undefined;
  /** The user touches nothing from now on for a while. What they do meanwhile that the page does not hear of (the browser's own Back) is done some time later, and told by `did`. */
  inQuiet?(stack: Stack, did: (what: string) => void): void;
  /** The user clicks a bundle in the panel, where the stack has one on a page. Left out: the core is told directly. */
  pick?(stack: Stack, key: ViewKey): void;
  /**
   * The user clears the whole bundle on screen, with the keys in the panel: with the key, or the header's button.
   * Left out: the core is told directly.
   */
  clear?(stack: Stack, how: 'archive' | 'trash', dice: () => number): void;
  /**
   * The user labels with the stack's own label picker, key after key, with
   * `pass` for the time from one to the next. Says what was pressed, for
   * the trace. Left out: the core is told directly.
   */
  label?(stack: Stack, dice: () => number, pass: (ms: number) => void): string;
  /** That picker is up at this moment. */
  picking?(stack: Stack): boolean;
  /**
   * What the user does on this stack's own page, with the mouse or with keys
   * that are about no mail. `pass`: time goes by. `change`: a click on
   * something of a row, which `clicks` does, that makes this change to its
   * conversation and to no other. Says what it did, for the trace; nothing
   * when there was nothing to do.
   */
  onScreen?(stack: Stack, dice: () => number, pass: (ms: number) => void, change: (op: Op, id: ThreadId, clicks: () => void) => void): string | undefined;
  /** More rules that hold whenever the user has done something or some time has passed. */
  check?(stack: Stack): void;
  /** The user presses v. Left out: the core is told directly. */
  viewAll?(stack: Stack): void;
  /** Our screen is on show, and not a view of Gmail's own: only then v leads back to the bundle. Left out: it always is. */
  ours?(stack: Stack): boolean;
  /** The email the user has before them at this moment, where the stack has a page to see it on. `perhaps`: a picture stands in its place. Left out: whatever is up counts as seen. */
  sees?(stack: Stack): { id: ThreadId | null; perhaps: boolean };
  /** Rules that hold at every single moment in between too: looked at each time the clock moves on. */
  moment?(stack: Stack): void;
  /** More rules that hold once everything has come to rest and the screen is Gmail's mailbox. */
  atRest?(stack: Stack): void;
  /** Before everything is left to come to rest: the user puts Gmail back where the rest can be had. */
  settle?(stack: Stack): void;
  /**
   * The commands the user was told could not be done, by their numbers,
   * where the stack has a screen that takes them out of the core and says
   * so (at least the last ones: asked after every step). Left out: they
   * are taken out of the core here.
   */
  told?(stack: Stack): readonly number[];
  /** The run is broken off in the middle of things: the tab is loaded anew. Asked after every step (`last`: there is no other). True: it was, and what came of it was seen to. */
  leaves?(stack: Stack, dice: () => number, say: (what: string) => void, last: boolean, key: (op: Op, then: Then) => void): boolean;
}

/** How many times Gmail was asked for something by a conversation's id, in all runs so far: for a change of each kind, and for a look. */
export const byId: Record<string, number> = {};
/** How many bundles were cleared as a whole in all runs so far, and how many of them z brought back on screen. */
export const cleared = { bundles: 0, back: 0 };
/** How often many conversations were changed by way of a search that has them together (lib/core/gather.ts). */
export const gathered = { times: 0 };
/** How often Gmail left the email that was up, was told something, and came back (a trip: lib/core/runner.ts). */
export const trips = { times: 0 };
/** So long without a key or the mouse is quiet, as in lib/engine/quiet.ts, ms. */
const QUIET_MS = 1200;
/** How many changes the user made with Gmail itself were the newest as z was pressed, in all runs so far. */
export const theirsTaken = { back: 0 };
/** How many times all mail of a label was on screen in all runs so far, and how many times it was looked through to its end and held against Gmail's. */
export const alls = { shown: 0, whole: 0 };

/**
 * The conversation is as the change leaves it. Which of Gmail's categories
 * it is in is not among its facts (see CATEGORIES in lib/core/ops.ts):
 * `category` says it where that is known, and else there is nothing to
 * compare.
 */
const asAsked = (op: Op, f: Facts, category?: string): boolean => (op.type === 'label' && CATEGORIES.has(op.label) ? category === undefined || !op.on || category === op.label : isNoop(op, f));

type Entry =
  | { kind: 'cmd'; cmd: number }
  | { kind: 'out'; id: ThreadId; op: Op }
  | { kind: 'new'; f: Facts }
  | { kind: 'bump'; id: ThreadId }
  | { kind: 'gone'; id: ThreadId };

/** The part of a conversation a row shows, in one form. */
const face = (f: Facts) => ({ inbox: f.inbox, unread: f.unread, starred: f.starred, labels: [...f.labels].sort() });
const whole = (f: Facts) => ({ ...face(f), trash: !!f.trash });

export const run = (profile: Profile, seed: number, paged: boolean, steps: number): void => keptRight(() => running(profile, seed, paged, steps));

function running(profile: Profile, seed: number, paged: boolean, steps: number): void {
  // The user's dice, apart from Gmail's.
  const dice = rng(seed * 7919 + 17);
  const int = (n: number) => Math.floor(dice() * n);
  const one = <T>(xs: readonly T[]): T => xs[int(xs.length)]!;
  // What has to do with Home has dice of its own: the rest of a run is what it is without them.
  const homeDice = rng(seed * 104_729 + 5);
  // And so has what the user does on the page itself.
  const screenDice = rng(seed * 611_953 + 7);
  // And so has what the user does with Gmail's own buttons, menus and keys.
  const handDice = rng(seed * 15_485_863 + 11);
  // And so has "View all" of a bundle.
  const allDice = rng(seed * 32_452_843 + 13);
  // And so has the moment the tab is loaded anew.
  const leaveDice = rng(seed * 49_979_687 + 17);
  // How many rows of the inbox Gmail shows at a time: a few, so that most runs have mail on several pages.
  const page = paged ? 3 + int(8) : 0;

  const grouping: Grouping = { hidden: dice() < 0.2 ? ['B'] : [], nested: dice() < 0.3 ? 'parent' : 'leaf' };
  // (Not by the dice: every run is the same keys as before.)
  const goesOn = seed % 9 !== 4;
  const views = [INBOX, NO_LABEL, ...(grouping.nested === 'parent' ? ['A', 'B', 'C'] : LABELS).map(labelView)];
  let made = 0;
  const fresh = (more: Partial<Facts> = {}) => {
    const n = ++made;
    return mail(
      profile.id?.(n) ?? 't' + n,
      LABELS.filter(() => dice() < 0.3),
      { unread: dice() < 0.6, starred: dice() < 0.1, important: homeDice() < 0.15, senders: [homeDice() < 0.1 ? 'Boss' : 'Sender'], ...more },
    );
  };
  const mails = Array.from({ length: 6 + int(26) }, () => fresh({ inbox: dice() < 0.85 }));

  const trace: string[] = [];
  /** Each command as it was when its key was pressed. */
  const fixed = new Map<number, { op: Op; ids: ThreadId[] }>();
  /** Everything that happened to the mailbox, in order: the keys, and the world outside. */
  const timeline: Entry[] = [];
  /** The commands the user was told could not be done. */
  const noticed = new Set<number>();
  /** What was in a bundle in Gmail as it was cleared, by the command: all of that goes, also what of it came to be known only later (lib/core/clearing.ts), and nothing else. */
  const cleaned = new Map<number, Set<ThreadId>>();
  /** What the label picker was about, each time it was opened. */
  const pickers: ThreadId[][] = [];
  /** The conversations a label was picked for since time last began to pass, or that the user changed with Gmail itself, all that were ticked: that uses their ticks up, as every change does. */
  const usedUp = new Set<ThreadId>();
  /** The key being pressed right now: its change, and what was under it. */
  let pressed: { op: Op; ids: ThreadId[] } | undefined;
  /** What the user last set on a conversation: the screen has to keep showing it. */
  const held = new Map<ThreadId, Map<string, { op: Op; cmd: number }>>();
  /**
   * Commands about read or unread whose email Gmail opened before they were
   * over. Opening makes the email read whatever became of the command, so
   * no look can tell any more whether Gmail did it: it is over by courtesy,
   * and only what Gmail really did counts for it.
   */
  const moot = new Set<number>();
  /** Commands called done because the mail they are for said so, and it is not that way (see Truth.misled). */
  const lied = new Set<string>();
  /** Which of its emails it was, for a command about several. */
  const readAfter = new Set<string>();
  /** Changes Gmail is slow over, and changes its reader was tried for in vain: what waits for those may be left behind as Gmail is sent on. */
  const slow = new Set<number>();
  const notThere = new Set<number>();
  /** Changes that gave way to an email the user asked for, till that is up, and (true) those that have to rest, till that is over. */
  const aside = new Map<number, boolean>();
  /** Home's sections, as the user has them set. */
  let sections: readonly HomeSection[] = DEFAULT_HOME;
  /** The user asked for a refresh or set other sections, and what Gmail says is not all in: Home is worked out anew as it comes. */
  let renewing = false;
  /** It is: an answer has come that says what is on Home. (With Gmail taken somewhere else meanwhile the read comes to nothing, and is made again once Gmail is back.) */
  let heard = true;
  /** The last search for Home came through. */
  let found = false;
  /** Mail opened behind our list for a command about read or unread, that nobody knew to be unread: the command decides how it is in the end. */
  const leftTo = new Map<number, Set<ThreadId>>();
  /** The user's last change of all, where they made it with Gmail itself: the next z is about that. */
  let newest: number | null = null;
  /** When they pressed for it, on the core's counter: one of theirs that is told later can be from before it (a label off, and a star clicked right behind that). */
  let newestAt = 0;
  /** A key of ours has changed mail since they last did something with Gmail itself. What that was is told later than it was done, where it is seen by its notice alone. */
  let since = false;
  /** What the user took back with Gmail's own Undo: the command, and the conversation. */
  const undoneByHand = new Set<string>();
  /** What the user changed with Gmail itself after one of our commands had, or a new message did, or somebody elsewhere: the command, and the conversation. Of one that goes in parts the rest may still be to come, and it is done once that is, however this one stands by then. */
  const overtaken = new Set<string>();
  /**
   * What still waited for Gmail as the user did something with Gmail itself to the same mail, by the number of their
   * change and the conversation. Gmail does it after theirs, although its key was pressed before (see `now`): once it
   * has, that is how the mail stands, and theirs is done all the same.
   */
  const waited = new Map<string, number[]>();
  /** Commands Gmail was told and never said a word about. */
  const mute = new Set<number>();
  /** Conversations opened behind our list that were unread as far as anyone could know. */
  const unreadAsKnown = new Set<ThreadId>();

  /** When the user last pressed something in Gmail itself. */
  let handAt = -Infinity;
  /** The user went to an email in Gmail's own way, and it came up since time last began to pass: the screen is where that email is. */
  let went = false;
  /** The views of Gmail's own that are on show. */
  const own = ownView(() => profile.theirs?.(w) ?? null);

  const w = profile.make(mails, { seed, page, grouping, goesOn, before: door });
  /** What of the mail that came up unread was on show, and for how long. */
  /** Every email the user had up. */
  const wereUp = new Set<ThreadId>();
  const eyes = new SeenMail((id) => w.gmail.box.get(id)?.unread === true);
  /** How much Gmail had made of our changes (`did`) as each email last came up for the user. */
  const madeAt = new Map<ThreadId, number>();
  if (profile.moment || profile.sees)
    w.sched.onMoment = () => {
      profile.moment?.(w);
      const at = profile.sees?.(w);
      if (at) eyes.looks(at.id, w.sched.now, at.perhaps);
    };
  const { core, gmail, sched, runner } = w;
  /** The user has touched nothing for so long that Gmail may leave the email that is up for a moment (lib/engine/quiet.ts). */
  let quiet = false;
  /** Refresh was the last thing they pressed: Gmail may leave it for that at once. */
  let refreshed = false;
  /** What was looked at while it did. */
  const tripLooks = new TripLooks();
  const { lookFor } = runner;
  runner.lookFor = (id, nothing) => (tripLooks.isLeft(id), lookFor.call(runner, id, nothing));
  const hear = gmail.emit;
  /** Mail Gmail was told to bring back into the inbox, and whose row nobody has read since: the one that stands there may be that of before, about to go. */
  const comingBack = new Set<ThreadId>();
  gmail.emit = (ev) => {
    const rows = ev.type === 'rows' || ev.type === 'page' || ev.type === 'news';
    if (rows && ev.list === INBOX) for (const r of ev.rows) comingBack.delete(r.id);
    const back = ev.type === 'told' ? core.commands.get(ev.cmd) : undefined;
    if (back?.op.type === 'inbox') for (const id of back.ids) comingBack.add(id);
    trace.push(`    < ${rows ? `${ev.type} of ${ev.list}${ev.type === 'rows' && !ev.asked ? ' (not asked)' : ''}${ev.type === 'news' || ev.complete ? '' : ', not all'}: ${ev.rows.map((r) => r.id + (ev.list.startsWith(BY_ID) ? ` ${JSON.stringify(whole(r))}` : '')).join(' ')}` : JSON.stringify(ev)}`);
    if (ev.type === 'told') slow.delete(ev.cmd);
    if (ev.type === 'told' && byGmailAlone(ev.cmd)) byUndo(ev.cmd);
    // (A change the user made with Gmail itself comes under a number of Gmail's side.)
    if (ev.type === 'slow') slow.add(core.commands.get(ev.cmd)?.id ?? ev.cmd);
    if (ev.type === 'theirs') {
      if (ev.op.type === 'read') for (const id of ev.ids) eyes.decided(id);
      // They have pressed it: from here on that is what they want of this mail, whatever Gmail makes of it.
      for (const id of ev.ids) held.delete(id);
      // And whether Gmail had made a change of ours that it has not answered, nobody can tell any more.
      for (const c of core.commands.open()) if (c.told && aspect(c.op) === aspect(ev.op) && c.ids.some((id) => ev.ids.includes(id))) moot.add(c.id);
      for (const c of core.commands.open()) if (aspect(c.op) === aspect(ev.op)) for (const id of ev.ids) if (didTo(c.id, id)) overtaken.add(`${c.id} ${id}`);
    }
    // (Taken back with Gmail's own Undo is taken back as by z: the screen goes to the mail that is back.)
    if (ev.type === 'theirs' && ev.takes !== undefined) {
      went = true;
      // (Of a command that went in parts it is for one of them: what Gmail did of it then is undone, whatever becomes of the rest.)
      for (const id of ev.ids) undoneByHand.add(`${core.commands.get(ev.takes)?.id ?? ev.takes} ${id}`);
      // (A "mark as unread" of ours taken back where Gmail had opened that mail behind our list again since: it was read by then, and they want it so. Seed "18,paged" of lib/fakepage.)
      if (ev.op.type === 'read' && ev.op.on) for (const id of ev.ids) if (gmail.box.get(id)?.unread === false) gmail.self(id, ev.op);
    }
    if (ev.type === 'perhaps')
      for (const { cmd, id } of undone.of(ev.cmds)) {
        undoneByHand.add(`${cmd} ${id}`);
        if (core.commands.get(cmd)?.op.type === 'read') eyes.decided(id);
      }
    if (ev.type === 'silent') mute.add(ev.cmd);
    if (ev.type === 'rows' && ev.asked) tripLooks.ends(ev.rows.length > 0);
    if (ev.type === 'rows' && ev.asked && isSearch(ev.list)) found = ev.rows.length > 0 || ev.complete;
    if (ev.type === 'rows' && ev.asked) heard ||= core.homeSearch() === null ? ev.list === INBOX && (ev.rows.length > 0 || ev.complete) : ev.list === core.homeSearch();
    if (ev.type === 'refused' && ev.row) notThere.add(ev.cmd);
    if (ev.type === 'refused' && ev.held) aside.set(ev.cmd, !!ev.rests);
    if (ev.type === 'rested') aside.delete(ev.cmd);
    if (ev.type === 'opened' && ev.asked) for (const [cmd, rests] of aside) if (!rests) aside.delete(cmd);
    // Reading an email is the user's own doing: what they had set about read or unread gives way to it.
    const up = ev.type === 'opened' || ev.type === 'entered' ? ev.id : null;
    // (Unread as it came up, it is unread again where they went on before they had seen it.)
    if (up !== null && core.facts(up)?.unread) unreadAsKnown.add(up);
    if (up !== null) wereUp.add(up);
    if (ev.type === 'opened' || ev.type === 'entered' || ev.type === 'left') eyes.cameUp(up, !!profile.sees && up !== null && !!core.facts(up)?.unread, sched.now);
    if (up !== null) {
      madeAt.set(up, gmail.did.length);
      held.get(up)?.delete('read');
      for (const c of core.commands.open()) if (aspect(c.op) === 'read' && c.ids.includes(up)) moot.add(c.id), readAfter.add(`${c.id} ${up}`);
    }
    if (ev.type === 'entered') went = true;
    // (A change they made with Gmail itself uses the ticks up where it is about every mail that is ticked, as one of our
    // keys does: from Gmail's menu for the ticked rows, or over the email that is up and ticked. Else all of them stay.)
    if (ev.type === 'theirs' && ev.takes === undefined && core.view.picked.every((id) => ev.ids.includes(id))) for (const id of ev.ids) usedUp.add(id);
    const known = ev.type === 'theirs' && !!core.commands.get(ev.cmd);
    hear(ev);
    if (ev.type === 'theirs' && !known) hearHand(ev);
  };
  const settled = (id: ThreadId) => !core.commands.open().some((c) => c.ids.includes(id));
  gmail.quiet = settled;
  gmail.knownUnread = (id) => {
    const known = !!core.mail.believed(id)?.unread;
    if (known) unreadAsKnown.add(id);
    // (Where a change to just that is on its way, that one decides how it is in the end. Not one the user has read the email after.)
    const by = core.commands.open().filter((c) => c.op.type === 'read' && c.ids.includes(id) && !readAfter.has(`${c.id} ${id}`));
    if (!known) for (const c of by) leftTo.set(c.id, (leftTo.get(c.id) ?? new Set()).add(id));
    return known || by.length > 0;
  };
  /** Gmail made this change to this conversation. */
  const didTo = (cmd: number, id: ThreadId): boolean => gmail.did.some((d) => d.cmd === cmd && d.ids.includes(id));
  /** What the user took back with an Undo that may have been for several changes. */
  const undone = new Undone(gmail.did, ({ cmd, id }) => {
    const [c, f] = [core.commands.get(cmd), gmail.box.get(id)];
    return !!c && !!f && asAsked(c.op, f, gmail.category?.get(id));
  });
  /** Something comes to pass in Gmail now: before whatever Gmail has yet to be told about that same thing. That comes after it, although its key was pressed earlier. */
  function now(entry: Entry, ids: readonly ThreadId[], op: Op): void {
    const waits = (e: Entry): boolean => {
      const c = e.kind === 'cmd' ? core.commands.get(e.cmd)! : undefined;
      return !!c && !c.heard && core.commands.open().includes(c) && c.ids.some((id) => ids.includes(id) && !didTo(c.id, id)) && aspect(c.op) === aspect(op);
    };
    const at = timeline.findIndex(waits);
    timeline.splice(at < 0 ? timeline.length : at, 0, entry);
  }
  gmail.self = (id, op) => {
    now({ kind: 'out', id, op }, [id], op);
    held.delete(id);
  };
  /**
   * A z that Gmail's own Undo carried out for a change only that takes back: it undoes what the user did in Gmail, and
   * nothing they asked of us. What still waited then (an archive that is kept back while its email is read) comes after
   * it, as it came after the change that was taken back.
   */
  function byUndo(cmd: number): void {
    const at = timeline.findIndex((e) => e.kind === 'cmd' && e.cmd === cmd);
    const did = gmail.did.filter((d) => d.cmd === cmd);
    if (at < 0 || !did.length) return;
    const [entry] = timeline.splice(at, 1);
    now(entry!, did.flatMap((d) => d.ids), did[0]!.op);
  }

  /**
   * Done means done: the moment a command is called done, Gmail's mailbox
   * has every one of its conversations that way. And given up means not
   * done: the notice never says "could not" about a change Gmail made, and
   * a change z dropped from the queue never reached Gmail.
   */
  const live = new Set<number>();
  const mends = new Set<number>();
  const stood = new Stood();
  core.watch(() => {
    // What makes mail unread again has its place among the keys: a key pressed after it is the later word.
    // (Unread as it was last known to be. That it had been read somewhere else meanwhile, nobody could tell.)
    for (const c of core.commands.open()) {
      if (!c.mends || mends.has(c.id)) continue;
      mends.add(c.id);
      timeline.push({ kind: 'cmd', cmd: c.id });
    }
    // (Gmail would not have it, however often it was told: no word of that is said to anyone.)
    for (const n of mends) if (core.commands.get(n)?.state === 'failed') for (const id of core.commands.get(n)!.ids) eyes.decided(id);
    hearPicked();
    for (const id of cleaned.keys()) hearRest(core.commands.get(id)!);
    for (const id of live) {
      const c = core.commands.get(id)!;
      stood.look(c, (t) => gmail.box.has(t) && asAsked(c.op, gmail.box.get(t)!, gmail.category?.get(t)));
      if (c.state !== 'done' && c.state !== 'failed' && c.state !== 'cancelled') continue;
      live.delete(id);
      // It came to nothing: then the mail is read as Gmail opened it, and nobody could tell that it had not been.
      // (Unless another one that is still to be told decides it now: Shift+U and Shift+I on the same mail, and z for the second.)
      const decided = (t: ThreadId) => core.commands.open().some((x) => leftTo.get(x.id)?.has(t));
      if (c.state !== 'done' || c.missed) for (const t of leftTo.get(id) ?? []) if (gmail.box.get(t)?.unread === false && !decided(t)) gmail.self(t, { type: 'read', on: true });
      if (moot.has(id)) continue;
      // The mail, looked at by itself, said how it was before the last change: nobody could know better.
      const misled = (t: ThreadId) => !!gmail.misled?.has(t);
      if (c.state === 'done') {
        for (const t of c.ids) {
          // Mail that was deleted for good meanwhile has no way to be: nothing is left to compare.
          const f = gmail.box.get(t);
          if (!f || asAsked(c.op, f, gmail.category?.get(t)) || overtaken.has(`${id} ${t}`) || undoneByHand.has(`${id} ${t}`) || waited.get(`${id} ${t}`)?.some((x) => didTo(x, t)) || outdone(core.commands, c, t, f) || (didTo(id, t) && takenBack(core.commands, c, t, f)) || undoneSince(core.commands, c, t, f, didTo) || stood.has(c, t)) continue;
          if (!misled(t)) throw new Error(`#${id} is called done, but ${t} is not that way in Gmail`);
          lied.add(`${id} ${t}`);
        }
      } else if (c.undoneBy === undefined && gmail.did.some((d) => d.cmd === id && d.ids.some((t) => !misled(t) && !undoneByHand.has(`${id} ${t}`)))) {
        // The user pressed an Undo that may have been for this one. It was, where the mail is not that way any more.
        if ((c.perhaps || c.takenBack) && c.ids.every((t) => !asAsked(c.op, gmail.box.get(t)!, gmail.category?.get(t)))) continue;
        // Whether mail is read, and its star, only a row of its own shows. Mail that is not in the inbox (the user got
        // to it on Home) has none there: where Gmail said nothing of the change, the inbox cannot either.
        if (mute.has(id) && (c.op.type === 'read' || c.op.type === 'star') && c.ids.some((t) => !gmail.box.get(t)?.inbox)) continue;
        // Nothing is on its way to take it back, so it stands as Gmail did it.
        throw new Error(`#${id} is ${c.state === 'failed' ? 'given up' : 'taken back'}, but Gmail did it`);
      }
    }
  });

  /**
   * Gmail is sent on, to an email or back to its list. A change it could be
   * told of right where it is does not stay behind: it would wait for as
   * long as the user reads the next email. That goes for one nothing holds
   * back, and for one that waits for nothing but Gmail's word on the changes
   * before it, as long as Gmail is not slow over one of them. So each change
   * that does wait while other mail is read has one of the other reasons:
   * its mail is not at hand, Gmail's reader has no way for it or was tried
   * in vain, Gmail is slow, it gave way to that very email or has to rest,
   * or one before it has such a reason. (The archive
   * of an email that goes on being read is kept back until here. What passed
   * it meanwhile and is with Gmail comes before it.)
   */
  function nothingLeft(call: Extract<Call, { type: 'open' | 'close' }>): void {
    const before = new Map<ThreadId, Command[]>();
    // (What the user did with Gmail itself was told at once, before anything that still waits.)
    const all = core.commands.open();
    const hands = all.filter((c) => c.hand !== undefined);
    for (const c of [...all.filter((x) => x.state !== 'queued'), ...all.filter((x) => x.state === 'queued')]) {
      const waitsFor = [...c.ids.flatMap((id) => before.get(id) ?? []), ...hands.filter((x) => x.ids.some((id) => c.ids.includes(id)))];
      for (const id of c.ids) before.set(id, [...(before.get(id) ?? []), c]);
      if (c.state !== 'queued' || c.mends || aside.has(c.id)) continue;
      // (It is about the very email Gmail is sent to: that may be up already, behind our list, and stays. There it is told next.)
      if (call.type === 'open' && c.ids.every((id) => id === call.id)) continue;
      // (On a trip the user goes on reading the email: its archive is kept back until they leave it, not until Gmail does.)
      if (call.type === 'close' && runner.away && c.op.type === 'archive' && core.view.open !== null && c.ids.includes(core.view.open)) continue;
      const ids = core.commands.targets(c);
      if (!ids.length || !gmail.near(ids, c.op) || (gmail.opened !== null && notThere.has(c.id))) continue;
      const word = waitsFor.filter((x) => x.state !== 'queued' || core.commands.targets(x).length);
      if (word.some((x) => x.state !== 'sent' || slow.has(x.id) || aside.has(x.id))) continue;
      // (Gmail leaves its reader by itself for an email it was told to archive, to delete or to mark unread. That it did
      // not take the press, and stays, nobody knows yet: what comes after has its way in the list.)
      if (gmail.opened !== null && word.some((x) => x.op.type === 'archive' || x.op.type === 'trash' || (x.op.type === 'read' && !x.op.on))) continue;
      throw new Error(`#${c.id} could have been told ${word.length ? `in a moment, once Gmail has answered ${word.map((x) => '#' + x.id).join(' ')}` : 'at once'}, and Gmail is sent on`);
    }
  }

  /** The rules at Gmail's door: what may be asked of it, and when. */
  function door(call: Call): void {
    trace.push(`    > ${JSON.stringify(call)}`);
    if (call.type === 'open' || call.type === 'close') nothingLeft(call);
    // Gmail shows the email being read: nothing may load another page under it.
    // (Also one the user went to in Gmail's own way, whether or not it is in the inbox.)
    const up = core.view.open ?? core.view.guest;
    const reading = up !== null && gmail.opened === up;
    if (runner.away) {
      trips.times++;
      expect(quiet || refreshed, 'Gmail leaves an email only while the user touches nothing, or for the Refresh they pressed').toBe(true);
      if (call.type === 'close') return expect(tripLooks.toList(core.commands), 'and goes to its list alone only for what it never answered').toBeNull();
      expect(call.type === 'act' || call.type === 'undo' || (call.type === 'read' && (call.list.startsWith(BY_ID) || (call.list === INBOX && runner.brings))), 'and only to be told what waits, to look at one conversation, or for the Refresh they wait for').toBe(true);
      if (call.type === 'act') expect(call.ids, 'the email that is up is never one of those').not.toContain(up);
      if (call.type === 'read' && call.list !== INBOX) expect(tripLooks.begins(core.commands, call.list.slice(BY_ID.length)), 'and looked at is only what has to be').toBeNull();
    }
    if (call.type === 'act') {
      const c = core.commands.get(call.cmd);
      if (c && !fixed.has(c.id) && c.mends) {
        // No key gave it: an email the user had up, and that Gmail did not mark by itself, is made read.
        if (c.mends === 'read') {
          expect([call.op, call.ids.length, wereUp.has(call.ids[0]!)], 'only an email the user had up is made read without a key').toEqual([{ type: 'read', on: true }, 1, true]);
          return expect(eyes.due, 'and none they had not seen').not.toContain(call.ids[0]!);
        }
        // Or mail nobody has read is made unread again.
        expect([call.op, call.ids.length], 'all that is ever changed without a key').toEqual([{ type: 'read', on: false }, 1]);
        expect(unreadAsKnown.has(call.ids[0]!), 'mail is only made unread that was unread when it was opened behind our list').toBe(true);
        // (Seen, and marked as read by Gmail for that: see SeenMail.)
        if (c.unseen) expect(eyes.wasSeen(call.ids[0]!, sched.now), 'mail the user has seen is not made unread again').toBe(false);
        // (Told of it once more, after that mail had come up for the user and they had gone on before they saw it: Gmail had
        // it as read by that, and this is the later word. Seed "1442,paged" of lib/fakepage.)
        const at = eyes.due.includes(call.ids[0]!) ? timeline.findIndex((e) => e.kind === 'cmd' && e.cmd === c.id) : -1;
        if (at >= 0) timeline.push(...timeline.splice(at, 1));
        if (core.view.open !== null && !runner.away) expect(gmail.near(call.ids) && reading, 'it never stands between a key and its email').toBe(true);
        return;
      }
      if (c) hearRest(c);
      // Gmail can be told within the key press itself: then the command is the one that key is giving.
      const of = c?.undoes === undefined ? undefined : (fixed.get(c.undoes) ?? byHand(c.undoes));
      const was = fixed.get(call.cmd) ?? pressed ?? (of && { op: inverse(of.op), ids: of.ids }) ?? (c && picked(c));
      if (!c || !was) throw new Error('Gmail was told a command no key gave');
      expect(c.state).toBe('running');
      expect(call.op, 'the change is the one the key asked for').toEqual(was.op);
      expect(call.ids.length).toBeGreaterThan(0);
      expect(
        call.ids.filter((id) => !was.ids.includes(id)),
        'only the conversations under the key when it was pressed',
      ).toEqual([]);
      // (Gmail leaves an email by itself 0.1-0.2s after the user has done something to it, and until then nobody can know.
      // Once it is on its way to its list it is between two emails, also where the user has the first one back by z.)
      if (reading && !runner.away && !gmail.closing && sched.now - handAt > 200) expect(gmail.near(call.ids, call.op), 'no page is loaded under the open email, and nothing is tried there that has no way there').toBe(true);
      if (call.among !== undefined) {
        // Many go by way of a search that has them together: when nothing else is wanted of Gmail, and only what is not at hand.
        expect([canGather(call.op), isSearch(call.among), core.view.open], 'only what takes mail out of the inbox goes by way of a search, and not while an email is asked for').toEqual([true, true, runner.away ? up : null]);
        expect(call.ids.length - atHand(gmail, call.op, call.ids, [...(c.last ?? []), ...comingBack]).length, 'what is at hand needs no search').toBeGreaterThanOrEqual(FROM);
        gathered.times++;
        return;
      }
      const byIds = !gmail.near(call.ids) && gmail.kept(call.ids).length !== call.ids.length;
      if (byIds) {
        expect(call.ids.length, 'by id one conversation goes at a time').toBe(1);
        // One that takes a second or more does not stand between a key and the email it opens, unless it is about that email.
        if (core.view.open !== null && !runner.away && !stillUp(call.ids[0]!, runner.showing(), sched.now, handAt)) expect(call.ids, 'the email that was asked for goes first').toEqual([core.view.open]);
        byId[call.op.type] = (byId[call.op.type] ?? 0) + 1;
      }
    } else if (call.type === 'undo') {
      const c = core.commands.get(call.cmd);
      expect(c?.state).toBe('running');
      expect(c?.undoes).toBe(core.commands.get(call.of)?.id);
    } else if (call.type === 'read') {
      // (That very email, looked at right where it is up: whether the user opened it in our list or went to its address. Gmail stays where it is.)
      if ((reading && call.list === BY_ID + up) || runner.away) return;
      expect(reading, 'no list is loaded under the open email').toBe(false);
      if (call.list === INBOX) {
        const refused = core.commands.open().some((c) => c.state === 'checking' && !c.told);
        if (core.view.open !== null) expect(refused, 'an email that was asked for waits for no read, but for one a change needs before it can be told').toBe(true);
        return;
      }
      expect(core.view.open, 'an email that was asked for goes before a look at another').toBeNull();
      if (isSearch(call.list)) return expect(core.commands.open().map((c) => c.id), 'what the user did goes before a search').toEqual([]);
      byId.look = (byId.look ?? 0) + 1;
    }
    else if (call.type === 'open') expect(call.id).toBe(core.view.open);
    else expect(core.view.open).toBeNull();
  }

  /** A change the user made with Gmail itself. */
  function byHand(id: number): Command | undefined {
    const c = core.commands.get(id);
    return c?.hand === undefined ? undefined : c;
  }
  /** A z for a change only Gmail's own Undo takes back: what that does is Gmail's to know, and so is to which mail, where nobody saw what the user did. */
  function byGmailAlone(id: number): boolean {
    return !!byHand(core.commands.get(id)?.undoes ?? 0)?.only;
  }
  /** Taken back so, the mail is as it was before the user's change. Where Gmail had not answered one of ours by then, nobody knows how that was. */
  function restores(c: Command): boolean {
    return byGmailAlone(c.id) && core.commands.open().some((x) => moot.has(x.id) && aspect(x.op) === aspect(c.op) && x.ids.some((id) => c.ids.includes(id)));
  }
  /** One was told: done is to mean done for it too, and it is the newest change there is, unless it takes one back. */
  function hearHand(ev: Extract<PortEvent, { type: 'theirs' }>): void {
    const c = core.commands.get(ev.cmd);
    if (!c) throw new Error('the core knows nothing of what the user did with Gmail itself');
    if (!c.only) live.add(c.id);
    for (const id of c.ids) waited.set(`${c.id} ${id}`, core.commands.open().filter((x) => x !== c && x.ids.includes(id) && aspect(x.op) === aspect(c.op) && !didTo(x.id, id)).map((x) => x.id));
    if (restores(c)) moot.add(c.id);
    // (Told only now, it is as old as their press: a key pressed after that is the newer change.)
    if (ev.takes !== undefined) {
      if (newest !== null && newest === core.commands.get(ev.takes)?.id) newest = null;
      return;
    }
    const at = ev.stamp ?? core.mail.now();
    if (ev.stamp !== undefined && since) newest = null;
    else if (newest === null || at >= newestAt) [newest, newestAt] = [c.id, at];
  }

  function given(c: Command): void {
    newest = null;
    if (c.undoes === undefined) since = true;
    fixed.set(c.id, { op: c.op, ids: [...c.ids] });
    live.add(c.id);
    timeline.push({ kind: 'cmd', cmd: c.id });
    if (c.op.type === 'read') for (const id of c.ids) eyes.decided(id);
    else if (c.op.type === 'star' || c.op.type === 'label') eyes.touches();
    for (const id of c.ids) {
      if (!held.has(id)) held.set(id, new Map());
      held.get(id)!.set(aspect(c.op), { op: c.op, cmd: c.id });
    }
  }

  /**
   * A bundle was cleared before all of the inbox was known: what the reading brings of it goes with the same change.
   * It was in the bundle in Gmail at the key then, and no message has come to it since.
   */
  function hearRest(c: Command): void {
    const was = fixed.get(c.id);
    const had = cleaned.get(c.id);
    for (const id of (had && c.ids.filter((x) => !was!.ids.includes(x))) ?? []) {
      expect(had!.has(id), `${id} goes with a bundle that was cleared, and was in it at the key`).toBe(true);
      was!.ids.push(id);
      live.add(c.id);
      if (!held.has(id)) held.set(id, new Map());
      held.get(id)!.set(aspect(c.op), { op: c.op, cmd: c.id });
    }
  }

  /** What a key acts on at this moment: the ticked rows, else the email being read, else the row under the cursor. */
  function underKeys(): ThreadId[] {
    const v = core.view;
    const ticked = core.rows().filter((id) => v.picked.includes(id));
    return ticked.length ? ticked : v.open !== null ? [v.open] : v.cursor !== null ? [v.cursor] : [];
  }

  /**
   * A command that came out of the label picker is given the moment it is
   * heard of: that can be after its keys, once the labels are read. It is
   * about what was under the keys as a picker was opened, and nothing else.
   */
  function picked(c: Command): { op: Op; ids: ThreadId[] } | undefined {
    if (c.op.type !== 'label' || c.undoes !== undefined || c.hand !== undefined || !pickers.some((ids) => c.ids.every((id) => ids.includes(id)))) return undefined;
    if (!fixed.has(c.id)) {
      given(c);
      for (const id of c.ids) usedUp.add(id);
    }
    return fixed.get(c.id);
  }
  function hearPicked(): void {
    if (pickers.length && !pressed) for (const c of core.commands.open()) if (!fixed.has(c.id)) picked(c);
  }

  /** The label picker, for what is under the keys, and out of it again. */
  function label(): void {
    pickers.push(underKeys());
    const from = sched.now;
    lends = core.view.zone === 'panel';
    const did = profile.label!(w, dice, (ms) => (check(), pass(ms), check()));
    lends = false;
    trace.push(`${from}-${sched.now} label picker on ${JSON.stringify(pickers.at(-1))}: ${did}`);
  }

  /** A key that changes mail: it acts on what is under it at this moment. */
  function act(op: Op, wanted?: Then): void {
    const v = core.view;
    const under = underKeys();
    // (One that nobody has seen yet shows as unread, and Gmail has it as read: "mark as unread" is a change to it. Where
    // one pressed before still waits to do just that, both are right: a new one, or none. Seeds 14 and "24,paged" of lib/fakepage.
    // So they are where Gmail has made that one since the mail came up: it has it as unread by then, and there is nothing
    // left to change. Seed "3422,paged,calm". The email being read Gmail marks as read whenever it has it up: to that it always is one. Seed "1246,paged".)
    const asked = (id: ThreadId) => core.commands.open().some((c) => c.op.type === 'read' && !c.op.on && c.ids.includes(id));
    const made = (id: ThreadId) => unreadSince(id, madeAt.get(id) ?? 0, gmail.did, gmail.box, (cmd) => core.commands.get(cmd)?.ids);
    const isRead = (id: ThreadId) => op.type === 'read' && !op.on && (id === v.open || (!!core.unseen?.has(id) && ((!asked(id) && !made(id)) || core.mail.changes(id, op))));
    const expected = under.filter((id) => !isNoop(op, core.facts(id)!) || isRead(id));
    // What is to follow when the change takes the email being read out of the list: the next email, or the list.
    // (Not by the dice: a run is the same keys as before, whichever of the two it is.)
    const then: Then = wanted ?? (trace.length % 2 ? 'list' : 'next');
    const reading = v.open;
    pressed = { op, ids: expected };
    const c = core.act(op, then);
    pressed = undefined;
    trace.push(`${sched.now} ${JSON.stringify(op)} on ${JSON.stringify(expected)}, then ${then}${c ? ' = #' + c.id : ''}`);
    expect(c?.ids ?? [], 'a key acts on what is under it when it is pressed').toEqual(expected);
    if (c) given(c);
    if (then === 'list' && reading !== null && !core.rows().includes(reading)) expect(core.view.open, 'the reading is over when its email left the list and the list was asked for').toBeNull();
  }

  function z(): Command | null {
    core.beforeUndo();
    // (One that Gmail did not make is no change: z goes past it, as past one of ours that could not be done. And there
    // is nothing left to take back where the mail has come back by itself, or is gone.)
    const theirs = newest === null ? undefined : core.commands.get(newest);
    const stands = theirs?.only || theirs?.ids.some((id) => core.facts(id) && !isNoop(inverse(theirs.op), core.facts(id)!));
    const due = stands && !['failed', 'cancelled'].includes(theirs!.state) ? theirs : undefined;
    newest = null;
    const c = core.undo();
    trace.push(`${sched.now} z${c ? ' = #' + c.id + ' ' + c.state : ''}`);
    if (due) expect(c?.undoes, `z takes back the newest change, whoever made it (#${due.id})`).toBe(due.id), theirsTaken.back++;
    if (c && c.undoes !== undefined && !fixed.has(c.id)) given(c);
    if (c && restores(c)) moot.add(c.id);
    return c;
  }

  /**
   * The bundle on screen is cleared, with the keys in the panel: all of it
   * and nothing else, and never the whole inbox or Home. The next one that has
   * something in it is there at once. Often that one is cleared right after
   * it, or z brings the bundle back, on screen too.
   */
  function clear(): void {
    const how = dice() < 0.7 ? 'archive' : 'trash';
    const { zone, key: up, picked, cursor } = core.view;
    // (While all mail of its label is on screen the bundle is its mail in the inbox, as in the panel.)
    const key = bundleOf(up);
    const rows = [...core.rows(key)];
    const expected = key === INBOX || key === HOME ? [] : rows;
    const order = core.bundles().map((b) => b.key);
    const at = order.indexOf(key);
    const had = new Set(gmail.query(key).map((f) => f.id));
    pressed = { op: { type: how }, ids: expected };
    if (profile.clear) profile.clear(w, how, dice);
    else core.clear({ type: how });
    pressed = undefined;
    const c = core.commands.open().find((x) => !fixed.has(x.id) && !x.mends && x.undoes === undefined && x.hand === undefined);
    trace.push(`${sched.now} ${how} all of ${key}: ${JSON.stringify(expected)}${c ? ' = #' + c.id : ''}`);
    expect(c && { op: c.op, ids: c.ids }, 'the whole bundle on screen, and nothing else').toEqual(expected.length ? { op: { type: how }, ids: expected } : undefined);
    expect(core.view.zone, 'the keys stay with the panel').toBe(zone);
    const next = [...order.slice(at + 1), ...order.slice(0, Math.max(at, 0)).reverse()].find((k) => k !== HOME && core.rows(k).length);
    expect(core.view.key, 'the screen is on the next bundle with something in it, below or else above').toBe(!c ? up : !goesOn ? key : (next ?? INBOX));
    if (!c) return;
    given(c);
    cleaned.set(c.id, had);
    cleared.bundles++;
    const then = dice();
    if (then < 0.3) return clear();
    if (then > 0.75) return;
    check();
    const ms = one([0, 0, 40, 300, 1000, 4000]);
    if (ms) pass(ms);
    // (With the keys in the panel a view of Gmail's own takes them as it comes up: `pass` has looked at that.)
    const keys = core.view.zone;
    const taken = z();
    // (What Gmail did not do is back by itself: z is about an older change then.)
    if (!taken || (taken !== c && taken.undoes !== c.id)) return;
    if (!ms) expect(core.rows(key), 'z brings all of it back, as it was').toEqual(rows);
    expect(core.view.zone, 'z leaves the keys where they are').toBe(keys);
    // (Mail that lost its label elsewhere meanwhile does not come back to this bundle.)
    if (!core.rows(key).some((id) => c.ids.includes(id))) return;
    expect(core.view.key, 'z brings the bundle back on screen').toBe(key);
    // (Rows of it were ticked, and the key used those ticks up: they are ticked again, and the cursor is where it was, core/ticks.ts.)
    const ticked = up === key && picked.some((id) => expected.includes(id)) && cursor !== null && core.rows().includes(cursor);
    if (ticked) expect(core.view.picked, 'with the rows ticked that were').toEqual(picked.filter((id) => core.rows().includes(id)));
    expect(core.view.cursor, ticked ? 'with the cursor where it was' : 'with its first row under the cursor').toBe(ticked ? cursor : core.rows()[0]);
    cleared.back++;
  }

  function outside(): void {
    const kind = int(10);
    if (kind < 3) {
      const f = fresh();
      gmail.arrive(f);
      timeline.push({ kind: 'new', f });
      trace.push(`${sched.now} outside: new mail ${f.id}`);
      return;
    }
    // Only mail none of our commands is busy with: what Gmail does when both change one conversation at once is its own business.
    const free = [...gmail.box.keys()].filter(settled);
    if (!free.length) return;
    const id = one(free);
    const later = (...ops: readonly Op[]): void => madeBefore(gmail.did, id, ops).forEach((cmd) => overtaken.add(`${cmd} ${id}`));
    if (kind < 5) {
      later(...BY_MESSAGE);
      gmail.bump(id);
      for (const had of cleaned.values()) had.delete(id);
      timeline.push({ kind: 'bump', id });
      eyes.decided(id);
      trace.push(`${sched.now} outside: new reply in ${id}`);
    } else if (kind === 9 && dice() < 0.3) {
      gmail.vanish(id);
      timeline.push({ kind: 'gone', id });
      trace.push(`${sched.now} outside: ${id} deleted for good`);
    } else {
      const op = one<Op>([{ type: 'archive' }, { type: 'trash' }, { type: 'read', on: dice() < 0.5 }, { type: 'star', on: dice() < 0.5 }, { type: 'label', label: one(LABELS), on: dice() < 0.5 }]);
      later(op);
      gmail.elsewhere(id, op);
      timeline.push({ kind: 'out', id, op });
      if (op.type === 'read') eyes.decided(id);
      trace.push(`${sched.now} outside: ${JSON.stringify(op)} on ${id}`);
    }
    held.delete(id);
  }

  /**
   * More keys on the email being read, within a moment of the last one, and
   * then often straight on to the next email, or back to the list.
   */
  function quick(): void {
    const id = core.view.open;
    const { acts } = profile;
    if (id === null || gmail.opened !== id || core.view.picked.length) return;
    if (acts !== true && !(acts && (['star', 'label', 'read', 'archive', 'trash'] as const).every((kind) => acts.includes(kind)))) return;
    for (let n = int(4); n > 0 && core.view.open === id; n--) {
      check();
      pass(int(90));
      check();
      if (core.view.open !== id || core.view.picked.length) return;
      const k = dice();
      act(k < 0.3 ? { type: 'star', on: dice() < 0.6 } : k < 0.6 ? { type: 'label', label: one(LABELS), on: dice() < 0.7 } : k < 0.7 ? { type: 'read', on: false } : { type: k < 0.95 ? 'archive' : 'trash' });
    }
    const next = dice();
    if (core.view.open !== id || next > 0.7) return;
    trace.push(`${sched.now} and ${next < 0.45 ? 'on' : 'back'}`);
    if (next < 0.45) core.move(1);
    else core.close();
  }

  /** What a user does that has to do with Home, and what the app does by its clock. */
  function atHome(): void {
    const roll = homeDice();
    const some = <T>(xs: readonly T[]): T => xs[Math.floor(homeDice() * xs.length)]!;
    const say = (s: string) => trace.push(`${sched.now} ${s}`);
    if (roll < 0.45) {
      say('click Home');
      if (profile.pick) profile.pick(w, HOME);
      else core.show(HOME, 'list');
      expect([core.view.key, core.view.zone]).toEqual([HOME, 'list']);
      return;
    }
    if (roll < 0.55) return say('the search for Home is due'), runner.search();
    if (roll < 0.65) {
      say('refresh, by the user');
      renewing = true;
      heard = false;
      core.resort();
      runner.refresh();
      return runner.search();
    }
    if (roll < 0.8) {
      const was = sections;
      sections = some(HOMES);
      const homeLayout = homeDice() < 0.25 ? 'list' : 'sections';
      say(`sections: ${sections.map((s) => s.query).join(' | ') || 'none'}, as ${homeLayout}`);
      renewing = true;
      w.set({ home: sections, homeLayout });
      // (With nothing to search for, all is known at once.)
      if (sections !== was) heard = core.homeSearch() === null;
      return runner.search();
    }
    // Something else takes a star off, or puts one on: mostly of mail that is not in the inbox.
    const free = [...gmail.box.values()].filter((f) => settled(f.id) && (!f.inbox || homeDice() < 0.1));
    if (!free.length) return;
    const f = some(free);
    const op: Op = homeDice() < 0.15 ? { type: 'trash' } : { type: 'star', on: !f.starred };
    gmail.elsewhere(f.id, op);
    timeline.push({ kind: 'out', id: f.id, op });
    held.delete(f.id);
    say(`outside: ${JSON.stringify(op)} on ${f.id}`);
  }

  /**
   * All mail of a label: the bundle is pinned and v pressed, with the keys in the list or in the panel. Once it is up
   * the user mostly goes further down in it, or back to the bundle. What else they do there is what they do anywhere.
   */
  function viewAll(): void {
    const say = (s: string) => trace.push(`${sched.now} ${s}`);
    if (allOf(core.view.key) !== null) {
      if (allDice() < 0.7) return say('further down in all mail'), core.down(core.rows().length - 1);
      if (profile.ours?.(w) === false) return void say("v does nothing of ours over a view of Gmail's own");
      say('back to the bundle');
      const key = bundleOf(core.view.key);
      expect([core.viewAll(), core.view.key]).toEqual([true, key]);
      return;
    }
    const labels = views.filter((v) => v !== INBOX && v !== NO_LABEL && !grouping.hidden.includes(v.slice('label:'.length)));
    const key = labels[Math.floor(allDice() * labels.length)]!;
    const label = key.slice('label:'.length);
    say(`all mail of ${label}`);
    w.set({ pinned: [label] });
    core.show(key, allDice() < 0.7 ? 'list' : 'panel');
    const before = core.rows();
    if (core.view.key !== key) return;
    if (profile.viewAll) profile.viewAll(w);
    else core.viewAll();
    if (allOf(core.view.key) === null) return;
    expect(core.view.key).toBe(allView(label));
    expect(before.filter((id) => !core.rows().includes(id)), 'all mail of the bundle is among all mail of its label').toEqual([]);
    alls.shown++;
  }

  /** The star or a button of a row is clicked (`clicks` does it): that changes this one conversation, and no other. */
  function change(op: Op, id: ThreadId, clicks: () => void): void {
    const expected = isNoop(op, core.facts(id)!) ? [] : [id];
    pressed = { op, ids: expected };
    clicks();
    pressed = undefined;
    // (Not one the user gave with Gmail itself: no key of ours stands for those.)
    const c = core.commands.open().find((x) => !fixed.has(x.id) && !x.mends && x.undoes === undefined && x.hand === undefined);
    trace.push(`${sched.now} click ${JSON.stringify(op)} on ${id}${c ? ' = #' + c.id : ''}`);
    expect(c && { op: c.op, ids: c.ids }, 'a click on something of a row is about that row').toEqual(expected.length ? { op, ids: expected } : undefined);
    if (c) given(c);
  }

  /** Gmail's own buttons, menus and keys; and then, often, z, at once or after a while. */
  function hand(): boolean {
    const from = sched.now;
    undone.before();
    // (A press on what stands over the email is something done in it, from that moment on. Counted only once z was
    // pressed as well, 1.5s later, the email Gmail had left for "Snooze" by then had been seen by nobody: 1448,paged.)
    const did = profile.hand!(w, handDice, (ms) => (eyes.touches(), check(), pass(ms), check()));
    if (did === undefined) return false;
    eyes.touches();
    handAt = sched.now;
    since = false;
    trace.push(`${from}-${sched.now} ${did}`);
    if (handDice() < 0.4) {
      check();
      pass([0, 60, 300, 1500, 6000, 14_000][Math.floor(handDice() * 6)]!);
      check();
      z();
    }
    return true;
  }

  function intent(): void {
    const were = new Map(profile.inFront ? [...gmail.box].map(([id, f]) => [id, f.unread] as const) : []);
    const first = profile.inFront?.(w, handDice);
    if (first !== undefined) {
      eyes.picked(were, gmail.box);
      handAt = sched.now;
      since = false;
      eyes.touches();
      trace.push(`${sched.now} ${first}`);
      check();
    }
    if (homeDice() < 0.12) return atHome();
    if (allDice() < (allOf(core.view.key) === null ? 0.05 : 0.15)) return viewAll();
    if (profile.onScreen && screenDice() < 0.08) {
      eyes.touches();
      const from = sched.now;
      const did = profile.onScreen(w, screenDice, (ms) => (check(), pass(ms), check()), change);
      if (did !== undefined) return void trace.push(`${from}-${sched.now} ${did}`);
    }
    if (profile.hand && handDice() < 0.12 && hand()) return;
    const rows = core.rows();
    let k = int(100);
    const say = (s: string) => trace.push(`${sched.now} ${s}`);
    // A stack that only reads and shows, or that does not make this change yet: the user moves about and reads instead.
    const key = k < 13 ? 'archive' : k < 16 ? 'trash' : k < 24 ? 'label' : k < 28 ? 'read' : k < 32 ? 'star' : k < 41 ? 'z' : null;
    const can = profile.acts;
    if (key && can !== true && (can === false || (key !== 'z' && !can.includes(key)))) k = 41 + int(59);
    if (profile.extra && k >= 92 && k < 94 && dice() < 0.5) {
      const did = profile.extra(w, dice);
      if (did !== undefined) {
        say(did);
        return;
      }
    }
    if (k < 13) return act({ type: 'archive' });
    if (k < 16) return act({ type: 'trash' });
    if (k < 24) {
      if (!profile.label || dice() < 0.3) return act({ type: 'label', label: one(LABELS), on: dice() < 0.6 }), quick();
      eyes.touches();
      label();
      // And right behind it, often, e or z.
      const next = dice();
      return next < 0.4 ? act({ type: 'archive' }) : next < 0.6 ? void z() : quick();
    }
    if (k < 28) return act({ type: 'read', on: dice() < 0.5 });
    if (k < 32) return act({ type: 'star', on: dice() < 0.5 }), quick();
    if (k < 41) {
      // Now and then only once Gmail's own Undo has gone, and now and then twice.
      if (dice() < 0.3) pass(11_000 + int(4000));
      z();
      if (dice() < 0.4) {
        check();
        pass(one([0, 100, 700]));
        z();
      }
      return;
    }
    if (k < 56) {
      const by = one([1, 1, 1, -1, -1, 2, -3, 5]);
      say(`move ${by}`);
      const were = [...core.view.picked];
      core.move(by);
      expect(core.view.picked, 'moving on keeps the ticks, from one email to the next too').toEqual(were);
      return;
    }
    if (k < 59) {
      const key = one(views);
      say(`show ${key}`);
      return core.show(key);
    }
    if (k < 61) {
      // A click on a bundle in the panel: its list comes on screen, with the keys in it.
      const key = one(core.bundles()).key;
      say(`click bundle ${key}`);
      if (profile.pick) profile.pick(w, key);
      else core.show(key, 'list');
      expect(core.view.key, 'the bundle that was clicked is on screen').toBe(key);
      expect(core.view.zone, 'a click on a bundle leaves the keys with the list').toBe('list');
      return;
    }
    if (k < 63) {
      // The keys in the panel: the next bundle, or the one before, comes on screen.
      const by = one([1, 1, 1, -1, -1, 2, -3]);
      // (With no bundle listed yet a step is kept, and made once they are: lib/core has tests of its own for that.)
      if (!core.lists) return;
      const list = core.bundles().map((b) => b.key);
      // (From the whole inbox, which has no entry, the first step lands on the first one.)
      const at = core.view.key === INBOX ? -1 : Math.max(list.indexOf(bundleOf(core.view.key)), 0);
      say(`keys in the panel, step ${by}`);
      core.zone('panel');
      core.step(by);
      // (At either end of it the same one is lit still, with all mail of its label on screen where that was.)
      expect(bundleOf(core.view.key), 'a step in the panel lands on the entry that many places on').toBe(list[Math.max(0, Math.min(list.length - 1, at + by))]);
      expect(core.view.zone, 'the keys stay with the panel').toBe('panel');
      if (can === true || (can !== false && can.includes('archive'))) if (dice() < 0.6) clear();
      return;
    }
    if (k < 64) {
      const to = core.view.zone === 'panel' ? 'list' : 'panel';
      say(`keys to the ${to}`);
      return core.zone(to);
    }
    if (k < 67) {
      // Gmail's own Back button, on whatever its reader shows: reading is over.
      const was = gmail.opened;
      const up = was !== null && (profile.readerUp?.(w) ?? true);
      say(`back in Gmail${up ? '' : ' (no email is up)'}`);
      if (!up) return;
      if (profile.back) profile.back(w);
      else gmail.back();
      if (!profile.backMs) return expect(core.view.open, "Gmail's Back button ends the reading").toBeNull();
      // Gmail takes a moment to be back on its list. An email asked for at that same moment is the later word.
      pass(profile.backMs);
      if (core.view.open === was) throw new Error("Gmail's Back button did not end the reading");
      return;
    }
    if (k < 78) {
      say('open');
      core.open();
      if (core.view.open !== null) expect(core.view.picked, 'opening an email takes the ticks off').toEqual([]);
      return;
    }
    if (k < 82) return say('close'), core.close();
    if (k < 88 && rows.length) {
      const id = one(rows);
      say(`tick ${id}`);
      core.pick(id);
      if (!profile.ticksMany) return;
      for (let n = int(4); n > 0; n--) {
        const more = one(rows);
        if (core.view.picked.includes(more)) continue;
        say(`tick ${more} too`);
        core.pick(more);
      }
      const next = dice();
      if (next < 0.5) act(next < 0.25 ? { type: 'archive' } : { type: 'read', on: next < 0.375 });
      return;
    }
    if (k < 89) return say('untick all'), core.pickOnly([]);
    if (k < 92 && rows.length) {
      const id = one(rows);
      say(`click ${id}`);
      const were = [...core.view.picked];
      core.point(id);
      expect(core.view.picked, 'a click that opens an email takes the ticks off, and no other does').toEqual(core.view.open === null ? were : []);
      return;
    }
    if (k < 94) return say('refresh'), (refreshed = true), runner.refresh(true);
    if (k < 100) return outside();
  }

  /** What the user was told since this was last looked at. */
  const hearTold = (): void => {
    for (const id of profile.told?.(w) ?? core.failures().map((c) => c.id)) noticed.add(id);
  };

  /** The rules that hold at every moment. `rests`: Gmail's lists were all read anew, and no head of a mail counts against them. */
  function check(rests = false): void {
    hearTold();
    const v = core.view;
    const rows = core.rows();
    if (rows.length) expect(rows, 'the cursor is on a row of the list').toContain(v.cursor);
    else expect(v.cursor).toBeNull();
    expect(
      v.picked.filter((id) => !rows.includes(id)),
      'ticks are on rows of the list',
    ).toEqual([]);
    if (v.open !== null) expect(v.open, 'the open email is the row under the cursor').toBe(v.cursor);
    if (v.zone === 'panel') expect(v.open, 'no email is being read while the keys are with the panel').toBeNull();
    // The panel and the lists agree: each entry counts what its list has, and a list with something in it has its entry.
    const entries = core.bundles();
    expect(entries[0]?.key, "the panel's first entry is Home").toBe(HOME);
    for (const b of entries) {
      const has = core.rows(b.key).length;
      // (While Home is on screen a row stays that does not belong there any more: it is not counted.)
      if (b.key === HOME && v.key === HOME) expect(b.total, "the panel's count of Home is no more than its rows").toBeLessThanOrEqual(has);
      else expect(b.total, `the panel's count of ${b.key} is what its list has`).toBe(has);
    }
    if (rows.length && v.key !== INBOX) expect(entries.map((b) => b.key), 'the bundle on screen is one the panel lists').toContain(bundleOf(v.key));
    if (allOf(v.key) !== null) expect(rows.filter((id) => !inView(v.key, core.facts(id)!, grouping)), 'all mail of a label has the label, and none of it is in Trash').toEqual([]);
    expect(new Set(rows).size, 'no conversation is in a list twice').toBe(rows.length);
    const atHome = core.rows(HOME);
    expect(atHome.filter((id) => core.facts(id)!.trash), 'nothing that is in Trash is on Home').toEqual([]);
    const cards = core.groups(HOME);
    if (cards) {
      expect(cards.flatMap((c) => c.ids), "Home's rows are its cards', one after the other").toEqual(atHome);
      expect(cards.filter((c) => !c.ids.length), 'no card is empty').toEqual([]);
    }
    for (const [id, m] of held) {
      for (const [a, h] of m) {
        const { state, ids } = core.commands.get(h.cmd)!;
        // Part of its command, and that was given up, or taken back before Gmail heard of this part.
        if (!ids.includes(id)) m.delete(a);
        // Given up (the notice says so) or taken back before Gmail heard of it: the mail shows as Gmail has it.
        // So does mail that was deleted for good, once Gmail has answered: it has no way to be as the key asked.
        // (And so it does where the mail itself said something else for a while.)
        else if (state === 'failed' || state === 'cancelled' || (state === 'done' && !gmail.box.has(id)) || lied.has(`${h.cmd} ${id}`)) m.delete(a);
        // (Gmail has it so, and the head of the mail itself, looked at since, says how it was before: as with `lied`, nobody could know better, until a row or its head says it right.)
        else if (!rests && state === 'done' && h.op.type !== 'read' && h.op.type !== 'star' && gmail.misled?.has(id) && asAsked(h.op, gmail.box.get(id)!, gmail.category?.get(id))) continue;
        // (Which of Gmail's categories mail is in no row shows, and neither does the screen.)
        else if (!asAsked(h.op, core.facts(id)!)) throw new Error(`the screen lost ${JSON.stringify(h.op)} on ${id} (#${h.cmd}, ${state})`);
      }
    }
    profile.check?.(w);
  }

  /** The label picker was asked for with the keys in the panel (`label`): while it is up they are lent to the list (lentKeys.ts). */
  let lends = false;
  const lent = (): boolean => lends && !!profile.picking?.(w);

  /** Time passes. Whatever comes back from Gmail, the cursor and the ticks only move when their row leaves. */
  function pass(ms: number): void {
    const wereLent = lent();
    const { cursor, picked, key, zone, guest } = core.view;
    const was = [...picked];
    const before = core.rows();
    usedUp.clear();
    went = false;
    let left = false;
    /** What the bundle on screen still had in it at the moment the screen left it. */
    let behind: readonly ThreadId[] | undefined;
    const stop = core.watch(() => {
      own.look();
      // (The rows of the bundle the screen was on: once that one has nothing left the screen goes on to another, which may hold the same conversation.)
      const rows = core.rows(key);
      if ((cursor !== null && !rows.includes(cursor)) || was.some((id) => !rows.includes(id))) left = true;
      if (behind === undefined && core.view.key !== key) behind = core.rows(key);
    });
    // (The user touches nothing for a while: with an email up Gmail is told then what waits for that. The next thing they do ends it.)
    sched.after(QUIET_MS, () => {
      if (!(quiet = ms > QUIET_MS)) return;
      runner.quiet(true);
      profile.inQuiet?.(w, (what) => {
        handAt = sched.now;
        eyes.touches();
        trace.push(`${sched.now} ${what}`);
      });
    });
    sched.advance(ms);
    refreshed = false;
    if (quiet || runner.away) runner.quiet((quiet = false));
    stop();
    const came = own.ends();
    // On Home a row stays whatever becomes of it, unless it is deleted, or the user asked for a refresh or set other
    // sections. (Or went to an email that has no row there: then another screen is up.)
    if (key === HOME && core.view.key === HOME && !renewing) {
      const now = core.rows();
      expect(before.filter((id) => !now.includes(id) && !core.facts(id)!.trash), 'no row leaves Home by itself').toEqual([]);
    }
    if (runner.idle() && heard) renewing = false;
    if (went) return;
    // Whatever comes back from Gmail, the screen stays on its bundle unless that one has nothing left, and the keys stay
    // where they are. (Nothing left at that moment: what a change that could not be made had taken out of it comes back
    // later, and the screen does not go back for it.)
    if (core.view.key !== key) expect(goesOn ? (behind ?? core.rows(key)) : 'going on is turned off', `the screen left ${key} by itself`).toEqual([]);
    if (!(zone === 'panel' && came)) expect(core.view.zone, 'the keys stay where they are').toBe(keysDue(zone, wereLent, lent()));
    if (left || takenIn(guest, core.view)) return;
    if (cursor !== null) expect(core.view.cursor, 'the cursor stays on its row').toBe(cursor);
    expect(core.view.picked, 'the ticks stay').toEqual(was.filter((id) => !usedUp.has(id)));
  }

  /**
   * The screen is Gmail's mailbox: every bundle's list, and every
   * conversation in the inbox. `ordered`: the rows are in Gmail's order too.
   * That only holds once the whole inbox was read: mail that came back to a
   * page Gmail does not have on show is put where it was, and other mail
   * may have moved past that place meanwhile. `but`: conversations Gmail
   * has not let anyone know the truth of. True: where they are is known
   * all the same, so they are in the inbox on screen if they are in Gmail's.
   */
  function screenIsGmail(when: string, ordered: boolean, but: ReadonlyMap<ThreadId, boolean> = new Map()): void {
    for (const v of views) {
      const left = (id: ThreadId) => (v === INBOX ? but.get(id) === false : but.has(id));
      const text = (ids: readonly ThreadId[]) => (ordered ? ids : ids.slice().sort()).filter((id) => !left(id)).join(' ');
      const [ours, theirs] = [text(core.rows(v)), text(gmail.query(v).map((f) => f.id))];
      if (ours !== theirs) throw new Error(`${when}: the list of ${v} is [${ours}], and Gmail's is [${theirs}]`);
    }
    for (const f of gmail.box.values()) {
      if (but.get(f.id) === false) continue;
      const s = core.facts(f.id);
      if (f.inbox && !but.has(f.id)) expect(s && face(s), `${when}: ${f.id} shows as Gmail has it`).toEqual(face(f));
      else expect(s?.inbox ?? false, `${when}: ${f.id} is ${f.inbox ? '' : 'not '}in the inbox`).toBe(f.inbox);
    }
  }

  /**
   * Home is what Gmail's mail makes of it: each card has the mail of its
   * section that is in the inbox, in Gmail's order, and what the last search
   * showed of the rest. Where Gmail's rows do not say what is important, and
   * the search found more than it shows, nobody can tell of the rest whether
   * it belongs there for that: this mail may be there or not.
   */
  function homeIsGmail(): void {
    const plan = planOf(sections);
    const search = core.homeSearch();
    const seen = new Set((search ? profile.finds(w, search) : []).map((f) => f.id));
    const more = !!search && gmail.query(search).length > seen.size;
    const untold = (id: ThreadId): boolean => {
      const f = gmail.box.get(id)!;
      return more && !seen.has(id) && f.inbox && core.facts(id)?.important === null && sectionOf(plan, { ...f, important: null }) !== sectionOf(plan, f);
    };
    const cards = new Map<string, ThreadId[]>();
    const plain = core.groups(HOME) === null;
    for (const id of gmail.order) {
      const f = gmail.box.get(id)!;
      if (f.trash || (!f.inbox && !seen.has(id)) || untold(id)) continue;
      const at = sectionOf(plan, f);
      const card = at >= 0 ? plan[at]!.name : seen.has(id) ? 'Other' : null;
      if (card !== null) cards.set(plain ? 'all' : card, [...(cards.get(plain ? 'all' : card) ?? []), id]);
    }
    const inbox = (id: ThreadId) => gmail.box.get(id)?.inbox;
    // (Where mail outside the inbox stands among the rest is a guess: a search has an order of its own.)
    const text = (ids: readonly ThreadId[]) => `${ids.filter((id) => inbox(id) && !untold(id)).join(' ')} + ${ids.filter((id) => !inbox(id)).sort().join(' ')}`;
    const theirs = [...cards].map(([name, ids]) => `${name}: ${text(ids)}`).sort();
    const ours = (core.groups(HOME) ?? [{ name: 'all', ids: core.rows(HOME) }]).map((c) => `${c.name}: ${text(c.ids)}`).sort();
    const some = (all: string[]) => all.filter((s) => !/:  \+ $/.test(s));
    expect(some(ours), 'Home is as Gmail has the mail').toEqual(some(theirs));
  }

  /** All mail of the label on screen, looked through to its end, is what Gmail has with that label. (A search does not always come through: then it is made again.) */
  function allIsGmail(): void {
    const { key } = core.view;
    if (allOf(key) === null) return;
    // (As the user's Refresh does it: Home is asked for with it.)
    core.resort();
    runner.refresh();
    runner.search();
    sched.drain();
    for (let i = 0; i < 60; i++) {
      const were = core.rows().length;
      if (core.allFailed || !core.allCount()) core.freshen();
      else core.down(were - 1);
      if (!core.allDue() && !core.allFailed && runner.idle()) break;
      sched.drain();
    }
    if (core.allFailed || !core.allCount()) return;
    // (With a bundle for each top-level label the search names those below it that are known. Of the others nobody here has heard.)
    const known = new Set(core.mail.all().flatMap((id) => core.mail.shown(id)!.labels));
    const theirs = gmail.order.map((id) => gmail.box.get(id)!).filter((f) => inView(key, f, grouping) && f.labels.some((l) => known.has(l))).map((f) => f.id);
    const ours = core.rows();
    const without = (some: readonly ThreadId[], others: readonly ThreadId[]) => some.filter((id) => !others.includes(id)).sort().join(' ');
    expect(`too many: ${without(ours, theirs)}, missing: ${without(theirs, ours)}`, 'all mail of a label is what Gmail has with it').toBe('too many: , missing: ');
    expect(ours.join(' '), "all mail of a label stands in Gmail's order").toBe(theirs.join(' '));
    alls.whole++;
  }

  /** Everything comes to rest: then the screen is Gmail's mailbox, and the mailbox is what the keys said. */
  function rest(): void {
    trace.push(`${sched.now} --- rest ---`);
    core.close();
    profile.settle?.(w);
    sched.drain();
    expect(runner.idle(), 'everything comes to rest').toBe(true);
    // Whatever Gmail gave a sign of is on the screen by itself: nobody had to ask for a refresh.
    screenIsGmail('left alone', false, gmail.behind);
    runner.refresh();
    sched.drain();
    check();
    expect(runner.idle(), 'everything comes to rest').toBe(true);
    for (const c of fixed.keys()) expect(['done', 'failed', 'cancelled'], `#${c} is over`).toContain(core.commands.get(c)!.state);
    screenIsGmail('after a refresh', true);
    // Home, by a refresh of the user's: until its search came through, which it does not always.
    found = false;
    for (let i = 0; i < 9 && !found; i++) {
      core.resort();
      runner.refresh();
      runner.search();
      sched.drain();
      found ||= core.homeSearch() === null;
    }
    check(true);
    homeIsGmail();
    allIsGmail();
    check(true);
    profile.atRest?.(w);

    // What came up and was gone before anybody had seen it is as unread as it was.
    for (const id of eyes.due) if (gmail.box.get(id)?.unread === false) throw new Error(`${id} is read, and the user had gone on before they had seen it`);

    // Gmail changed only what a command named.
    for (const d of gmail.did) {
      const was = fixed.get(d.cmd);
      if (!was) {
        expect(core.commands.get(d.cmd)?.mends, 'a change no key gave').toBeTruthy();
        continue;
      }
      if (byGmailAlone(d.cmd)) continue;
      // (Gmail's Move to Inbox is one button, wherever it brings the mail back from.)
      expect(d.op.type === 'inbox' && was.op.type === 'inbox' ? was.op : d.op).toEqual(was.op);
      expect(d.ids.filter((id) => !was.ids.includes(id))).toEqual([]);
    }
    // The mailbox is what the keys and the world outside made of it, in the order they came.
    const want = new Map(mails.map((f) => [f.id, f]));
    for (const e of timeline) {
      if (e.kind === 'new') want.set(e.f.id, e.f);
      else if (e.kind === 'bump') want.set(e.id, { ...want.get(e.id)!, unread: true, inbox: true, trash: false });
      else if (e.kind === 'out') want.set(e.id, applyOp(e.op, want.get(e.id)!));
      else if (e.kind === 'gone') want.delete(e.id);
      else {
        const c = core.commands.get(e.cmd)!;
        if (byGmailAlone(c.id)) {
          for (const d of gmail.did) if (d.cmd === c.id) for (const id of d.ids) if (want.has(id)) want.set(id, applyOp(d.op, want.get(id)!));
          continue;
        }
        // Done: all of it happened. Given up or taken back in time, or a part of it was: only what Gmail did before that.
        const ids = new Set(gmail.did.filter((d) => d.cmd === c.id).flatMap((d) => d.ids));
        if (c.state === 'done' && !moot.has(c.id)) for (const id of c.ids) if (!lied.has(`${c.id} ${id}`)) ids.add(id);
        // (Or Gmail had it read before it was told, as it had opened it behind our list: that is as the key said, too.)
        if (moot.has(c.id) && c.op.type === 'read' && c.op.on) for (const id of c.ids) if (gmail.box.get(id)?.unread === false) ids.add(id);
        for (const id of ids) if (want.has(id)) want.set(id, applyOp(c.op, want.get(id)!));
      }
    }
    expect([...want.keys()].sort(), 'the mailbox has the mail it should').toEqual([...gmail.box.keys()].sort());
    for (const [id, f] of gmail.box) {
      const [is, should] = [JSON.stringify(whole(f)), JSON.stringify(whole(want.get(id)!))];
      if (is !== should) throw new Error(`${id} in Gmail is ${is}, the keys said ${should}`);
    }
    // Whatever was given up is in the notice, unless the user took it back. (With Gmail's own Undo they can only have where Gmail had made it.)
    hearTold();
    for (const id of fixed.keys()) {
      const c = core.commands.get(id)!;
      if ((c.state === 'failed' || c.missed) && c.undoneBy === undefined && !(c.takenBack && c.ids.every((t) => didTo(id, t)))) expect(noticed.has(id), `#${id} failed with a notice`).toBe(true);
    }
  }

  try {
    runner.refresh();
    if (homeDice() < 0.5) runner.search();
    for (let i = 1; i <= steps; i++) {
      intent();
      check();
      const speed = dice();
      pass(speed < 0.55 ? int(300) : speed < 0.85 ? 300 + int(1500) : 1500 + int(5000));
      check();
      if (profile.leaves?.(w, leaveDice, (what) => trace.push(what), i === steps, act)) return;
      if (i % 120 === 0) rest();
    }
    rest();
  } catch (e) {
    const text = e instanceof Error ? e.message : String(e);
    throw new Error(`seed ${seed}${paged ? `, ${page} rows to a page` : ', one page'}: ${text}\n${trace.slice(-TAIL).join('\n')}`);
  } finally {
    w.dispose?.();
  }
}
