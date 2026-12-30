/**
 * What Gmail was told, and what it answers: its notice and the Undo in it,
 * its rows, and its leaving the reader by itself. From these it says that a
 * change was made ("acked"), or that nothing showed in time ("silent"; and
 * "slow" long before that, for whoever waits), and it knows which change
 * the Undo on offer is for.
 *
 * What it goes by, looked up on real Gmail:
 * - After a press of one of its buttons the row leaves or changes in
 *   0.05-0.3s, and Gmail's notice comes 0.13-0.4s after the press, offering
 *   Undo for that one change (live 2026-12-23). Each offer is an element of
 *   its own. Gmail's Refresh takes the notice on show away.
 * - The notice does not say which change its Undo is for, and of two
 *   changes made within a moment only one may get a notice. So Gmail is
 *   told one change at a time: the next one is told only when the notice
 *   for the one before is up, or when the time for that notice is over
 *   (HEARD_MS). An Undo that comes on offer is then for the one change
 *   that waits for a notice, however fast the user pressed the keys. An
 *   Undo that was pressed holds nothing up: the notice that answers it
 *   offers no Undo.
 * - Told to archive the email in its reader, to delete it or to mark it
 *   unread, Gmail leaves the reader for its list by itself, 0.13s later.
 *   Going on to another email is no such sign: the user can have sent it
 *   there, and it may not have taken the press. (Where the user has set
 *   Gmail to go on to the next one by itself, its notice says the rest.)
 *   Nor is the list, once the user has pressed something that leads there
 *   (`led`): g i, or Gmail's Back button; nor long after the press.
 *
 * A change Gmail makes without a notice holds the next one back for all of
 * HEARD_MS, also where its row has shown long since that it was made. Why
 * that sign does not end the wait: the row mostly shows a change before its
 * notice comes, so at that moment the notice is on its way more often than
 * not. Were the next change told then, the first one's Undo would come while
 * only the second waits for one, and be taken for its Undo: z would take
 * back other mail than it says. Nothing in the notice tells the two apart
 * (its words are in the page's language), and how late a notice can come at
 * most was not measured, so no shorter time after the sign is safe either.
 *
 * What the user changes with Gmail itself (hands.ts) is told Gmail too, by
 * their hand. It waits for its notice here like a change of ours, holds the
 * next one of ours back as long, and the Undo that comes is known to be the
 * user's own. Two differences:
 * - Nobody holds the user back. Made while Gmail's notice for a change of ours
 *   is still on its way, theirs may get the Undo that comes, or ours: it is
 *   taken for nobody's, and the next one that comes is for the later change.
 *   The same where it is yet to be seen whether Gmail did what they pressed.
 *   If the user presses that very Undo, one of the two is taken back, and
 *   nobody can say which: that is said ('perhaps'), and the core finds out
 *   by how the mail is after it.
 * - An Undo on offer that nothing told here waits for is for something the
 *   user did that nobody heard (a menu, a message they sent). It is the
 *   newest change there is, whatever mail it was.
 * - Of a draft they discard Gmail says so within 0.07s (live round 14). An Undo
 *   that comes as soon after that is for the draft, also where a change of ours
 *   still waits for a notice, unless that was told so shortly before that its own
 *   may be on its way. Taken for ours, z brought the draft back, and the mail was
 *   said to be back and stayed archived.
 *
 * Two of ours are told in one step where mail is brought back and made unread
 * again (act/pair.ts). Whether Gmail gives a notice for each of them then was
 * not looked up. One alone can be for either: it proves neither, and its Undo
 * is nobody's. Two are for both. The second is waited for SLOW_MS from the
 * press, and nothing else is told before that. That Gmail leaves the email by
 * itself shows only that it took one of them. So where no row shows it either
 * (mail of a further page) the inbox is read for it.
 *
 * What each sign proves, and where it stops. A change is said to be made in
 * one place (`made`), and each sign counts for no more than this:
 * - Gmail's notice with an Undo: it took one press, the one that waits for a
 *   notice. Where that can be either of two (two were told, or the user has
 *   pressed something of which nothing has shown yet) it proves neither, and
 *   its Undo is nobody's. Should a second notice come, the first was for the
 *   older of the two (`second`).
 * - Its notice with no Undo in it: it took the Undo that was pressed last. The
 *   mail is as it was before the change that was taken back. For one of ours
 *   that is known. For what is none of ours (Mute, Snooze, spam) it is not:
 *   mail that was archived or deleted somewhere else before that stays there.
 *   So its row has to come back, or a look at the mail tells (`unsaid`).
 * - A row drawn anew says how the mail is, whoever did it. A row that left
 *   says that it is out of the inbox, and not that it was deleted, where Gmail
 *   was told to archive it before.
 * - Gmail leaving its reader by itself: it took what it was told of the email
 *   in it, as long as nothing else can have sent it away (`led`).
 * - And none of them says how the mail is once the user has pressed something
 *   else about it in Gmail (`overlaid`): that is waited for, until it shows,
 *   or was nothing.
 */
