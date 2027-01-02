/**
 * What the user changes with Gmail itself: its buttons, its menus, its own
 * keys, and the Undo in its notice. It is heard as it is pressed, before
 * Gmail gets to it, and told the core as a change of theirs ('theirs' in
 * core/port.ts): our list follows at once, and z finds it in its place.
 *
 * Two ways, by how sure a press is:
 * - A button that is one of ours too and does it at once (Archive, Delete,
 *   Mark as read or unread, Move to Inbox: in the reader's toolbar, over a
 *   list of Gmail's own beside our panel, on a row there) counts as made at
 *   the press, as it does when it is pressed from here (act/reader.ts).
 * - All else is told once it is seen that Gmail did it. A key does nothing
 *   where Gmail's keys are turned off (known to be, it is not heard at all, or
 *   z would be about it), a menu is closed again, "Report spam" may ask
 *   first. What shows it: Gmail's Undo comes on offer, with nothing
 *   told here to wait for it; Gmail leaves the email by itself right after
 *   (0.13s live, for Snooze and Mute too), which it does not where the user is
 *   known to have gone somewhere; the labels at the subject are other
 *   ones; the star is another one. The words of a notice are never read:
 *   they are in the language of the page.
 *
 * What it is that Gmail did is known by what was pressed. Snooze, Mute,
 * Report spam and Move to are none of our changes: our list shows that the
 * mail left the inbox, and only Gmail's own Undo takes them back. An Undo
 * that comes on offer for something nobody heard is a change of theirs all
 * the same, of which it is not known what mail it is about (answers.ts).
 *
 * Mail can be changed in a way that has no name here and shows nowhere in our
 * list: its category, important or not, a label only some of it had. That is
 * told as just that (OTHER in core/byHand.ts), so that z never goes past it to
 * older mail. So is an entry of a menu that nothing here knows, once Gmail's
 * Undo comes right after it and nothing else explains that: Print has none, and
 * is no change. An entry that says what it does (a star, read or unread) is a
 * change like one of ours, as long as all of the mail was the same before: else
 * the opposite of it is not how the mail was.
 *
 * A draft that is thrown away is no change to mail, and nor is a message that is
 * sent, but they have a notice with an Undo as well. They are heard for that
 * alone: that Undo is not to be taken for one of a change of ours that still
 * waits for its own (answers.ts), and z before it is there is about them.
 *
 * The presses the engine makes for a change of ours are not the user's.
 * Those it makes for a key of theirs in a view of Gmail's own (theirs.ts)
 * are: they are made outside of the engine's loop.
 */
import { CATEGORIES, inverse } from '../core/ops';
import { AWAY, OTHER } from '../core/byHand';
import type { Facts, Op, ThreadId } from '../core/types';
import { changeOf } from './act/changes';
import type { Ticks } from './act/ticks';
import { HEARD_MS, ITSELF_MS, SLOW_MS, type Answers, type Deed, type Offer, type Told } from './answers';
import { buttonAt, dialogUp, emailIn, headOf, headStars, isList, isOn, isTicked, itemCheck, itemLabel, labelItem, notice, readRows, starItem, starOf, systemNames, undoLink } from './dom';
import { sends, throwsAway } from './draft';
import type { Asked } from './inbox';
import type { Reader, Turn } from './loop';
import { menuAt } from './popups';
import { isOurs } from './press';
import { inDrafts, inTrashOrSpam } from './theirs';

/** A star shows what a click made of it at once in the reader, and within this in a row (0.07-0.3s live). After that the click did nothing. */
export const STAR_MS = 400;

type LabelOp = Extract<Op, { type: 'label' }>;
type Check = ReturnType<typeof itemCheck>;

/** Something the user pressed, of which it is yet to be seen that Gmail did it. */
interface Doing extends Deed {
  at: number;
  /** The labels at the subject as they were: what is another one after it is what they did. */
  labels: readonly string[] | null;
  /** Which label it is, and whether it goes on or off, where the press says so: the x of one, or one of the label menu for a single email. */
  label?: LabelOp;
  /** Pressed twice. */
  again: boolean;
  /** See Pressed. */
  soon?: true;
  /** Gmail's Undo for it came before the labels at the subject were other ones: it is told already, and which label it was comes later. */
  told?: Told;
}

/** A click on a star that has not shown yet. `on`: what it makes of it. `tell`: as what the user did, once. */
interface Starred {
  id: ThreadId;
  on: boolean;
  tell(): Told;
  stop(): void;
}

