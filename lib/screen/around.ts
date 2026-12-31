/**
 * What stands around our list: the panel of bundles at its left, the header
 * of the bundle on screen above it, and Gmail's toolbar between that and the
 * rows (toolbar.ts). All are drawn from the core alone, in one go, whenever
 * something changed (lib/widgets has the drawing): which bundles there are
 * and how much is in each, which one is on screen, whether the keys are with
 * the panel.
 *
 * A click on a bundle brings it on screen with the keys in its list. When
 * Gmail shows a view of its own at that moment (Sent, a search, its
 * settings), Gmail is sent to its inbox first: our list stands in the
 * inbox's place and nowhere else.
 *
 * It takes Gmail some seconds after a tab starts to say what is on Home.
 * Until then Home shows its cards as they were when that was last known,
 * with grey shapes for their rows (lib/widgets/skeleton.ts), and the panel
 * says Home's last count.
 *
 * In the first moment of a tab (stage "boot") what will be on screen counts
 * as being there. Until it is known which bundles there are, rows in grey
 * stand for as many as there were the last time. (That is for the moment until
 * the browser's storage has answered: from then on they are listed as they
 * were, lib/core/lastInbox.ts.)
 */
import type { Core } from '../core/core';
import type { HomeCard } from '../core/onHome';
import type { BundleInfo } from '../core/panel';
import { bundleOf, HOME, INBOX, NO_LABEL, partOf, type Op, type ViewKey } from '../core/types';
import { firstOf, type Places, type Stage as Mode } from '../engine/column';
import { Header } from '../widgets/header';
import type { KeysState } from '../widgets/keysCard';
import type { OldAsks, OldState } from '../widgets/oldCard';
import { Panel, type Grey } from '../widgets/panel';
import { Skeleton } from '../widgets/skeleton';
import { Spinner } from '../widgets/spinner';
import type { MorePlace } from './more';
import type { Toolbar } from './toolbar';

/** What a click in the panel or the header asks for that is not the core's to do alone. */
export interface PanelSource {
  /** The bundles are listed by the user's own settings: those were read. */
  known(): boolean;
  /** Gmail goes to its inbox when it shows something else. */
  goHome(): void;
  /** The panel folds to its rail, or unfolds. */
  fold(): void;
  /** Gmail's window for a new message opens. */
  compose(): void;
  /** The bundle of this label is pinned from now on (`on`), or it is not any more. */
  pin(label: string, on: boolean): void;
  /** The panel's edge is dragged: the mouse stands `by` px right of where it took hold of it. Null: it let go. */
  drag(by: number | null): void;
  /** The whole bundle on screen is archived, or deleted. */
  clear(op: Op): void;
  /** The keys for "Sent" and "View all", but for those that are turned off. */
  partKeys(): { sent?: string; all?: string };
  /** Whether Gmail's keyboard shortcuts are off, and the way to turn them on. */
  keys?(): KeysState;
  turnOn?(): void;
  /** The offer to archive old mail, and what it is asked. */
  old?: { readonly state: OldState | null } & OldAsks;
}

/** Home as it was when it was last known what is on it, in whatever tab that was (lib/app/lastHome.ts). */
export interface LastHome {
  /** Its cards. Null: it never was, as far as this browser knows. */
  read(): readonly HomeCard[] | null;
  keep(cards: readonly HomeCard[]): void;
}
const NEVER: LastHome = { read: () => null, keep: () => {} };
/** The bundles as they were counted for the panel. */
export const countedIn = (bundles: readonly BundleInfo[]): Grey => {
  const listed = bundles.filter((b) => b.kind !== 'home');
  const pinned = listed.filter((b) => b.pinned).length;
  return [pinned, listed.length - pinned];
};
/** Nobody knows how many bundles there were: no row stands for any. */
const NONE: Grey = [0, 0];
/** So many rows are drawn for a card nobody knows the number of. */
const SOME = 2;

/**
 * The bundle on screen as the header says it. One the panel does not list
 * is still named: the whole inbox by its own name, and a label's bundle (it
 * was shown with nothing in it, and is no bundle any more) by its label's
 * last part.
 */