import { AWAY } from '../core/byHand';
import { aspect, verdict } from '../core/ops';
import type { Op, ThreadId } from '../core/types';
import { cleanHash, notice, undoLink, type Where } from './dom';
import type { Drawn } from './inbox';
import type { Reader, Turn, Upkeep } from './loop';
import { namedIn } from './named';
import { longId } from './token';

/** How long Gmail gets to show that it made a change it was told of: the row itself (0.05-0.3s), its notice (0.13-0.4s). */
export const HEARD_MS = 4_000;
/** How long whoever waits for that, to go on, waits for it: it is there by then, or Gmail is slow. */
export const SLOW_MS = 400;
/** How long Gmail gets to leave its reader once it was told to archive the email in it, to delete it or to mark it unread (0.13s). */
export const PART_MS = 2_000;
/**
 * The same for an email under '#all/<id>', counted from the moment it came up:
 * Gmail leaves that one for its list of all mail, and where that was not on
 * show before in this tab, not before 2.3-2.5s after the email came up (live
 * 2026-12-25). Taken for staying before that, the next key was told over an
 * email that was about to go, and its going for the user's own doing.
 */
export const FIRST_ALL_MS = 3_000;
/** Left later than this after it was told, it was the user for all anyone can tell (the browser's Back): that shows nothing of the change. */
export const ITSELF_MS = 1_000;

/** How a kind of change shows that Gmail made it, apart from its notice and a row that says so: columns of the table of changes (act/changes.ts), but for the last. */
export interface Shows {
  /** Gmail taking the conversation out of the inbox's list shows it. Left out: that shows nothing of this change. */
  gone?: true;
  /** Gmail gives no notice for it, and so no Undo either: its rows alone show it. Nobody waits for one. */
  quiet?: true;
  /** That Gmail took it does not say how the mail is after it: its row does, or a look at it. (Of an Undo for what is none of our changes.) */
  unsaid?: true;
}

/** Something the user has pressed in Gmail itself, of which nothing has shown yet: when, and which mail it is about. */
export interface Pressed {
  at: number;
  ids: readonly ThreadId[];
  /** Gmail says at once that it did it, with an Undo, and is known to: there by SLOW_MS. */
  soon?: true;
  /** The label it puts on or takes off, where that is known at the press. */
  label?: Op;
}