const ARCHIVE: Op = { type: 'archive' };
const TRASH: Op = { type: 'trash' };
/** Gmail's numbers for the buttons that do at once what a change of ours does. (Move to Inbox, 8, depends on where the mail is.) */
const NUMBERS: Record<string, Op> = { 7: ARCHIVE, 10: TRASH, 1: { type: 'read', on: true }, 2: { type: 'read', on: false } };
const SPAM = '9';
/** Back to the list, over the reader. */
const BACK = '19';
/** Gmail's own keys that change the email that is up, or the ticked rows. (Those of ours that are the same never get here while they are ours.) */
const KEYS: Record<string, Op | 'away'> = { '!': 'away', m: 'away', '=': OTHER, '+': OTHER, '-': OTHER, y: ARCHIVE, e: ARCHIVE, '[': ARCHIVE, ']': ARCHIVE, '#': TRASH, I: { type: 'read', on: true }, U: { type: 'read', on: false } };

/** A menu of Gmail's: right under body, or in the page. */
const MENU = 'div[role="menu"]';
const ITEM = '[role="menuitem"], [role="menuitemcheckbox"]';

/**
 * What an item of one of Gmail's menus does to the mail it is for. Looked up on
 * real Gmail: Snooze's menu is div.brx, and its "Pick date & time" (icon .bsJ)
 * opens a dialog first; Move to's items are div.J-N[act="76"] with the label's
 * path as title, and 9 Spam, 10 Trash; Mute has the icon .vObQUe under More,
 * .aDE.s1 in the right-click menu, where Archive has .aDD and Delete .aDF.
 * Mark as read has .tQ7uhd under More and Mark as unread .xdwIuc. In the
 * right-click menu the two have the same, .iA7v7d: which it is the mail says,
 * where all of it is the same (`all`; null where not). 'labels': it is seen at
 * the subject what it did. Null: nothing known here.
 */
function meaning(item: Element, menu: Element, all: (what: 'unread' | 'starred') => boolean | null): Op | 'away' | 'labels' | null {
  if (menu.matches('.brx')) return 'away';
  if (item.querySelector('.vObQUe, .aDE.s1')) return 'away';
  if (item.querySelector('.aDD')) return ARCHIVE;
  if (item.querySelector('.aDF')) return TRASH;
  const read = item.querySelector('.iA7v7d, .tQ7uhd, .xdwIuc');
  if (read) {
    const unread = all('unread');
    return unread === null ? OTHER : { type: 'read', on: read.matches('.iA7v7d') ? unread : read.matches('.tQ7uhd') };
  }
  const on = starItem(item);
  if (on !== null) return all('starred') === !on ? { type: 'star', on } : OTHER;
  if (item.matches('.J-N[act]')) {
    const act = item.getAttribute('act');
    // (To one of the inbox's tabs it stays in the inbox.)
    if (act === '76') return CATEGORIES.has(item.getAttribute('title') ?? '') ? OTHER : 'away';
    return act === '10' ? TRASH : act === SPAM ? 'away' : null;
  }
  // (Manage labels leads to Gmail's settings. Create new asks for a name first, and the mail has that label then.)
  return menu.querySelector('input.bqf') && item.getAttribute('act') !== '78' ? 'labels' : null;
}

/** What was pressed, as it is told once it is seen that Gmail did it. */
const deedOf = (does: Op | 'away', ids: readonly ThreadId[]): Deed => (does === 'away' ? { op: AWAY, ids, only: true } : does === OTHER ? { op: OTHER, ids: [], only: true } : { op: does, ids });

/** The same while it is not known what Gmail made of it: only that there was something, and whether that was about mail. */
const barely = ({ op, ids }: Deed): Deed => ({ op: ids.length ? OTHER : op, ids: [], only: true });

const isSame = (a: LabelOp, b: LabelOp): boolean => a.label === b.label && a.on === b.on;

/**
 * What a press on the name in an item of Gmail's label menu does.
 * Undefined: it is no label, or some of the emails have it and nobody knows
 * what becomes of that.
 */
function labelled(item: Element): LabelOp | undefined {
  const label = itemLabel(item);
  const is = itemCheck(item);
  if (!item.matches('.J-LC') || !label || CATEGORIES.has(label) || is === 'some') return undefined;
  return { type: 'label', label, on: is === 'off' };
}

/** What of the engine this works with. */
interface Parts {
  loop: Turn & Reader;
  inbox: Pick<Asked, 'takenOutUnseen' | 'comingBack' | 'starred' | 'starredUnseen'>;
  ticks: Pick<Ticks, 'owe'>;
  answers: Pick<Answers, 'apart' | 'byHand' | 'known' | 'offered' | 'onShow' | 'part' | 'isParting' | 'led' | 'pressed' | 'turnedOut' | 'takesOut' | 'whose' | 'begun' | 'untold' | 'ended' | 'hear' | 'saw' | 'since' | 'waits'>;
  /** The engine is at work with Gmail right now: a press that is made is one of its own. */
  working: () => boolean;
  /** The next number of the core's counter. */
  tick: () => number;
  /** The user pressed Gmail's Undo, and what it takes back is not known: Gmail's list will show it, where it has all of the inbox. */
  unknown: () => void;
  /** Gmail's keys are known to be turned off. */
  keysOff: () => boolean;
  /** The user is known to have taken Gmail where it is themselves, since then (strays.ts). */
  went: (since: number) => boolean;
}