export function shownBundle(core: Core): BundleInfo {
  const key = bundleOf(core.view.key);
  const listed = core.bundles().find((b) => b.key === key);
  // (Of a bundle the panel lists as it was the last time the header says nothing new before a row of it is there.)
  const as = (b: BundleInfo): BundleInfo => (core.remembers && !core.rows(key).length ? { ...b, unread: 0 } : b);
  if (listed) return as(listed);
  // (Nor how much of the whole inbox is new while nobody knows what the rest of it is.)
  if (key === INBOX) return core.inboxSoFar() ? { ...core.inbox(), unread: 0 } : as(core.inbox());
  const rows = core.rows(key);
  const unread = rows.filter((id) => core.facts(id)?.unread).length;
  // (That nothing is left in it is said once all of the inbox is known: a tab may start on it, lib/app/lastView.ts. Gmail's
  // first page tells where that is all there is, seconds before the inbox is read: whoever empties a bundle right then is told at once.)
  const base = { key, total: rows.length, unread, color: '', pinned: false, done: !rows.length && (!core.resorting || core.readThrough) && !core.isPart(key) };
  if (key === NO_LABEL) return { ...base, kind: 'nolabel', name: 'No label' };
  const label = key.slice(key.indexOf(':') + 1);
  const cut = label.lastIndexOf('/');
  return { ...base, kind: 'label', label, name: label.slice(cut + 1), ...(cut < 0 ? {} : { parent: label.slice(0, cut) }) };
}

export class Around {
  private panel: Panel | null = null;
  private header: Header | null = null;
  private spinner: Spinner | null = null;
  private skeleton: Skeleton | null = null;
  private places: Places | null = null;
  /** The inbox was read once. */
  private read = false;
  /** The user has picked a bundle in this panel. */
  private picked = false;
  /** How many bundles there were the last time, for as long as there are none to list. Null: nobody knows. */
  grey: Grey | null = null;

  constructor(
    private core: Core,
    private does: PanelSource,
    private more: MorePlace,
    private last: LastHome = NEVER,
    private bar: Toolbar | null = null,
  ) {}

  /** Our elements are on the page: the panel and the header are drawn in them from now on. True when they were not before. */
  into(places: Places): boolean {
    if (places === this.places) return false;
    this.stop();
    this.places = places;
    this.panel = new Panel(places.panel, {
      pick: (key) => this.pick(key),
      fold: () => this.does.fold(),
      compose: () => this.does.compose(),
      pin: (key) => this.pin(key),
      drag: (by) => this.does.drag(by),
      menu: (keyed) => this.more.menu(keyed),
      choose: (id) => this.more.choose(id),
      close: () => this.more.close(),
      turnOn: () => this.does.turnOn?.(),
      ...(this.does.old && { old: this.does.old }),
    });
    this.header = new Header(places.head, { clear: (how) => this.does.clear({ type: how }), view: (part) => void this.core.viewPart(part) });
    this.bar?.into(places.band);
    this.spinner = new Spinner(places.band);
    this.skeleton = new Skeleton(places.band);
    return true;
  }

  private pick(key: ViewKey): void {
    this.picked = true;
    this.does.goHome();
    this.core.show(key, 'list');
  }

  /** The bundle `key` is pinned, or unpinned when it is. (Only a label's bundle can be: not Home, nor "No label".) */
  pin(key: ViewKey): void {
    const b = this.core.bundles().find((x) => x.key === bundleOf(key));
    if (b?.label !== undefined) this.does.pin(b.label, !b.pinned);
  }