/** A change Gmail was told of, until Gmail has answered or its time for that is up. */
export interface Told {
  /** The command, or, for a change the user made with Gmail itself, a number of its own below zero. */
  cmd: number;
  op: Op;
  ids: ThreadId[];
  /** When it was told. */
  at: number;
  /**
   * Those of its conversations Gmail has shown the change of since it was
   * told: a row it drew anew says so, or the list told that the
   * conversation was taken out of the inbox. (What a row said before does
   * not count, and neither does a row that is merely no longer on the
   * page: a kept list is behind, and mail coming in pushes rows off a
   * page.) `Answers.saw` alone adds to it.
   */
  readonly seen: ReadonlySet<ThreadId>;
  /** Told by Gmail's own Undo: Gmail's notice then says so, and offers no Undo for it. */
  undone: boolean;
  shows: Shows;
  /** Gmail has shown that it made the change, and that was said. */
  said: boolean;
  /** An Undo came that may have been for this one or for another: none is waited for any more. */
  passed?: true;
  /** Not waited for any more, but should its notice come all the same it is not for a change told since (`brief`). */
  loose?: true;
  /** And that was one notice for this one and the one that was told in the same step. */
  half?: true;
  /** Since when Gmail's notice says that it took this one, an Undo that was pressed. */
  taken?: number;
  /** None of our changes stands for it (Deed). */
  only?: true;
  /** Its time was up with that shown, and what the user pressed since had yet to show. */
  late?: true;
  /** The one that was told in the same step (act/pair.ts). */
  with?: Told;
  stop(): void;
}

/** What the user did with Gmail itself, as far as it was heard (hands.ts). `only`: no change of ours is the same (core/byHand.ts). */
export interface Deed {
  op: Op;
  ids: readonly ThreadId[];
  only?: true;
  /** The moment of the press on the core's counter, where it is told later than that (core/port.ts). */
  stamp?: number;
  /** One press did this and others: the same number for all of them. */
  step?: number;
}

/** Gmail's Undo on offer, known to be for one command: the change it takes back. */
export interface Offer {
  cmd: number;
  op: Op;
  ids: ThreadId[];
  link: HTMLElement;
  /** No change of ours stands for what it takes back. */
  only?: true;
}

/** An Undo of Gmail's that is for one of several changes. */
interface Either {
  link: HTMLElement;
  cmds: number[];
  /** Or for this, which the user pressed and of which nothing has shown yet. */
  untold: Pressed | null;
  /** The user pressed it. */
  pressed: boolean;
}

export class Answers {
  /** The changes Gmail was told of and has not answered yet, oldest first. */
  private told: Told[] = [];
  /** Gmail's Undo as it was on show at the last look: an offer is one that was not. */
  private link: HTMLElement | null = null;
  /** Gmail's Undo on show, when it is known whose it is. */
  private offer: Offer | null = null;
  /** The one that was, for as long as its Undo stands there all the same: Gmail was told something else, and the notice for that is still to come. */
  private standing: Offer | null = null;
  /** An Undo on show that is for one of these changes, and nobody can say for which. */
  private either: Either | null = null;
  /** The last one of those that may be for something the user pressed, until it is known what became of that. */
  private open: Either | null = null;
  /** What Gmail was told about each conversation since a row last said how it is: the last change to where it is, to each of its labels, ... */
  private last = new Map<ThreadId, Map<string, Told>>();
  /**
   * Mail that Gmail was told to archive since its row was last drawn, or that
   * the user sent out of the inbox in another way. Its row can leave after the
   * notice for that has come (0.05-0.3s after the press, the notice 0.13-0.4s),
   * with the next change to it told by then: that it leaves is no sign that
   * the mail was deleted.
   */
  private archived = new Set<ThreadId>();
  /** Gmail is leaving its reader by itself, because of what it was told about the email in it. */
  private parting: { id: ThreadId; told: Told; late: boolean; led: boolean; stop(): void } | null = null;
  /** How many changes the user made with Gmail itself. */
  private theirs = 0;
  /** A change got no notice in all the time there was for one. Until then the next one that comes may still be for that. */
  private overdue = -Infinity;
  /** An Undo came on offer that nothing told here waits for: what the user was heard to do that it can be for, told now. Null: nothing. Set by whoever hears them. */
  whose: () => Told | null = () => null;
  /** The user has just pressed something in Gmail that it may give an Undo for in a moment. Set by whoever hears them. */
  begun: () => boolean = () => false;
  /** What they have pressed there not long ago, and nothing has shown of yet. Set there too. */
  untold: () => Pressed | null = () => null;
  /** Gmail was told something by the engine. Set there too. */
  ended: () => void = () => {};
  /** Gmail has shown that it brought these back into the inbox. Set by whoever has its rows. */
  back: (ids: readonly ThreadId[]) => void = () => {};