export class ByHand {
  private doing: Doing | null = null;
  /** An entry they picked in a menu that nothing here knows. Most are no change to mail (Print): it counts as nothing but what an Undo that comes on offer may be for. */
  private maybe: Doing | null = null;
  /** Oldest first. */
  private stars: Starred[] = [];
  /** What was last told, when, and the mail Gmail may still leave by itself for it. `again`: it was pressed twice, and Gmail may give its Undo twice. */
  private did: { told: Told; ids: readonly ThreadId[]; at: number; again: boolean } | null = null;
  /** The button or the item the mouse went down on: only there does it do something as it goes up. */
  private down: Element | null = null;
  /** The mail Gmail's open menu is for, where that is not what is up or ticked: opened from our list (act/gmails.ts), or from a row. */
  private menuFor: readonly ThreadId[] | null = null;
  /** The labels whose box was pressed in the label menu that is open, which waits for its Apply: how each stood before the first press, and how it stands. */
  private boxes = new Map<string, { was: Check; is: Check }>();
  /** Something was picked in the menu that is for it, whatever that does. (A word in Move to and Enter picks an entry that nothing here tells.) */
  picks = false;
  /** z went to Gmail while this was on offer: whether Gmail took it is yet to be seen. */
  private z: { offer: Offer; at: number } | null = null;
  /** The labels they pressed a moment ago and that were told before the subject showed them: found there later they are no news, but what `told` stands for is made (`showsKnown`). */
  private known: { op: LabelOp; id: ThreadId; at: number; told?: Told }[] = [];
  /** The place of Gmail's notice: nothing else tells when it comes or goes. */
  private place: { el: Element; stop: () => void } | null = null;
  private stops: (() => void)[] = [];

  constructor(private parts: Parts) {}

  start(): void {
    const { doc } = this.parts.loop.env;
    const hear = <T extends Event>(type: string, fn: (e: T) => void): void => {
      const heard = (e: Event): void => {
        if (!(isOurs(e) && this.parts.working())) fn(e as T);
      };
      doc.addEventListener(type, heard, true);
      this.stops.push(() => doc.removeEventListener(type, heard, true));
    };
    hear<MouseEvent>('mousedown', (e) => (this.goesOn(e), (this.down = e.button ? null : this.pressable(e.target))));
    hear<MouseEvent>('mouseup', (e) => {
      const at = this.down;
      this.down = null;
      if (at && !e.button && this.pressable(e.target) === at) this.pressed(at, e.target as Element);
    });
    hear<MouseEvent>('click', (e) => (this.written(e), this.clicked(e.target as Element)));
    hear<KeyboardEvent>('keydown', (e) => (this.goesOn(e), this.written(e), this.typed(e)));
    const { answers, loop } = this.parts;
    answers.whose = () => this.heard();
    answers.begun = () => [this.doing, this.maybe].some((d) => d !== null && loop.env.now() - d.at < SLOW_MS);
    answers.untold = () => this.doing;
    // (Which labels an email has is another matter now: what of that was theirs cannot be told any more. All else
    // may still show: Gmail's word on it can come after a change of ours was told.)
    answers.ended = () => void (this.doing?.labels && (this.doing = null));
  }

  stop(): void {
    for (const s of this.stops.splice(0)) s();
    for (const s of this.stars.splice(0)) s.stop();
    this.place?.stop();
    this.place = this.doing = this.maybe = this.did = this.z = this.down = this.menuFor = null;
  }

  /** It is yet to be seen whether Gmail did what was pressed. */
  get busy(): boolean {
    return this.doing !== null || this.z !== null;
  }

  /** The menu of Gmail's that comes up next is for this mail, until it is closed. */
  about(ids: readonly ThreadId[] | null): void {
    this.menuFor = ids;
    this.picks = false;
    this.boxes.clear();
  }

  /** The user has asked Gmail for something that shows as mail leaving the inbox, with a button of ours (act/gmails.ts). */
  leaving(ids: readonly ThreadId[]): void {
    this.begin(deedOf('away', ids));
  }

  /** Or for something that leaves it where it is and has no name here. */
  changing(): void {
    this.begin(deedOf(OTHER, []));
  }

  // ---- what is pressed ----

  /**
   * A menu is over with the first press or key outside of it: however it was
   * closed, no other comes up without one. (Nothing else told so of one that a
   * row of Gmail's own had opened: whatever was picked over the next email was
   * told of that row's mail. Seen on the stand-in, 2026-12-31.) A key on the
   * button it hangs from is the menu's own: More's has the focus there.
   */
  private goesOn(e: MouseEvent | KeyboardEvent): void {
    const at = (e.composedPath()[0] ?? e.target) as Element;
    if (!(e.type === 'keydown' ? menuAt(at) : at.closest?.(MENU))) this.menuFor = null;
  }