  /**
   * `mode`: what is on show. While it is a view of Gmail's own no bundle is
   * marked as the one on screen, but while the keys are with the panel: then
   * it is the one they are on. (Nor in a tab opened on an email, until that is
   * there, but for one the user clicks meanwhile.) `rail`: the
   * panel stands folded. `dark`: Gmail is in a dark theme. `reading`: the
   * inbox is read because the user asked for it, and the sign of that stands
   * in the place of Refresh. `empty`: Gmail's own empty list stands where ours has
   * nothing to show, and the bundle on screen is marked all the same.
   */
  render(mode: Mode, rail: boolean, dark: boolean, reading = false, empty = false): void {
    if (!this.panel || !this.header) return;
    // (How the page looks in the first moment is how it will, as far as that is known.)
    const as = mode === 'boot' ? firstOf(this.places!.host.ownerDocument) : mode;
    const ours = empty || (as !== null && as !== 'native' && as !== 'email');
    // (A refresh the user asked for makes the order due again, not the reading.)
    // (An empty one is known to be by its first page alone.)
    this.read ||= !this.core.noteDue() && (!this.core.resorting || this.core.readThrough || this.core.rows(INBOX).length > 0);
    const v = this.core.view;
    const focused = mode !== 'boot' && v.zone === 'panel';
    // (With the keys in the panel the bundle they are on is what is marked, and that alone.)
    const theirs = !ours && !focused && as !== null;
    const last = this.stillHome();
    // (With the note of the last time about to be there, what the first rows say of the bundles would be on show for some
    // hundredths of a second: other entries, in other places, under the mouse of whoever is about to click.)
    // (And beside a view of Gmail's own the panel said that the inbox was never opened, until the note was there.)
    const soon = this.core.noteDue() || (as === 'native' && !this.read && !this.core.remembers && !this.core.noteSought());
    // (Nor where the inbox is on show, or about to be: its rows are on their way.)
    const grey = soon || (as !== 'native' && !this.read && !this.core.remembers) ? (this.grey ?? NONE) : null;
    const bundles = this.core.bundles().map((b) => (last && b.kind === 'home' ? { ...b, ...last } : b));
    // (Not before it is known that there is no note: the counts are those of the last time in a moment.)
    const short = reading ? null : (this.core.inboxShort() ?? (this.core.noteDue() || !this.core.noteSought() ? null : this.core.inboxSoFar()));
    this.panel.render({ bundles, inbox: this.core.inbox(), on: ours || focused || (mode === 'boot' && this.picked) ? bundleOf(v.key) : null, focused, rail, dark, more: this.more.state(rail, theirs), known: this.does.known(), read: this.read, keys: this.does.keys?.() ?? null, old: this.does.old?.state ?? null, grey, ahead: grey && this.core.stepped(grey[0] + grey[1]), short });
    this.header.render({ bundle: ours ? shownBundle(this.core) : null, dark, part: partOf(v.key), parts: this.core.viewsAll && this.does.partKeys() });
    this.bar?.render(mode, reading);
    this.spinner?.render({ at: reading ? (this.bar?.refreshSpot() ?? null) : null, dark });
    const home = ours && v.key === HOME;
    this.skeleton?.render({ cards: this.cards(), bar: !this.bar?.there, fades: home, narrow: as !== 'list', dark });
  }

  /** Home's cards for as long as it is not known what is on it. Null: it is, or something else is on screen, or Home is one list. */
  private cards(): { name: string; rows: number }[] | null {
    const { core } = this;
    if (!core.waiting || core.view.key !== HOME) return null;
    const kept = this.last.read();
    const last = kept?.length ? kept.map((c) => ({ name: c.name, rows: c.total })) : null;
    // (Not known yet how the user has Home: what the first script drew stays.)
    if (!this.does.known()) return this.skeleton?.there ? last : null;
    // (Nothing was on it: its cards say so.)
    return core.groups() ? (last ?? core.homeNames().map((name) => ({ name, rows: kept ? 0 : SOME }))) : null;
  }

  /**
   * How much was on Home when that was last known, for as long as it is not
   * known in this tab. Null: it is, or what is known of it is on screen, or
   * nobody ever knew.
   */
  private stillHome(): { total: number; unread: number } | null {
    const now = this.core.homeShape();
    // (A tab nobody looks at may be long out of date: what it knows is not what the next one starts with.)
    if (now && this.places?.host.ownerDocument.visibilityState !== 'hidden') this.last.keep(now);
    const was = now || (this.core.view.key === HOME && !this.core.waiting) ? null : this.last.read();
    const sum = (of: 'total' | 'unread'): number => was!.reduce((n, c) => n + c[of], 0);
    return was && { total: sum('total'), unread: sum('unread') };
  }

  /** Nothing of ours stays in the places. */
  stop(): void {
    this.panel?.stop();
    this.header?.stop();
    this.bar?.leave();
    this.spinner?.stop();
    this.skeleton?.stop();
    this.panel = this.header = this.spinner = this.skeleton = null;
    this.places = null;
  }
}