  /** Gmail was told of the change with this number, at this very moment. `undone`: by its own Undo. Set by whoever sees to its notice (hush.ts). */
  onTold: ((cmd: number, undone: boolean) => void) | null = null;

  constructor(private loop: Turn & Reader & Pick<Upkeep, 'freshen'>) {}

  stop(): void {
    for (const t of this.told.splice(0)) t.stop();
    this.parting?.stop();
    this.parting = null;
    this.offer = this.standing = this.either = this.open = null;
  }

  // ---- for those who tell Gmail something ----

  /** Gmail was told, at this very moment: said before anything that shows what the change did. `shows`: the change's own line of the table. `part`: these are not all that was asked for. */
  tell(cmd: number, op: Op, list: readonly ThreadId[], undone: boolean, shows: Shows = {}, part = false): Told {
    this.ended();
    const t = this.enter(cmd, op, list, undone, shows);
    this.loop.over({ type: 'told', cmd, ...(part ? { ids: [...list] } : {}) });
    return t;
  }

  /** The user told Gmail, at this very moment, with its own buttons, menus or keys. `takes`: it was Gmail's Undo they pressed, on offer for that change. */
  byHand({ op, ids, only, stamp, step }: Deed, shows: Shows = {}, takes?: number): Told {
    const t = this.enter(-++this.theirs, op, ids, takes !== undefined, shows);
    if (only) t.only = only;
    this.loop.say({ type: 'theirs', cmd: t.cmd, op, ids: t.ids, ...(only ? { only } : {}), ...(takes === undefined ? {} : { takes }), ...(stamp === undefined ? {} : { stamp }), ...(step === undefined ? {} : { step }) });
    return t;
  }

  /** What the user did, whose Undo came on offer before it was known what it was. */
  known({ cmd }: Pick<Offer, 'cmd'>, { op, ids, only }: Deed): void {
    if (this.offer?.cmd === cmd) Object.assign(this.offer, { op, ids: [...ids], only });
    this.loop.say({ type: 'theirs', cmd, op, ids: [...ids], ...(only ? { only } : {}) });
  }

  private enter(cmd: number, op: Op, list: readonly ThreadId[], undone: boolean, shows: Shows): Told {
    const t: Told = { cmd, op, ids: [...list], at: this.loop.env.now(), seen: new Set(), undone, shows, said: false, stop: () => {} };
    const slow = this.loop.env.after(SLOW_MS, () => {
      if (t.said) return;
      this.loop.say({ type: 'slow', cmd });
      this.loop.settle();
    });
    const silent = this.loop.env.after(HEARD_MS, () => {
      // (What has shown of it waits for what the user pressed since: that is known in a moment.)
      if (!t.said && this.shown(t) && this.overlaid(t)) return void (t.late = true);
      // Its time is up: nothing showed that Gmail made the change.
      this.told = this.told.filter((x) => x !== t);
      if (!undone && !shows.quiet && !t.passed) this.lapse(cmd, HEARD_MS);
      if (!t.said) this.loop.say({ type: 'silent', cmd, ...(t.half ? { half: true } : {}) });
      this.loop.settle();
    });
    t.stop = () => {
      slow();
      silent();
    };
    this.told.push(t);
    this.onTold?.(cmd, undone);
    for (const id of t.ids) {
      if (!this.last.has(id)) this.last.set(id, new Map());
      this.last.get(id)!.set(aspect(op), t);
      if (shows.gone && op.type !== 'trash') this.archived.add(id);
    }
    // Gmail's Undo is for the last thing it was told: the offer that was known is no longer one to press.
    this.gone();
    return t;
  }