  /** What takes the mouse going down and up: a button of a toolbar, an item of a menu. */
  private pressable(target: EventTarget | null): Element | null {
    const at = target as Element | null;
    return at?.closest?.(`div.T-I[role="button"], ${ITEM}`) ?? null;
  }

  private pressed(at: Element, on: Element): void {
    const menu = at.closest(MENU);
    if (menu) return this.picked(at, menu, on);
    this.boxes.clear();
    const act = at.getAttribute('act') ?? '';
    if (act === BACK) {
      this.parts.answers.led();
      // (Nor is it Gmail leaving the email by itself for what they did to it a moment before, which it may not have taken.)
      if (this.did) this.did.ids = [];
    }
    // (On an email Gmail is leaving for it already: that is no other change.)
    if (this.parts.answers.isParting()) return void (this.did && (this.did.again = true));
    const view = this.parts.loop.view();
    const ids = at.closest('div.aeH, div.G-atb') ? this.mail() : [];
    if (!view || !ids.length) return this.next();
    const op = act === '8' ? this.toInbox(view) : NUMBERS[act];
    if (op) return this.made(op, ids);
    if (act === SPAM) return this.begin(deedOf('away', ids));
    // (Anything else ends what was begun: Back is no answer of Gmail's to a key pressed before it.)
    this.next();
  }

  private toInbox(view: HTMLElement): Op {
    return { type: 'inbox', from: headOf(view)?.trash ? 'trash' : 'archive' };
  }

  /** An item of one of Gmail's menus, with the mouse on this part of it, or with Enter. */
  private picked(item: Element, menu: Element, on = item): void {
    this.picks = true;
    const ids = this.menuFor ?? this.mail();
    if (!ids.length || item.getAttribute('aria-disabled') === 'true') return;
    const does = meaning(item, menu, (what) => this.all(ids, what));
    if (does === 'labels') return this.inLabels(item, menu, ids, on);
    // (Not one that opens another menu: what is picked in that is what counts.)
    if (!does) return void (item.hasAttribute('aria-haspopup') || (this.maybe = this.pressedNow(deedOf(OTHER, ids))));
    // (What an entry with no number does that is a change of ours too it does at once, as the buttons of the toolbar do.)
    if (does !== 'away' && !item.hasAttribute('act')) return this.made(does, ids);
    // (Snooze's own dialog comes first: what is picked there is heard by its Undo alone, with the mail that is known now.)
    this.begin(deedOf(does, ids));
  }

  /** Whether all of this mail is unread, or has a star, going by its rows or by the email that is up. Null: only some of it, or that is not to be seen. */
  private all(ids: readonly ThreadId[], what: keyof Pick<Facts, 'unread' | 'starred'>): boolean | null {
    const view = this.parts.loop.view();
    if (!view) return null;
    const are = isList(view) ? readRows(view, systemNames(view.ownerDocument)).filter((r) => ids.includes(r.id)).map((r) => r.facts[what]) : [what === 'starred' && headStars(view).some(isOn)];
    return are.length === ids.length && are.every((is) => is === are[0]) ? are[0]! : null;
  }

  /**
   * Something pressed in Gmail's label menu, whichever button or row it came up
   * for, and for however many emails (live 2026-12-30). The name of a label, the
   * item beside name and box, or Enter on it, does it at once. Its box does nothing before Apply (the item
   * with no number), and by then the labels that were pressed are known, and
   * what became of each: on or off for all of them, or as it was. (Which of the
   * emails that changes the core knows: core/byHand.ts.) Of several labels it is
   * not known which of them Gmail's Undo is for. So that is left alone, and each
   * is taken back by itself, all by one z. (A category among them cannot be:
   * no row says which one the mail was in.)
   */
  private inLabels(item: Element, menu: Element, ids: readonly ThreadId[], on: Element): void {
    this.stand(menu);
    if (on.closest('.J-LC-Jo')) {
      const label = itemLabel(item);
      const was = itemCheck(item);
      if (!this.boxes.has(label)) this.boxes.set(label, { was, is: was });
      return;
    }
    const applies = !item.matches('.J-LC') && !item.hasAttribute('act');
    const changed = applies ? [...this.boxes].filter(([, { was, is }]) => is !== was && is !== 'some') : [];
    const all = changed.filter(([label]) => !CATEGORIES.has(label)).map(([label, { is }]): LabelOp => ({ type: 'label', label, on: is === 'on' }));
    const op = applies && this.boxes.size === 1 ? all[0] : labelled(item);
    this.boxes.clear();
    if (all.length && !op) return this.together(all, ids, changed.length > all.length);
    // (Where that email is not up, as with the menu of a row, no subject will show it, and the press says all there is to
    // know. Waited for all the same it was told with no name, and z went past it to the change before. What is not known,
    // a category say, or a label only some of them have: its notice tells that there was something.)
    if (op && !this.isUp(ids)) this.made(op, ids);
    else this.begin({ op: OTHER, ids, only: true }, this.labels(), op);
  }

