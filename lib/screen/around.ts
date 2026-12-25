/**
 * What stands around our list: the panel of bundles at its left and the
 * header of the bundle on screen above it. Both are drawn from the core
 * alone, in one go, whenever something changed (lib/widgets has the
 * drawing): which bundles there are and how much is in each, which one is
 * on screen, whether the keys are with the panel.
 *
 * A click on a bundle brings it on screen with the keys in its list. When
 * Gmail shows a view of its own at that moment (Sent, a search, its
 * settings), Gmail is sent to its inbox first: our list stands in the
 * inbox's place and nowhere else.
 */
import type { Core } from '../core/core';
import { inboxEntry, type BundleInfo } from '../core/panel';
import { INBOX, NO_LABEL, type Op, type ViewKey } from '../core/types';
import type { Places, Stage as Mode } from '../engine/column';
import { Header } from '../widgets/header';
import { Panel } from '../widgets/panel';
import { Spinner } from '../widgets/spinner';
import type { MorePlace } from './more';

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
}

/** The whole inbox, which has no entry in the panel. */
const wholeInbox = (core: Core): BundleInfo => inboxEntry(core.rows(INBOX).map((id) => core.facts(id)!));

/**
 * The bundle on screen as the header says it. One the panel does not list
 * is still named: the whole inbox by its own name, and a label's bundle (it
 * was shown with nothing in it, and is no bundle any more) by its label's
 * last part.
 */
export function shownBundle(core: Core): BundleInfo {
  const key = core.view.key;
  const listed = core.bundles().find((b) => b.key === key);
  if (listed) return listed;
  if (key === INBOX) return wholeInbox(core);
  const rows = core.rows();
  const unread = rows.filter((id) => core.facts(id)?.unread).length;
  const base = { key, total: rows.length, unread, color: '', pinned: false, done: !rows.length };
  if (key === NO_LABEL) return { ...base, kind: 'nolabel', name: 'No label' };
  const label = key.slice(key.indexOf(':') + 1);
  const cut = label.lastIndexOf('/');
  return { ...base, kind: 'label', label, name: label.slice(cut + 1), ...(cut < 0 ? {} : { parent: label.slice(0, cut) }) };
}

export class Around {
  private panel: Panel | null = null;
  private header: Header | null = null;
  private spinner: Spinner | null = null;
  private places: Places | null = null;
  /** The inbox was read once. */
  private read = false;

  constructor(
    private core: Core,
    private does: PanelSource,
    private more: MorePlace,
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
    });
    this.header = new Header(places.head, { clear: (how) => this.does.clear({ type: how }) });
    this.spinner = new Spinner(places.band);
    return true;
  }

  private pick(key: ViewKey): void {
    this.does.goHome();
    this.core.show(key, 'list');
  }

  /** The bundle `key` is pinned, or unpinned when it is. (Only a label's bundle can be: not Home, nor "No label".) */
  pin(key: ViewKey): void {
    const b = this.core.bundles().find((x) => x.key === key);
    if (b?.label !== undefined) this.does.pin(b.label, !b.pinned);
  }

  /**
   * `mode`: what is on show. While it is a view of Gmail's own, or nothing
   * of ours yet, no bundle is marked as the one on screen. `rail`: the
   * panel stands folded. `dark`: Gmail is in a dark theme. `reading`: where
   * the sign stands that the inbox is read because the user asked for it.
   * Null: it is not. `empty`: Gmail's own empty list stands where ours has
   * nothing to show, and the bundle on screen is marked all the same.
   */
  render(mode: Mode, rail: boolean, dark: boolean, reading: { x: number; y: number } | null = null, empty = false): void {
    if (!this.panel || !this.header) return;
    const ours = mode !== 'native' && mode !== 'boot';
    const here = ours || empty;
    // (A refresh the user asked for makes the order due again, not the reading.)
    this.read ||= !this.core.resorting || this.core.rows(INBOX).length > 0;
    const v = this.core.view;
    this.panel.render({ bundles: this.core.bundles(), inbox: wholeInbox(this.core), on: here ? v.key : null, focused: here && v.zone === 'panel', rail, dark, more: this.more.state(rail), known: this.does.known(), read: this.read });
    this.header.render({ bundle: ours ? shownBundle(this.core) : null, dark });
    this.spinner?.render({ at: reading, dark });
  }

  /** Nothing of ours stays in the places. */
  stop(): void {
    this.panel?.stop();
    this.header?.stop();
    this.spinner?.stop();
    this.panel = this.header = this.spinner = null;
    this.places = null;
  }
}