  /** The Undo that was known is not on offer any more. */
  private gone(): void {
    if (!this.offer) return;
    this.lapse(this.offer.cmd);
    this.standing = this.offer;
    this.offer = null;
  }

  /** There is no Undo of Gmail's to be had for this change (any more). `late`: its notice may still come, for so long. */
  private lapse(cmd: number, late = 0): void {
    if (late) this.overdue = this.loop.env.now() + late;
    if (cmd < 0) this.loop.say({ type: 'lapsed', cmd });
  }

  /** The changes whose notice, with Gmail's Undo for it, is still to come, oldest first. */
  private waiting(): Told[] {
    return this.told.filter((t) => !t.undone && !t.shows.quiet && !t.passed);
  }

  /** Those an Undo that comes now can be for: these, and with them the ones that are waited for no more and may get theirs yet. */
  private maybe(): Told[] {
    const waiting = this.waiting();
    return waiting.length ? this.told.filter((t) => t.loose || waiting.includes(t)) : [];
  }

  /** There is one, or there may be: the next change of ours is not told before that is known (`acting`, in act/act.ts), so of ours there is one at most. */
  unheard(): boolean {
    return this.waiting().length > 0 || this.begun();
  }

  /** The Undo for this change is still to come. */
  expects(cmd: number): boolean {
    return this.waiting().some((t) => t.cmd === cmd);
  }

  /** Gmail's Undo as it is on offer at this look. None when it is not known whose it is. */
  offered(): Offer | null {
    return this.offer;
  }

  /** The Undo that stands in Gmail's notice, for the user to press: the one on offer, or, until the next notice, that of the change before. No z of ours goes there. */
  onShow(): Offer | null {
    return this.offer ?? this.standing;
  }

  /** The user presses Gmail's Undo: where that is for one of several changes, the core has to know. */
  pressed(at: Element): void {
    const e = this.either;
    if (!e?.link.contains(at)) return;
    e.pressed = true;
    this.perhaps(e);
  }

  private perhaps({ cmds, untold }: Either): void {
    this.loop.say({ type: 'perhaps', cmds: [...cmds], ...(untold ? { open: true } : {}) });
  }

  /** It is known what became of something the user pressed (`untold`): a change of this number. Null: Gmail did nothing of it. */
  turnedOut(of: object, cmd: number | null): void {
    const e = this.open;
    if (!e || e.untold !== of) return;
    this.open = e.untold = null;
    if (cmd !== null) e.cmds.push(cmd);
    const t = this.waiting().find((x) => x.cmd === cmd);
    if (t) this.brief(t);
    if (e.pressed) this.perhaps(e);
  }

  /** Gmail was told to take this conversation out of the inbox, at `since` or later, and has yet to give its notice for it. */
  takesOut(id: ThreadId, since: number): boolean {
    return this.told.some((t) => t.shows.gone && t.at >= since && t.ids.includes(id));
  }

  /** Gmail has yet to answer a change: one to this conversation, where one is named. */
  pending(id?: ThreadId): boolean {
    return this.told.some((t) => id === undefined || t.ids.includes(id));
  }

  /** Gmail has yet to show that it made this one, and still has time for that. */
  waits(t: Told): boolean {
    return !t.said && this.told.includes(t);
  }

  /** Gmail has shown the change of these conversations: whoever finds that says it here. (Its notice and its leaving the reader are for the whole change: `isFor`, `took`.) */
  saw(t: Told, ids: readonly ThreadId[]): void {
    for (const id of ids) (t.seen as Set<ThreadId>).add(id);
  }

  /** Gmail left the email it was told to change by itself: it does so only when it took the press. (Of two presses in one step, one of them.) */
  took(t: Told): void {
    if (this.waits(t) && !t.with) this.made(t, false);
  }