  /** Several changes to labels, by one press. `other`: and one to their category. */
  private together(all: readonly LabelOp[], ids: readonly ThreadId[], other: boolean): void {
    const { answers, tick } = this.parts;
    this.next();
    answers.hear();
    answers.apart();
    const step = tick();
    // (Before the others: Gmail's Undo is held to be for the last one that is told, and there is none for this one alone.)
    if (other) answers.byHand({ ...deedOf(OTHER, ids), step }, { quiet: true });
    for (const op of all) answers.byHand({ op, ids, step }, { quiet: true });
    this.soon();
  }

  /** How the labels that were pressed stand now. (Looked at before each press and each key in the menu: a word in its filter box takes them out of it.) */
  private stand(menu: Element): void {
    for (const [label, box] of this.boxes) {
      const item = labelItem(menu as HTMLElement, label);
      if (item) box.is = itemCheck(item);
    }
  }

  /** What takes a click alone: the Undo in the notice, a star, a row's own buttons, the x of a label at the subject. */
  private clicked(at: Element): void {
    const { loop, answers } = this.parts;
    const view = loop.view();
    const offer = answers.onShow();
    if (offer?.link.contains(at)) return this.undone(offer);
    if (undoLink(loop.env.doc)?.contains(at)) {
      answers.pressed(at);
      this.parts.unknown();
    }
    if (!view || !at.closest) return;
    const tr = at.closest<HTMLElement>('tr.zA');
    if (tr && !view.contains(tr)) return;
    if (tr) {
      const id = readRows(view, systemNames(loop.env.doc)).find((r) => r.el === tr)?.id;
      if (id === undefined) return;
      const act = buttonAt(at);
      const star = at.closest('td.apU');
      if (act) this.made(act === 'archive' ? ARCHIVE : act === 'trash' ? TRASH : { type: 'read', on: act === 'read' }, [id]);
      else if (star) this.starred(id, view, () => [starOf(tr)].filter((s) => s !== null));
      else if (at.closest('li.bqX')) this.menuFor = [id];
      return;
    }
    const id = emailIn(view);
    if (id === null || !view.contains(at)) return;
    if (at.closest('.hO')) this.unlabelled(id, at);
    else if (headStars(view).some((star) => star.contains(at))) this.starred(id, view, () => headStars(view));
  }

  /** Something that is written, and no mail (see above). (That a message was sent Gmail says once it is, which takes as long as it takes.) */
  private written(e: Event): void {
    const gone = throwsAway(e);
    if (!gone && !sends(e)) return;
    this.begin({ op: AWAY, ids: [], only: true });
    if (gone) this.doing!.soon = true;
  }

  /** The x of a label at the subject. (That of the inbox stands there too, or of a category: those are no labels.) */
  private unlabelled(id: ThreadId, at: Element): void {
    const labels = this.labels();
    const name = at.closest('.ahR')?.querySelector('.hN')?.getAttribute('data-name')?.trim();
    this.begin({ op: OTHER, ids: [id], only: true }, labels, name !== undefined && labels.includes(name) ? { type: 'label', label: name, on: false } : undefined);
  }

  private typed(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const at = (e.composedPath()[0] ?? e.target) as Element;
    const menu = menuAt(at);
    if (menu) this.stand(menu);
    else this.boxes.clear();
    if (e.key === 'Enter' || e.key === ' ') {
      // (The one that is lit up, else the one that has the focus. A label is lit up for Enter alone: the space goes into the filter box.)
      const item = menu?.querySelector(e.key === 'Enter' ? '.J-N-JT, .J-LC-JT' : '.J-N-JT') ?? (at.closest?.(ITEM) || null);
      return item ? this.picked(item, item.closest(MENU)!) : undefined;
    }
    if (menu || this.parts.keysOff() || at.matches?.('input, textarea, [contenteditable="true"]')) return;
    if (e.key === 'z') {
      const offer = this.parts.answers.offered();
      if (offer) this.z = { offer, at: this.parts.loop.env.now() };
      return this.soon();
    }
    const op = KEYS[e.key];
    const ids = op ? this.mail() : [];
    if (op && ids.length) this.begin(deedOf(op, ids));
  }

  /** The mail Gmail's buttons and keys are about: the ticked rows of the list on show, else the email that is up. */
  private mail(): ThreadId[] {
    const view = this.parts.loop.view();
    if (!view) return [];
    const ticked = isList(view) ? readRows(view, systemNames(view.ownerDocument)).filter((r) => isTicked(r.el)) : [];
    const up = emailIn(view);
    return ticked.length ? ticked.map((r) => r.id) : up === null ? [] : [up];
  }

