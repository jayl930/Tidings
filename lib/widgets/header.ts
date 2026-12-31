/**
 * The header above our list: which bundle is on screen (its colour as a
 * dot, or the house for Home and for the whole inbox, and its name) and
 * how much of it is new. The name starts on the column of the rows' stars. At
 * its right end are the buttons for the whole bundle (headerActs.ts), while it
 * is a label's and something is left in it. A pinned one has Inbox, Sent and
 * All after its name (headerTabs.ts). While one of the last two is on show the
 * header does not say how much is new, and the buttons that clear the bundle
 * are not there: what is on screen is not what they would clear.
 *
 * The middle of its line is 30px down, as is that of the buttons over an email
 * beside it (engine/reader.ts) and of the panel's head: they are one row.
 */
import type { BundleInfo } from '../core/panel';
import type { Part } from '../core/types';
import { el, HOUSE, icon, rootOf, setTheme } from './el';
import { ACTS_CSS, headerActs, type HeaderAsks } from './headerActs';
import { headerTabs, TABS_CSS, type TabsState } from './headerTabs';
import { TOKENS } from './tokens';

export interface HeaderState {
  /** The bundle on screen. Null: nothing is said. */
  bundle: BundleInfo | null;
  /** Gmail is in a dark theme. */
  dark: boolean;
  /** What is on screen of the mail with the bundle's label. Left out: what is in the inbox. */
  part?: Part;
  /** The bundle can show the other parts, and the keys that do it. Null: it cannot. */
  parts?: TabsState['keys'] | null;
}

/** The line itself and the name on it. */
export const HEAD_CSS = `.bh {
  display: flex; align-items: center; gap: 10px;
  min-height: 60px; padding: 16px 20px 16px 24px;
  font: 14px/1.35 var(--font); color: var(--ink);
  -webkit-font-smoothing: antialiased;
}
h1 {
  margin: 0; font: 600 20px/1.2 var(--font); letter-spacing: -0.01em; min-width: 0;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}`;

const CSS = `${TOKENS}
${HEAD_CSS}
.bh-dot { width: 10px; height: 10px; margin: 0 5px; border-radius: 50%; flex: none; background: var(--sw, var(--ink-3)); }
/* The house is off-centre in its 17px box (2.7px in, 11.7px wide): these margins centre it in 20px. */
.bh-home { color: var(--ink-2); flex: none; margin: 0 1.5px; }
.bh-dot + h1, .bh-home + h1 { margin-left: 1px; }
.bh-new { font-size: 13px; color: var(--ink-3); flex: none; padding-top: 3px; }
.bh-fill { flex: 1; }
${ACTS_CSS}${TABS_CSS}`;

/** What is on screen, in words, where there is nothing to choose: the bundle's pin was taken off meanwhile. */
const PARTS = { sent: 'Sent mail', all: 'All mail' } as const;

/** What the header says of how much is new: nothing when nothing is. */
export const freshOf = (b: BundleInfo): string => (b.done ? 'All clear' : b.unread ? `${b.unread} new` : '');

const says = ({ bundle: b, part, parts }: HeaderState): string => (b ? JSON.stringify([b.kind, b.name, b.parent ?? '', b.color, freshOf(b), b.done, part, parts]) : '');

/** The buttons that clear the whole bundle are there: "No label" has none (its keys do it). */
const clearable = (b: BundleInfo): boolean => b.kind === 'label' && !b.done;

export class Header {
  private root: ShadowRoot;
  private said: string | null = null;
  private acts: ReturnType<typeof headerActs>;
  private tabs: ReturnType<typeof headerTabs>;
  /** The last bundle's dot, that of the first script too (early.ts). The colour of a bundle is not known before one of its rows was read: the dot keeps the one it has. */
  private had: { of: string | null; color: string };

  /** `host`: the element the header is drawn in. */
  constructor(
    private host: HTMLElement,
    asks: HeaderAsks,
  ) {
    const was = host.shadowRoot;
    this.had = { of: was?.querySelector('h1')?.textContent ?? null, color: was?.querySelector<HTMLElement>('.bh-dot')?.style.getPropertyValue('--sw') ?? '' };
    this.root = rootOf(host, CSS);
    this.acts = headerActs(host.ownerDocument, asks);
    this.tabs = headerTabs(host.ownerDocument, (part) => asks.view(part));
  }

  render(s: HeaderState): void {
    setTheme(this.host, s.dark);
    const say = says(s);
    if (say === this.said) return;
    this.said = say;
    const doc = this.host.ownerDocument;
    const b = s.bundle;
    const old = this.root.querySelector('section');
    if (!b) return void old?.remove();
    const kids: (Node | string)[] = [];
    if (b.kind === 'home' || b.kind === 'inbox') kids.push(icon(doc, 'bh-home', '0 0 16 16', 17, HOUSE));
    else {
      const dot = el(doc, 'span', 'bh-dot');
      dot.setAttribute('aria-hidden', 'true');
      const color = b.color || (this.had.of === b.name ? this.had.color : '');
      this.had = { of: b.name, color };
      if (color) dot.style.setProperty('--sw', color);
      kids.push(dot);
    }
    const name = el(doc, 'h1', '', b.name);
    name.title = b.parent ? `${b.parent}/${b.name}` : b.name;
    kids.push(name);
    const part = s.part ?? 'inbox';
    const fresh = part === 'inbox' ? freshOf(b) : s.parts ? '' : PARTS[part];
    if (fresh) kids.push(el(doc, 'span', 'bh-new', fresh));
    kids.push(el(doc, 'span', 'bh-fill'));
    const section = old ?? el(doc, 'section', 'bh');
    section.setAttribute('aria-label', `Bundle ${b.name}`);
    // (The buttons are never taken off and put back: headerActs.ts.)
    const { box } = this.acts;
    const some = clearable(b) && part === 'inbox';
    const tabs = this.tabs.box;
    if (s.parts) this.tabs.show({ on: part, keys: s.parts });
    for (const kid of [...section.childNodes]) if ((kid !== box || !some) && (kid !== tabs || !s.parts)) kid.remove();
    if (s.parts && tabs.parentNode !== section) section.prepend(tabs);
    if (s.parts) tabs.before(...kids.splice(0, kids.indexOf(name) + 1)), tabs.after(...kids);
    else section.prepend(...kids);
    if (some && box.parentNode !== section) section.append(box);
    if (!old) this.root.append(section);
  }

  /** Nothing of the header stays in its element. */
  stop(): void {
    this.said = null;
    this.root.replaceChildren();
  }
}