  /** These two were told in one step. */
  pair(one: Told, other: Told): void {
    [one.with, other.with] = [other, one];
    this.loop.env.after(SLOW_MS, () => {
      if (!this.told.includes(other)) return;
      one.passed = other.passed = true;
      // (Should it come later than that, it is still for one of them, and not for something the user did.)
      this.aside(HEARD_MS);
      this.loop.settle();
    });
  }

  /** Gmail has shown that it made this one: each of its conversations has, or its notice says that it took the Undo, where that says it all. */
  private shown(t: Told): boolean {
    return t.ids.every((id) => t.seen.has(id)) || (t.taken !== undefined && !t.shows.unsaid);
  }

  /** What Gmail has shown says that it made this change: said here and nowhere else. */
  private made(t: Told, undo: boolean): void {
    t.said = true;
    if (t.op.type === 'inbox') this.back(t.ids);
    this.loop.say({ type: 'acked', cmd: t.cmd, undo });
  }

  /** The user has pressed something about the same mail since, and what came of that has yet to show: how the mail is now may be their doing. */
  private overlaid(t: Told): boolean {
    const p = this.untold();
    return !!p && p.at >= t.at && t.ids.some((id) => p.ids.includes(id));
  }

  /** Nothing has shown that Gmail made this one, and nothing more is waited for: how the mail is has to be looked up. */
  private unshown(t: Told): void {
    this.forget(t);
    this.loop.say({ type: 'silent', cmd: t.cmd });
  }

  /** What Gmail was told about this conversation since a row of it was last drawn: of all that is about one thing the last. Whether Gmail made it is known of those it answered (`said`). */
  since(id: ThreadId): Told[] {
    return [...(this.last.get(id)?.values() ?? [])];
  }

  /** A change of several was told, and Gmail has yet to show that it made it: the ticks it was told with stand. */
  ticked(): boolean {
    return this.told.some((t) => t.ids.length > 1 && !t.said);
  }

  // ---- what Gmail shows ----

  /**
   * What Gmail answers to the changes it was told of: its notice, and what
   * its rows have shown since. An Undo that comes on offer is for the one
   * change that waits for it (`came`).
   */
  hear(): void {
    const doc = this.loop.env.doc;
    const link = undoLink(doc);
    if (this.offer && this.offer.link !== link) this.gone();
    if (link !== this.link) {
      this.link = link;
      this.standing = this.either = null;
      if (link) this.came(link);
    }
    // Gmail's notice with no Undo in it, after its Undo was pressed: "Action undone." It is for the last Undo that was
    // pressed: one pressed before that was answered before the change in between had its notice, or not at all.
    const now = this.loop.env.now();
    const last = this.told.filter((t) => t.undone).pop();
    if (last && !link && notice(doc)) last.taken ??= now;
    for (const t of this.told) {
      if (t.said) continue;
      if (!this.shown(t)) {
        // (Gmail took it, and its row would be back by now.)
        if (t.taken !== undefined && now - t.taken >= SLOW_MS) this.unshown(t);
        continue;
      }
      if (this.overlaid(t)) continue;
      this.made(t, false);
      // (Nothing more is to come for it.)
      if (t.shows.quiet || t.late) this.forget(t);
    }
  }

  /** Gmail may be about to say something that no change to mail is behind: an Undo that comes on offer within `ms` is for that, unless a change waits for one. */
  aside(ms: number): void {
    this.overdue = Math.max(this.overdue, this.loop.env.now() + ms);
  }

  /** An Undo that comes on offer now may be for several changes the user made with one press: it is nobody's, and none is waited for any more. */
  apart(): void {
    for (const t of this.waiting()) {
      t.passed = true;
      this.lapse(t.cmd);
    }
    this.aside(HEARD_MS);
  }