  /** This very email is up: its labels are to be seen at the subject. */
  private isUp(ids: readonly ThreadId[]): boolean {
    const view = this.parts.loop.view();
    return !!view && emailIn(view) === ids.join();
  }

  private labels(): readonly string[] {
    const view = this.parts.loop.view();
    return (view && headOf(view)?.labels) ?? [];
  }

  // ---- what comes of it ----

  private soon(): void {
    this.parts.loop.env.after(0, () => this.parts.loop.settle());
  }

  private pressedNow(deed: Deed): Doing {
    return { ...deed, labels: null, at: this.parts.loop.env.now(), stamp: this.parts.tick(), again: false };
  }

  private begin(deed: Deed, labels: readonly string[] | null = null, label?: LabelOp): void {
    const { answers } = this.parts;
    // (What was on offer up to now is not for this.)
    answers.hear();
    const was = this.doing;
    this.next();
    this.doing = { ...this.pressedNow(deed), labels, ...(label ? { label } : {}), again: was?.op.type === deed.op.type && was.ids.join() === deed.ids.join() };
    this.soon();
  }

  /**
   * They press the next thing, and the label they pressed before it has yet to
   * show at the subject. It is told now, for the press says which one it is.
   * Forgotten here it was never told; found at the subject together with the
   * next one, nothing said which of the two was the later, and z took back the
   * first.
   */
  private next(): void {
    const d = this.doing;
    this.doing = this.maybe = null;
    if (!d?.label) return;
    const { answers } = this.parts;
    this.knows(d.label, d.ids);
    // (Its Undo has come already.)
    if (d.told) return answers.known(d.told, { op: d.label, ids: d.ids });
    const t = answers.byHand({ op: d.label, ids: d.ids, stamp: d.stamp });
    // (Where the subject had it that way at the press already, that says nothing.)
    if (d.labels!.includes(d.label.label) !== d.label.on) this.known.at(-1)!.told = t;
    answers.turnedOut(d, t.cmd);
  }

  private knows(op: LabelOp, ids: readonly ThreadId[]): void {
    this.known = [...this.known.filter((k) => k.op.label !== op.label), { op, id: ids[0]!, at: this.parts.loop.env.now() }];
  }

  /**
   * A label that was told as the user went on to the next one is at the subject
   * now, or gone from there: Gmail made it. Its notice may never come, for the
   * next one's took its place, and until it is known to be made the z that takes
   * it off waits, and that of the next one with it.
   */
  private showsKnown(): void {
    const waits = this.known.filter((k) => k.told && this.parts.answers.waits(k.told));
    const view = waits.length ? this.parts.loop.view() : null;
    const up = view && !isList(view) ? emailIn(view) : null;
    for (const k of waits) {
      if (k.id !== up || this.labels().includes(k.op.label) !== k.op.on) continue;
      this.parts.answers.saw(k.told!, [k.id]);
      delete k.told;
      this.soon();
    }
  }

  /** Gmail does this at the press: the user has told it. */
  private made(op: Op, ids: readonly ThreadId[]): void {
    this.next();
    // (Among the drafts it is the draft that is thrown away, and the conversation stays where it is. In Trash and in Spam the mail is gone for good, and was in no list of ours.)
    const at = this.parts.loop.env.hash();
    if (op === TRASH && (inDrafts(at) || inTrashOrSpam(at))) return;
    this.parts.answers.hear();
    this.tell(deedOf(op, ids));
    this.soon();
  }

  private tell(deed: Deed & Partial<Doing>): Told {
    const { loop, inbox, answers } = this.parts;
    const change = changeOf(deed.op) ?? {};
    const parts = 'parts' in change && change.parts;
    // (A star comes here from Gmail's menu alone. That one has a notice, 88 to 96ms after the press: live 2026-12-26.)
    const t = answers.byHand(deed, deed.op.type === 'star' ? {} : change);
    answers.turnedOut(deed, t.cmd);
    this.did = { told: t, ids: parts ? deed.ids : [], at: loop.env.now(), again: !!deed.again };
    if (deed.op.type === 'star') for (const id of deed.ids) inbox.starredUnseen(id, deed.op.on);
    if ('leaves' in change && change.leaves) for (const id of deed.ids) inbox.takenOutUnseen(id);
    // Gmail leaves the email in its reader by itself for it.
    const view = loop.view();
    const up = view && !isList(view) ? emailIn(view) : null;
    if (parts && up !== null && deed.ids.includes(up)) answers.part(up, t);
    return t;
  }