  /** Gmail's Undo has come on offer: whose it is. */
  private came(link: HTMLElement): void {
    const theirs = this.surely();
    const [first, ...more] = theirs ? [] : this.maybe();
    const named = first ? this.named([first, ...more]) : undefined;
    if (named !== undefined) return this.isFor(named, link);
    if (first && (more.length || this.untold())) {
      first.passed = true;
      delete first.loose;
      for (const t of more) this.brief(t);
      if (first.with && more.includes(first.with)) first.half = first.with.half = true;
      this.either = { link, cmds: [first, ...more].map((t) => t.cmd), untold: this.untold(), pressed: false };
      if (this.either.untold) this.open = this.either;
      return this.lapse(first.cmd);
    }
    const second = first || theirs ? undefined : this.second();
    // (It may be the notice nobody waits for any more, of a change whose time was up, or one that is about no mail.)
    if (!first && !second && !theirs && this.loop.env.now() < this.overdue) {
      this.overdue = -Infinity;
      for (const t of this.told) delete t.loose;
      return;
    }
    const t = theirs ?? first ?? second ?? this.whose() ?? this.byHand({ op: AWAY, ids: [], only: true });
    // (The notice before this one was for the other of the two then.)
    if (first?.with && this.told.includes(first.with)) {
      this.forget(first.with);
      if (!first.with.said) this.made(first.with, false);
    }
    this.isFor(t, link);
  }

  private isFor(t: Told, link: HTMLElement): void {
    this.offer = { cmd: t.cmd, op: t.op, ids: t.ids, link, ...(t.only ? { only: t.only } : {}) };
    this.forget(t);
    this.made(t, true);
  }

  /**
   * The notice that has come can be for one of these, or for a label the user
   * pressed since, and says which label it is about. Those before that one get
   * none any more: notices come in the order of the changes. That Gmail made
   * them their rows show, or the subject (hands.ts).
   */
  private named(waiting: Told[]): Told | undefined {
    const label = this.untold()?.label;
    if (waiting.length < 2 && !label) return undefined;
    if (this.untold() && !label) return undefined;
    const at = namedIn(notice(this.loop.env.doc)?.querySelector('.bAq')?.textContent ?? '', [...waiting.map((t) => t.op), ...(label ? [label] : [])]);
    const t = at < 0 ? undefined : (waiting[at] ?? this.whose());
    if (!t) return undefined;
    for (const before of waiting.slice(0, at)) {
      before.passed = true;
      delete before.loose;
      this.lapse(before.cmd);
    }
    return t;
  }

  /**
   * A notice has come that was for this one or for one before it, and of two
   * changes within a moment Gmail may have no other. So this one is waited for
   * no longer than Gmail takes when it is not slow, as with two that are told in
   * one step (`pair`): for all of HEARD_MS nothing else was told, z neither.
   *
   * A slow Gmail may have one for it all the same, and by then something else
   * is told that waits for its own. That Undo can be for either then (`maybe`),
   * and is nobody's: taken for the later one's, z took back the wrong change.
   */
  private brief(t: Told): void {
    this.loop.env.after(Math.max(0, t.at + SLOW_MS - this.loop.env.now()), () => {
      if (!this.told.includes(t) || t.passed) return;
      this.aside(HEARD_MS);
      t.passed = t.loose = true;
      this.lapse(t.cmd);
      this.loop.settle();
    });
  }

  /** What the user pressed a moment ago, where the Undo that has come can be for nothing else. */
  private surely(): Told | null {
    const p = this.untold();
    if (!p?.soon || this.loop.env.now() - p.at > SLOW_MS || this.waiting().some((t) => p.at - t.at <= SLOW_MS)) return null;
    return this.whose();
  }