  /** The Undo that has come on offer is for what was pressed last, if that was not long ago. */
  private heard(): Told | null {
    const { doing: d, did, maybe } = this;
    const from = this.parts.loop.env.now() - HEARD_MS;
    if (!d && did?.again && did.at >= from) {
      did.again = false;
      return did.told;
    }
    // (Where a draft or a message sent before it may explain it too, nobody can tell which: then z rather says that this one stays.)
    const mail = d !== null && d.at >= from && (d.ids.length > 0 || d.op === OTHER);
    if (maybe && maybe.at >= from && !mail) {
      this.maybe = null;
      return this.tell(maybe);
    }
    if (!d || d.at < from) return null;
    // (Which label it was is seen a moment later: `relabelled`.)
    if (d.labels) return (d.told = this.parts.answers.byHand({ ...barely(d), stamp: d.stamp }));
    this.doing = null;
    return this.tell(d);
  }

  /** The user pressed Gmail's own Undo while it was known what it was for. */
  private undone(o: Offer): void {
    const { inbox, ticks, answers } = this.parts;
    this.z = null;
    // (What they pressed a moment before that has its own notice still to come. Forgotten here, the Undo in that was
    // taken for the one of a change of ours told since: z took a label off, and the mail stayed in Spam. Not so of a
    // label: this Undo may change those at the subject too.)
    if (this.doing?.labels) this.doing = null;
    if (o.ids.length > 1) ticks.owe(o.ids);
    const back = inverse(o.op);
    if (back.type === 'inbox') inbox.comingBack(o.ids);
    if (back.type === 'star') inbox.starred(o.ids, back.on);
    answers.byHand({ op: back, ids: o.ids }, o.only ? { unsaid: true } : {}, o.cmd);
    this.soon();
  }

  /**
   * A star was clicked: what it is after that is what the user did. (Not every click takes one off: act/star.ts.)
   * Of several clicks on one, each is known by the star turning once more.
   */
  private starred(id: ThreadId, view: HTMLElement, find: () => readonly HTMLElement[]): void {
    const { loop, inbox, answers, tick } = this.parts;
    this.maybe = null;
    const stamp = tick();
    const was = this.stars.findLast((s) => s.id === id)?.on ?? find().some(isOn);
    let told: Told | null = null;
    const look = (): void => {
      const stars = find();
      // (None for a moment: Gmail builds the email anew.)
      if (!stars.length || stars.some(isOn) === was || this.stars.find((s) => s.id === id) !== me) return;
      end();
      answers.saw(me.tell(), [id]);
      loop.settle();
    };
    const stops = [loop.env.watch(view, look), loop.env.after(STAR_MS, () => end())];
    const me: Starred = {
      id,
      on: !was,
      tell() {
        if (told) return told;
        inbox.starredUnseen(id, me.on);
        return (told = answers.byHand({ op: { type: 'star', on: me.on }, ids: [id], stamp }, { quiet: true }));
      },
      stop: () => stops.forEach((stop) => stop()),
    };
    const end = (): void => {
      me.stop();
      this.stars = this.stars.filter((s) => s !== me);
    };
    this.stars.push(me);
  }

  /**
   * z is pressed behind it, and nothing has shown of it yet, for as long as it
   * is waited for (HEARD_MS): it is told now, and z is about that. Not of which
   * mail: it may be nothing, and Gmail's Undo knows. True: there was something.
   * (Its Undo alone may have come: then it is told, and z is about that one.
   * Told once more, that Undo was off, and z changed nothing with Gmail's Undo
   * there to press.)
   *
   * But of a label whose x was clicked, or that was pressed in Gmail's label
   * menu, all is known. So z takes that back also where Gmail has no Undo for
   * it, and a change of ours to that very label that Gmail has not answered is
   * over (`overtaken` in core/commands.ts): it was told once more, and the label
   * they had taken off was back on.
   */
  admit(): boolean {
    const { loop, answers } = this.parts;
    for (const s of this.stars) s.tell();
    // (An entry nothing here knows is waited for only as long as Gmail takes when it is not slow: z a second after Print is for the change before.)
    const d = this.doing ?? (answers.begun() ? this.maybe : null);
    if (!d) return this.stars.length > 0;
    this.doing = null;
    if (d === this.maybe) this.maybe = null;
    const known: Deed = d.label === undefined ? barely(d) : { op: d.label, ids: d.ids };
    if (d.label) this.knows(d.label, d.ids);
    const told = d.told ?? answers.byHand({ ...known, stamp: d.stamp });
    answers.turnedOut(d, told.cmd);
    // (For another label it never leaves the email.)
    this.did = { told, ids: d.labels ? [] : d.ids, at: loop.env.now(), again: d.again };
    return true;
  }

  // ---- for the loop ----

  /** At every look, once it is known what Gmail's notice says. */
  look(): void {
    const { answers } = this.parts;
    const { env } = this.parts.loop;
    this.watch();
    this.showsKnown();
    const now = env.now();
    if (this.z) {
      // "Action undone.": the notice stands there with no Undo in it.
      if (!undoLink(env.doc) && notice(env.doc)) return this.undone(this.z.offer);
      // (Later than that it is no answer to the key.)
      if (now - this.z.at > ITSELF_MS) this.z = null;
    }
    const d = this.doing;
    if (!d) return;
    // (Gmail asks something first: a day and a time to snooze to, whether to unsubscribe too.)
    if (dialogUp(env.doc)) d.at = now;
    if (d.labels) this.relabelled(d);
    if (this.doing !== d || now - d.at <= HEARD_MS) return;
    this.doing = null;
    answers.turnedOut(d, null);
  }

  /**
   * The labels at the subject are other ones than they were at the press: each that came or went is a change of theirs.
   * (As long as that email is up. Once it is left there is no subject to read them at, and that is no word on them. Back
   * on the list, its row may well be the one that is ticked, for a change of ours: with no labels to be seen all of them
   * counted as taken off.)
   */
  private relabelled(d: Doing): void {
    if (!this.isUp(d.ids)) return;
    const now = this.labels();
    const was = d.labels!;
    const { answers } = this.parts;
    const all: LabelOp[] = [...was.filter((l) => !now.includes(l)).map((label): LabelOp => ({ type: 'label', label, on: false })), ...now.filter((l) => !was.includes(l)).map((label): LabelOp => ({ type: 'label', label, on: true }))];
    // (Not what Gmail was told by us right before the press, and had not shown there by then.)
    const ours = d.ids.flatMap((id) => answers.since(id)).filter((t) => t.cmd > 0);
    const ops = all.filter((op) => !ours.some((t) => t.op.type === 'label' && isSame(t.op, op)) && !this.isKnown(op, d));
    if (!ops.length) return;
    this.doing = null;
    const o = answers.offered();
    // (Its notice may have been there first. For several labels at once there is one Undo: that is for all of them, and z
    // is about one: they are taken back one by one.)
    if (ops.length === 1 && o && o.cmd < 0 && !o.ids.length) return answers.known(o, { op: ops[0]!, ids: d.ids });
    for (const op of ops) {
      const t = answers.byHand({ op, ids: d.ids, stamp: d.stamp }, ops.length > 1 ? { quiet: true } : {});
      answers.saw(t, d.ids);
      answers.turnedOut(d, t.cmd);
    }
  }

  /** This one was told as the next thing was pressed. (Unless it is what they pressed last: on, off and on again.) */
  private isKnown(op: LabelOp, d: Doing): boolean {
    const from = this.parts.loop.env.now() - HEARD_MS;
    return !(d.label && isSame(d.label, op)) && this.known.some((k) => k.at >= from && d.ids.includes(k.id) && isSame(k.op, op));
  }

  /** Gmail took these out of the inbox just now: what the user pressed is done, also where no notice comes for it. */
  witness(gone: readonly ThreadId[]): void {
    const d = this.doing;
    // (Not where a change of ours that takes it out was told since: it left for that, for all anyone can tell.)
    if (!d || d.labels || !changeOf(d.op)?.gone || !d.ids.some((id) => gone.includes(id) && !this.parts.answers.takesOut(id, d.at))) return;
    this.doing = null;
    this.tell(d);
  }

  /** Gmail has taken these off a list that no reading of the inbox tells of, for something in its menu that nobody heard being picked (a word in Move to, and Enter). */
  took(ids: readonly ThreadId[]): void {
    if (this.doing) return this.witness(ids);
    const { answers, inbox } = this.parts;
    const deed: Deed = { op: AWAY, ids, only: true };
    const o = answers.offered();
    // (Its Undo is yet to come, or was there first.)
    if (!o || o.cmd >= 0 || o.ids.length) return this.begin(deed);
    for (const id of ids) inbox.takenOutUnseen(id);
    answers.known(o, deed);
  }

  /** Gmail's reader does not show this email any more, and nobody here asked for that. True: Gmail left it by itself, for what the user did to it. (Not where they went somewhere: that says nothing of what they pressed before.) */
  left(id: ThreadId): boolean {
    const { doing: d, did, parts } = this;
    const since = parts.loop.env.now() - ITSELF_MS;
    const isFor = (is: { ids: readonly ThreadId[]; at: number } | null): boolean => !!is && is.ids.includes(id) && is.at >= since && !parts.went(is.at);
    if (!d || d.labels || !isFor(d)) return isFor(did);
    this.doing = null;
    parts.answers.saw(this.tell(d), [id]);
    return true;
  }

  /** Gmail's notice is followed from the moment there is a place for it. */
  private watch(): void {
    const { env, settle } = this.parts.loop;
    if (this.place?.el.isConnected) return;
    this.place?.stop();
    const el = env.doc.querySelector('div.b8.UC')?.parentElement;
    this.place = el ? { el, stop: env.watch(el, settle) } : null;
  }
}