  /**
   * An Undo came before this one that was for a change of ours, or for what
   * the user had pressed before that. Gmail's notices come in the order of
   * the changes: so that one was for theirs, which Gmail has made then, and
   * this one is for ours. (A label of theirs that was told as they pressed
   * the next thing was told in that very moment, and came before it: that one
   * was for the label then, and this one is for what they pressed.)
   */
  private second(): Told | undefined {
    const pressed = this.untold();
    const ours = pressed && this.open?.untold === pressed ? this.told.find((t) => t.cmd === this.open!.cmds.at(-1) && (t.at > pressed.at || (t.at === pressed.at && t.cmd > 0))) : undefined;
    // (Not waited for any more: this one may be for what they pressed.)
    if (ours?.loose) return undefined;
    const theirs = ours && this.whose();
    if (!theirs) return undefined;
    this.forget(theirs);
    this.made(theirs, false);
    this.lapse(theirs.cmd);
    return ours;
  }

  /**
   * Rows Gmail drew anew, and conversations it took out of the inbox: what
   * they show of the changes Gmail was told of.
   */
  witness({ news, gone }: Drawn): void {
    for (const r of news) this.last.delete(r.id);
    for (const r of news) this.archived.delete(r.id);
    for (const t of this.told) {
      if (t.said) continue;
      for (const r of news) if (t.ids.includes(r.id) && verdict(t.op, r.facts) === true) this.saw(t, [r.id]);
      // Taken out of the inbox: that shows a change that takes it out of there (archive, delete), and no other. Archived
      // it is then, whichever it was. Deleted only where Gmail was not told to archive it before.
      if (t.shows.gone) for (const id of gone) if (t.ids.includes(id) && !(t.op.type === 'trash' && this.archived.has(id))) this.saw(t, [id]);
    }
  }

  private forget(t: Told): void {
    t.stop();
    this.told = this.told.filter((x) => x !== t);
  }

  // ---- Gmail leaving its reader by itself ----

  /** Gmail was told to archive the email in its reader, to delete it or to mark it unread: it will leave the reader by itself. */
  part(id: ThreadId, told: Told): void {
    this.parting?.stop();
    const { env } = this.loop;
    const ms = cleanHash(env.hash()).startsWith('all/') ? Math.max(PART_MS, this.loop.upSince() + FIRST_ALL_MS - env.now()) : PART_MS;
    const p = {
      id,
      told,
      late: false,
      led: false,
      stop: this.loop.env.after(ms, () => {
        p.late = true;
        this.loop.settle();
      }),
    };
    this.parting = p;
  }

  /** Gmail is yet to leave it. `from`: and it is to be at the email of this name (null: at none). It leaves no other for what it was told of that one. */
  isParting(from: string | null = null): boolean {
    const { parting } = this;
    return parting !== null && (from === null || from === (longId(parting.id) ?? from));
  }

  /** The user has just pressed what takes Gmail to its list: that it leaves the email from here on shows nothing of what it was told. */
  led(): void {
    if (this.parting) this.parting.led = true;
  }

  /**
   * Gmail is still on its way out of its reader, where it goes by itself
   * after a change to the email in it (to its list, or to the next email
   * where the user has set it so). Its own step and one of ours would
   * cross: nothing is asked of it until it is there. That it left is said
   * as Gmail's own doing, not as the user's: the reading is not over.
   */
  leaves(w: Where): boolean {
    const p = this.parting;
    if (!p) return false;
    const left = w.at === 'list' || w.at === 'away' || (w.at === 'reader' && w.id !== p.id);
    if (!left && !p.late) return true;
    p.stop();
    this.parting = null;
    if (!left) return false;
    // (Somewhere else altogether, or at another email: that was the user, for all anyone can tell.)
    if (w.at === 'list' && !p.led && this.loop.env.now() - p.told.at <= ITSELF_MS) this.took(p.told);
    // (The user has pressed what leads there as well: it is they who left it, and the reading is over.)
    if (this.loop.shown() !== p.id || (p.led && w.at === 'list')) return false;
    // Back on the list, sooner or later: its kept rows will be behind.
    this.loop.freshen();
    this.loop.moved(w.at === 'reader' ? w.id : null);
    return false;
  }
}
