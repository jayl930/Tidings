/**
 * Gmail's page, as much of it as the engine deals with, for tests: a
 * mailbox, and a page drawn from it the way Gmail draws its own. The
 * document it is drawn in, the tab it is in and the clock it goes by are
 * handed to it: in a unit test a document without a browser and time the
 * test moves (testPage.ts), so that a run repeats exactly from its seed;
 * in a browser test the tab's own (e2e/v2/gmail.ts).
 *
 * Every habit below was seen on real Gmail (2026-12-23, five rounds of
 * checks), with the times measured there:
 * - Views are siblings in one container; the one on show has role=main.
 *   The first page of the inbox is kept (hidden) while an email or another
 *   page is on show, and nothing in it changes meanwhile. Any other page is
 *   built anew each time (1-1.9s) and thrown away 0.5s after it was left.
 *   Gmail keeps the old view on screen until the new one is in.
 * - Gmail's address decides: 'inbox', 'inbox/p2', 'inbox/<id of an email>'.
 *   Sent to the short id a row carries, Gmail shows the email and then
 *   writes its own long id into the address, as a new step in the tab's
 *   history. An id it does not know changes nothing on the page.
 * - Refresh (mouse down and up on it; a click alone does nothing) brings
 *   the list up to date: Gmail's server answers after 0.4-0.7s, the rows
 *   change 0.1-0.23s later, and the "Loading…" notice, which may show
 *   before or after that, goes away 0.08-0.2s after the rows. A second
 *   press meanwhile is ignored.
 * - A change made elsewhere reaches the list on show by itself only now
 *   and then, seconds later: a row that left is taken out, the next one
 *   is added at the page's end, a new one is put in as a new row, one that
 *   only changed is changed in place. Gmail's count over the list moves a
 *   moment apart from the rows, and on a page just loaded it may still be
 *   the old one.
 * - An email that is opened becomes read by itself, at once or seconds
 *   later; its row in the kept list only shows that 0.3-0.5s after the
 *   list is back.
 * And, seen on 2026-12-24:
 * - The page is a row: Gmail's menu, two empty elements, the one column
 *   with everything else, the side panel.
 * - In the split layout a list and the pane beside it share the width by
 *   a ratio Gmail writes on each of them (where the user left the
 *   divider), and Gmail's script marks the list as a narrow one a moment
 *   after it drew it.
 * - The tab has no title until Gmail has something to show. The button
 *   that says whose mail it is comes with Gmail's top bar, no sooner.
 * - A tab opened with no address at all shows the inbox, and Gmail writes
 *   no address for it.
 */
import { inView, type Grouping } from '../core/bundles';
import { applyOp } from '../core/ops';
import type { PortEvent } from '../core/port';
import { BY_ID, INBOX, type Facts, type ListKey, type Op, type ThreadId } from '../core/types';
import type { Env } from '../engine/env';
import type { Truth } from '../sim/truth';
import type { Tab } from './tab';

/** The time Gmail's page goes by. */
export interface Clock {
  /** Milliseconds, from wherever the clock began. */
  readonly now: number;
  /** `fn` runs `ms` from now. */
  after(ms: number, fn: () => void): void;
}

/** How often (0 to 1) each of the page's habits shows. */
export interface Quirks {
  /** An email asked for by its id does not come up. */
  refused: number;
  /** An email that is opened stays unread. */
  staysUnread: number;
  /** A further page of the inbox shows, when it comes, the count Gmail had before. */
  oldCount: number;
  /** After Refresh, Gmail draws the cells of its rows once more, saying nothing new. */
  redraw: number;
  /** "Loading…" is still up for a moment after a page has come. */
  lingers: number;
  /** A further page of the inbox does not come. */
  stalls: number;
  /** A press of Refresh is not taken: nothing loads, and "Loading…" never shows. */
  deaf: number;
  /**
   * How readily a change made elsewhere reaches the list on show by itself:
   * 1 as on the real thing (now and then, seconds later), 0 never, so that
   * a test decides when (`catchUp`).
   */
  bySelf: number;
}

export const NO_QUIRKS: Quirks = { refused: 0, staysUnread: 0, oldCount: 0, redraw: 0, lingers: 0, stalls: 0, deaf: 0, bySelf: 1 };
export const ALL_QUIRKS: Quirks = { refused: 0.05, staysUnread: 0.1, oldCount: 0.4, redraw: 0.3, lingers: 0.3, stalls: 0.02, deaf: 0.02, bySelf: 1 };

/** A list as the page holds it: one page of the inbox. */
interface ListView {
  el: HTMLElement;
  page: number;
  /** The conversations of its rows, top to bottom, and each one's row. */
  order: ThreadId[];
  trs: Map<ThreadId, HTMLElement>;
  /** What each row says, as it was last drawn. */
  said: Map<ThreadId, string>;
  /** How many conversations had been put at the top of Gmail's order when the rows were last drawn. */
  at: number;
}

type Shown = 'home' | 'aside' | 'reader' | 'other' | null;

const CONSONANTS = 'BCDFGHJKLMNPQRSTVWXZbcdfghjklmnpqrstvwxz';
const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** The short id of a conversation: 16 hex digits, the number of a 'thread-f:<number>' id where the id is one. */
export function legacyOf(id: ThreadId): string {
  const n = /^thread-f:(\d+)$/.exec(id);
  if (n) return BigInt(n[1]!).toString(16).padStart(16, '0');
  return [...id].map((c) => c.charCodeAt(0).toString(16)).join('').padStart(16, '0').slice(-16);
}

/**
 * The long id Gmail writes into its address: for an id of Gmail's make
 * ('thread-f:<number>'), 'f:<number>' in base 64, read as one number and
 * written with 40 consonants for digits.
 */
export function gmailLongId(id: ThreadId): string {
  const m = /^thread-(.+)$/.exec(id);
  if (!m) return 'FMfcgz' + legacyOf(id).replace(/\d/g, (d) => CONSONANTS[Number(d)]!);
  const text = btoa(m[1]!).replace(/=+$/, '');
  let n = 0n;
  for (const ch of text) n = n * 64n + BigInt(BASE64.indexOf(ch));
  let out = '';
  for (; n > 0n; n /= 40n) out = CONSONANTS[Number(n % 40n)] + out;
  return out;
}

const sig = (f: Facts): string => JSON.stringify([f.unread, f.starred, f.star ?? null, f.important, f.attachment, f.labels, f.labelColors, f.senders, f.subject]);
const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
/** (Gmail shows its inbox for no address at all, and writes none.) */
const cleanHash = (hash: string): string => hash.replace(/\?.*$/, '') || 'inbox';

export class FakePage implements Truth {
  readonly box = new Map<ThreadId, Facts>();
  readonly order: ThreadId[] = [];
  readonly did: { cmd: number; op: Op; ids: ThreadId[] }[] = [];
  opened: ThreadId | null = null;
  emit: (ev: PortEvent) => void = () => {};
  self: (id: ThreadId, op: Op) => void = () => {};
  quiet: (id: ThreadId) => boolean = () => true;
  readonly behind = new Map<ThreadId, boolean>();

  /** What the engine runs in, where the page is not in a browser: there the engine has the browser itself. */
  readonly env: Env;
  /** How many times Refresh was pressed and taken. */
  presses = 0;
  /** Gmail is set to show its lists with the reading pane beside them. Set before the page starts. */
  split = false;
  /** How the split layout shares the width between the list and the pane: where the user left the divider. */
  share = { list: 39.4107, pane: 60.5893 };
  /** The address the page is signed in with, as its account button says once Gmail has drawn. Null: the page never says. */
  account: string | null = null;

  private views: HTMLElement;
  private notice: HTMLElement;
  private home: ListView | null = null;
  private aside: ListView | null = null;
  private reader: HTMLElement | null = null;
  /** Gmail's other views (Sent, a label, a search, the settings), by address: kept once drawn, as Gmail keeps its lists. */
  private others = new Map<string, HTMLElement>();
  private shown: Shown = null;
  /** Each navigation gets a number: one that was overtaken by the next does nothing more. */
  private nav = 0;
  /** A Refresh is on its way. */
  private refreshing = false;
  /** How many loads have "Loading…" up. */
  private loads = 0;
  /** The count last written over a list. */
  private lastTotal = 0;
  /** Conversations put at the top of Gmail's order (new mail, a new reply): the turn at which each was, last. */
  private topped = new Map<ThreadId, number>();
  private tops = 0;
  /** Emails Gmail has loaded once: they open faster the next time. */
  private loaded = new Set<ThreadId>();
  /** Conversations Gmail changed by itself whose row in the kept list does not show it yet. */
  private selfChanged = new Set<ThreadId>();
  /** When each conversation was last changed from outside. */
  private outsideAt = new Map<ThreadId, number>();

  private watchers = new Set<{ node: Node; fn: () => void; due: boolean }>();
  private attrs = new Set<{ node: Element; name: string; fn: (was: string | null) => void }>();
  private hashers = new Set<() => void>();

  /**
   * `pageSize`: how many rows of the inbox Gmail shows at a time (100 at
   * most on the real thing). 0: all of them, on one page.
   */
  constructor(
    private sched: Clock,
    private rand: () => number,
    /** Gmail's habits. A scene may give it others on the way. */
    public quirks: Quirks,
    private grouping: Grouping,
    private pageSize: number,
    /** The page itself: the document Gmail draws in. */
    readonly doc: Document,
    /** The tab the page is in: its address and its history. */
    readonly tab: Tab,
  ) {
    tab.onMove(() => this.moved());
    doc.body.innerHTML = `
      <div class="vY nq"><div class="vX UC" style="display: none;"><div class="J-J5-Ji"><div class="UD"></div><div class="vh"><div class="J-J5-Ji">Loading...</div></div></div></div></div>
      <div class="nH aqk aql bkL">
        <div class="aeN">${['inbox', 'starred', 'sent', 'drafts', 'spam', 'trash'].map((h) => `<a class="J-Ke n0" href="https://mail.google.com/mail/u/0/#${h}">${h[0]!.toUpperCase() + h.slice(1)}</a>`).join('')}</div>
        <div class="aqn aIH"></div><div class="aqn arL"></div>
        <div class="nH bkK"><div class="nH"><div class="nH ar4 z"><div><div class="AO"><div class="Tm"><div class="aeF"><div class="nH" id="views"></div></div></div></div></div></div></div></div>
        <div class="nH"></div>
      </div>`;
    this.views = doc.getElementById('views')!;
    this.views.removeAttribute('id');
    this.notice = doc.querySelector<HTMLElement>('body > div.vY')!;
    this.env = {
      doc,
      hash: () => this.address,
      go: (hash, push) => this.go(hash, !!push, true),
      mine: () => this.tab.mine(),
      after: (ms, fn) => {
        let on = true;
        this.sched.after(ms, () => on && fn());
        return () => {
          on = false;
        };
      },
      watch: (node, fn) => {
        const w = { node, fn, due: false };
        this.watchers.add(w);
        return () => this.watchers.delete(w);
      },
      attr: (node, name, fn) => {
        const a = { node, name, fn };
        this.attrs.add(a);
        return () => this.attrs.delete(a);
      },
      onHash: (fn) => {
        this.hashers.add(fn);
        return () => this.hashers.delete(fn);
      },
    };
  }

  /** What Gmail's column has on show: the first page of the inbox, a further one, an email, something else of Gmail's, or nothing yet. */
  get onShow(): 'home' | 'aside' | 'reader' | 'other' | null {
    return this.shown;
  }

  /** Gmail's address after the '#'. */
  get address(): string {
    return this.tab.address();
  }

  /**
   * While an email is on show at a step the engine wrote, the browser's
   * Back leads to the list: the step below is the inbox.
   */
  backLeadsToList(): boolean {
    if (this.shown !== 'reader' || !this.tab.mine()) return true;
    const below = this.tab.below();
    return below !== null && cleanHash(below) === 'inbox';
  }

  /** The tab is opened on its address: Gmail loads. */
  start(): void {
    this.route(true);
  }

  /** The browser lets go of the page. */
  dispose(): void {}

  // ---- the world outside (as the model of Gmail has it) ----

  near(ids: readonly ThreadId[]): boolean {
    if (this.opened !== null) return ids.every((id) => id === this.opened);
    const v = this.list();
    return !!v && ids.every((id) => v.trs.has(id));
  }

  /** The user leaves the reader with Gmail's own Back button, or the browser's where that leads to the list. */
  back(): void {
    if (this.shown !== 'reader') return;
    const below = this.tab.below();
    if (below !== null && cleanHash(below) === 'inbox' && this.rand() < 0.5) this.browserBack();
    else this.go('inbox', true, false);
  }

  arrive(f: Facts): void {
    this.box.set(f.id, f);
    this.order.unshift(f.id);
    this.topped.set(f.id, ++this.tops);
    this.later(0.7, f.id);
  }

  elsewhere(id: ThreadId, op: Op): void {
    const f = this.box.get(id);
    if (!f) return;
    this.box.set(id, applyOp(op, f));
    this.later(0.5, id);
  }

  bump(id: ThreadId): void {
    const f = this.box.get(id);
    if (!f) return;
    this.box.set(id, { ...f, unread: true, inbox: true, trash: false });
    this.order.splice(this.order.indexOf(id), 1);
    this.order.unshift(id);
    this.topped.set(id, ++this.tops);
    this.later(0.7, id);
  }

  vanish(id: ThreadId): void {
    if (!this.box.delete(id)) return;
    this.order.splice(this.order.indexOf(id), 1);
    // The email on show is no more: Gmail goes back to its list, sooner or later, or stays on what it has.
    if (this.opened === id && this.rand() < 0.5) {
      this.sched.after(this.between(100, 1000), () => {
        if (this.opened === id && this.shown === 'reader') this.go('inbox', true, false);
      });
    }
    this.later(0.5, id);
  }

  query(list: ListKey): Facts[] {
    if (list.startsWith(BY_ID)) {
      const ids = list.slice(BY_ID.length).split(',');
      return this.order.filter((id) => ids.includes(id)).map((id) => ({ ...this.box.get(id)!, trash: !!this.box.get(id)!.trash }));
    }
    return this.order.map((id) => this.box.get(id)!).filter((f) => inView(list, f, this.grouping));
  }

  /**
   * The whole inbox was read, by a read that was asked for at `since`:
   * that says where every conversation is that had not changed after that
   * moment, also one whose row was never drawn. Of mail that no longer
   * exists there is nothing more to say.
   */
  wholeRead(since: number): void {
    for (const id of [...this.behind.keys()]) {
      if ((this.outsideAt.get(id) ?? 0) >= since) continue;
      if (this.box.has(id)) this.behind.set(id, true);
      else this.behind.delete(id);
    }
  }

  // ---- the user's hands on Gmail and on the browser, for tests ----

  /** Gmail is sent somewhere by its own controls (a link in its sidebar, its Back button): a new step in the history. */
  visit(hash: string): void {
    this.go(hash, true, false);
  }

  /** The browser's Back. */
  browserBack(): void {
    this.tab.back();
  }

  /** The browser's Forward. */
  browserForward(): void {
    this.tab.forward();
  }

  /** Gmail loads something of its own for `ms`: its "Loading…" is up meanwhile. */
  busy(ms: number): void {
    this.sched.after(ms, this.loading(0));
  }

  /** Gmail's top bar says whose mail this is: its account button is there (from now on). */
  signIn(address: string): void {
    this.account = address;
    let bar = this.doc.querySelector('header');
    if (!bar) {
      bar = this.doc.createElement('header');
      this.doc.body.prepend(bar);
    }
    bar.innerHTML = `<a class="gb_C" aria-label="Google Account: Some One  \n(${esc(address)})" href="https://accounts.google.com/SignOutOptions"></a>`;
    this.touch(bar);
  }

  /** Gmail writes something else into the tab's title (how much unread mail there is). */
  retitle(text: string): void {
    this.doc.title = text;
    const el = this.doc.querySelector('title');
    if (el) this.touch(el);
  }

  /**
   * Gmail writes another preview into a row of the list on show: the same
   * conversation, with nothing changed that anyone goes by.
   */
  reword(id: ThreadId, text: string): void {
    const v = this.list();
    const preview = v?.trs.get(id)?.querySelector('.y2');
    if (!v || !preview) return;
    preview.textContent = ' - ' + text;
    this.touch(v.el);
  }

  /** Gmail brings the list it has on show up to date by itself, now. */
  catchUp(): void {
    const v = this.list();
    if (v && !this.refreshing) this.sync(v);
  }

  /** Gmail's own row of a conversation in the list on show. */
  rowEl(id: ThreadId): HTMLElement | undefined {
    return this.list()?.trs.get(id);
  }

  // ---- the address ----

  private go(hash: string, push: boolean, ours: boolean): void {
    if (hash === this.address) return;
    this.tab.go(hash, push, ours);
  }

  /** The tab is at another address or another step: whoever follows the address hears of it, and Gmail goes there. */
  private moved(): void {
    for (const fn of this.hashers) this.sched.after(0, () => this.hashers.has(fn) && fn());
    this.route(false);
  }

  /** Gmail goes where its address says. */
  private route(first: boolean): void {
    const me = ++this.nav;
    const when = (ms: number, fn: () => void) => this.sched.after(ms, () => me === this.nav && fn());
    const h = cleanHash(this.address);
    if (h === 'inbox') {
      if (this.shown === 'home') return;
      const from = this.shown;
      if (!this.home) {
        // Nothing of the inbox is in the page yet: at the very start, or when the tab was opened on an email.
        return when(first ? this.between(300, 1500) : this.between(200, 400), () => {
          this.home = this.build(1);
          this.show('home');
        });
      }
      return when(from === 'reader' ? this.between(110, 390) : this.between(30, 200), () => {
        this.show('home');
        if (from === 'reader') this.sched.after(this.between(300, 500), () => this.local());
      });
    }
    const page = /^inbox\/p(\d+)$/.exec(h);
    if (page) {
      // Now and then the page does not come: Gmail stays as it is.
      if (this.chance(this.quirks.stalls)) return;
      const up = this.loading(this.between(100, 400));
      return this.sched.after(this.between(1000, 1900), () => {
        if (this.chance(this.quirks.lingers)) this.sched.after(this.between(10, 150), up);
        else up();
        if (me !== this.nav) return;
        this.aside = this.build(Number(page[1]));
        this.show('aside');
      });
    }
    const mail = /^inbox\/(.+)$/.exec(h);
    if (mail) {
      const id = [...this.box.keys()].find((t) => legacyOf(t) === mail[1] || gmailLongId(t) === mail[1]);
      // The email on show already (Gmail wrote its own id over the short one).
      if (id !== undefined && this.shown === 'reader' && this.opened === id) return;
      // An id Gmail does not know, or an email it does not get: nothing on the page changes.
      if (id === undefined || this.chance(this.quirks.refused)) return;
      const short = mail[1] === legacyOf(id) && mail[1] !== gmailLongId(id);
      return when(this.loaded.has(id) ? this.between(130, 200) : this.between(300, 1600), () => this.read(id, short));
    }
    // Something else of Gmail's: another list, the settings.
    when(this.between(100, 400), () => this.show('other'));
  }

  // ---- views ----

  /** The list on show, if a list is. */
  private list(): ListView | null {
    return this.shown === 'home' ? this.home : this.shown === 'aside' ? this.aside : null;
  }

  private show(what: Exclude<Shown, null>): void {
    // The tab has no title while Gmail loads: Gmail writes it once it has something to show (seen live, 2026-12-24).
    if (!this.doc.querySelector('title')) this.retitle('Inbox - Gmail');
    if (this.account !== null && !this.doc.querySelector('header')) this.signIn(this.account);
    // What was on show goes: the first page is kept, hidden; the rest is thrown away.
    for (const old of [...this.views.children] as HTMLElement[]) {
      if (old.getAttribute('role') !== 'main') continue;
      old.removeAttribute('role');
      old.style.display = 'none';
      if (old === this.home?.el || [...this.others.values()].includes(old)) continue;
      if (old.classList.contains('bGI')) this.sched.after(500, () => old.remove());
      else old.remove();
    }
    if (this.shown === 'reader') this.opened = null;
    let el: HTMLElement;
    if (what === 'home') el = this.home!.el;
    else if (what === 'aside') el = this.aside!.el;
    else if (what === 'reader') el = this.reader!;
    else el = this.otherView(cleanHash(this.address));
    el.style.display = '';
    el.setAttribute('role', 'main');
    if (el.parentNode !== this.views) this.views.append(el);
    this.shown = what;
    this.touch(this.views);
  }

  /**
   * Another view of Gmail's. The settings are no list. Sent, a label and a
   * search are lists that look just like the inbox's: the same markup, a
   * count from 1, rows of conversations, some of them the inbox's own.
   * Nothing in such a list says which list it is.
   */
  private otherView(hash: string): HTMLElement {
    const kept = this.others.get(hash);
    if (kept) return kept;
    let el: HTMLElement;
    if (hash.startsWith('settings')) {
      el = this.doc.createElement('div');
      el.className = 'nH';
      el.innerHTML = '<div class="other">Settings</div>';
    } else {
      el = this.listEl();
      const label = /^label\/(.+)$/.exec(hash)?.[1];
      const all = this.order.map((id) => this.box.get(id)!);
      const some = label ? all.filter((f) => f.labels.includes(decodeURIComponent(label))) : all.filter((f, i) => !f.inbox || i % 3 === 0);
      const rows = some.slice(0, 5);
      if (rows.length) {
        el.querySelector('.rows')!.innerHTML = '<table class="F cf zt" role="grid"><tbody></tbody></table>';
        const body = el.querySelector('tbody')!;
        for (const f of rows) {
          const tr = this.doc.createElement('tr');
          this.paint(tr, f);
          body.append(tr);
        }
        el.querySelector('span.Dj')!.innerHTML = `<span><span class="ts">1</span>–<span class="ts">${rows.length}</span></span> of <span class="ts">${rows.length}</span>`;
      } else el.querySelector('.rows')!.innerHTML = '<table class="cf TB"><tbody><tr class="TD"><td class="TC">No conversations</td></tr></tbody></table>';
    }
    this.others.set(hash, el);
    return el;
  }

  /** Gmail shows an email, in full view. */
  private read(id: ThreadId, short: boolean): void {
    const f = this.box.get(id);
    if (!f) return;
    const el = (this.reader = this.doc.createElement('div'));
    el.className = 'nH';
    el.innerHTML = `<div class="nH g id"><div class="nH a98 iY"><div class="nH"><div class="V8djrc byY"><div><div class="ha"><h2 class="hP" data-thread-perm-id="${esc(id)}" data-legacy-thread-id="${legacyOf(id)}">${esc(f.subject)}</h2></div></div></div><div class="bh" role="list"><div class="h7"><div class="adn" data-message-id="m"><div class="a3s">Text</div></div></div></div></div></div></div>`;
    this.show('reader');
    this.opened = id;
    this.loaded.add(id);
    // Gmail writes its own id over the short one, as a new step in the tab's history.
    if (short) {
      this.sched.after(this.between(40, 80), () => {
        if (this.opened === id && cleanHash(this.address) === 'inbox/' + legacyOf(id)) this.go('inbox/' + gmailLongId(id), true, false);
      });
    }
    // Gmail marks an email read by itself: at once, after a few seconds, or never.
    if (!this.chance(this.quirks.staysUnread)) this.sched.after(this.between(0, 3200), () => this.markRead(id));
    else if (f.unread) this.unshown(id);
  }

  private markRead(id: ThreadId): void {
    const f = this.box.get(id);
    if (!f?.unread) return;
    // The reader was left before Gmail got to it: the email stays unread.
    if (this.opened !== id || !this.quiet(id)) return this.unshown(id);
    this.box.set(id, { ...f, unread: false });
    this.self(id, { type: 'read', on: true });
    this.selfChanged.add(id);
  }

  /** Back on the list after an email: the rows of what Gmail itself changed meanwhile are drawn as they are now. */
  private local(): void {
    const v = this.home;
    if (!v || this.shown !== 'home') return;
    let drew = false;
    for (const id of this.selfChanged) {
      const f = this.box.get(id);
      const tr = v.trs.get(id);
      if (!f || !tr || v.said.get(id) === sig(f)) continue;
      this.paint(tr, f);
      v.said.set(id, sig(f));
      this.behind.delete(id);
      drew = true;
    }
    this.selfChanged.clear();
    if (drew) this.touch(v.el);
  }

  // ---- lists ----

  private paged(): boolean {
    return this.pageSize > 0;
  }

  /** The conversations on one page (from 1) of the inbox, as the mailbox is now. */
  private pageOf(page: number): Facts[] {
    const all = this.query(INBOX);
    return this.paged() ? all.slice((page - 1) * this.pageSize, page * this.pageSize) : page === 1 ? all : [];
  }

  /**
   * A list's view as Gmail makes it, without rows yet: its toolbar with Refresh, its count, the place of its table.
   *
   * It carries a class (T1fcme) under which Gmail's style sheet leaves rows that are out of sight undrawn, counted
   * by a guess of their height. A copy of the frame of Gmail's list was seen with it, and Gmail's own list on show
   * without it (live, 2026-12-24); when Gmail's script puts it on and takes it off is not known. Here it stays on:
   * the case in which a copy has to see to its rows itself.
   */
  private listEl(): HTMLElement {
    const el = this.doc.createElement('div');
    el.className = 'bGI nH oy8Mbf S4 T1fcme';
    el.innerHTML = `
      <div class="D E G-atb" gh="tm"><div class="nH aqK">
        <div class="Cq aqL" gh="mtb"><div class="bzn"><div class="G-tF"><div class="G-Ni J-J5-Ji"><div class="T-I J-J5-Ji nu T-I-ax7 L3" role="button" act="20"><div class="asa"><div class="asf T-I-J3 J-J5-Ji"></div></div></div></div></div></div></div>
        <div class="Cr aqJ"><div class="ar5 J-J5-Ji"><span class="Di"><div class="amH J-J5-Ji"><span class="Dj"></span></div><div class="T-I J-J5-Ji amD T-I-awG T-I-ax7 T-I-Js-IF L3"></div><div class="T-I J-J5-Ji amD T-I-awG T-I-ax7 T-I-Js-Gs L3"></div></span></div></div>
      </div></div>
      ${
        this.split
          ? `<div class="Nr UI Nm vy"><div class="Nu tf aZ6" style="flex-grow: ${this.share.list}; height: 799px;"><div class="ae4"><div class="Cp"><div class="rows"></div></div></div></div><div class="Nt"></div><div class="Nu S3 aZ6" style="flex-grow: ${this.share.pane}; height: 799px;"><div class="aia"><div><div class="nH ao8">No conversations selected</div></div></div></div></div>`
          : '<div class="Nr UI vy S2"><div class="Nu tf aZ6"><div class="ae4"><div class="Cp"><div class="rows"></div></div></div></div></div>'
      }`;
    // Gmail's script marks a split list narrow a moment after it drew it (seen live, 2026-12-24).
    if (this.split) {
      this.sched.after(this.between(50, 400), () => {
        el.querySelector('.ae4')?.classList.add('Zs');
        this.touch(el);
      });
    }
    return el;
  }

  /** The user moves the divider of the split layout (in this tab's Gmail, or in another tab): the lists on the page get the new shares. */
  moveDivider(list: number, pane: number): void {
    this.share = { list, pane };
    for (const tf of this.doc.querySelectorAll<HTMLElement>('.Nr.Nm > .Nu.tf')) {
      tf.style.flexGrow = String(list);
      const s3 = tf.parentElement!.querySelector<HTMLElement>('.Nu.S3');
      if (s3) s3.style.flexGrow = String(pane);
      this.touch(tf);
    }
  }

  /** A page of the inbox, built anew: its rows are as the mailbox is now. */
  private build(page: number): ListView {
    const el = this.listEl();
    const v: ListView = { el, page, order: [], trs: new Map(), said: new Map(), at: this.tops };
    // Gmail's buttons take the mouse going down and up on them; a click alone does nothing.
    const button = el.querySelector('[act="20"]')!;
    let down = false;
    button.addEventListener('mousedown', () => (down = true));
    button.addEventListener('mouseup', () => {
      if (down) this.pressed(v);
      down = false;
    });
    this.draw(v);
    this.fresh(v);
    // A further page may come with the count Gmail had before: it is put right a little later, or not while it is on show.
    const stale = page > 1 && this.chance(this.quirks.oldCount);
    this.count(v, stale ? this.lastTotal : undefined);
    if (stale) this.sched.after(this.between(500, 1500), () => v.el.isConnected && this.count(v));
    return v;
  }

  /**
   * The rows of a list brought up to date with the mailbox, the way Gmail
   * does it: a row whose conversation left is taken out, one that is new on
   * the page or was put at its top comes as a new row, one that only
   * changed is changed in place. Each row drawn here says how its
   * conversation is right now. A row that stays as it was says so only
   * once the whole list is known to be fresh (`fresh`).
   */
  private draw(v: ListView): void {
    const want = this.pageOf(v.page);
    const here = new Set(want.map((f) => f.id));
    const moved = (id: ThreadId) => (this.topped.get(id) ?? 0) > v.at;
    const was = v.order;
    // A row taken off the page left the inbox, unless mail that came in above pushed it over the page's end: it was
    // not pushed when a row below it is still in its place, and with the whole inbox on the page none was.
    // That holds for the first page only: a row leaves a further page upwards too, when mail above it goes.
    const whole = want.length === this.query(INBOX).length;
    const last = was.reduce((at, id, i) => (here.has(id) && !moved(id) ? i : at), -1);
    if (v.page === 1) for (const [i, id] of was.entries()) if (!here.has(id) && (whole || i < last) && this.behind.has(id)) this.behind.set(id, true);

    for (const id of was) {
      if (here.has(id) && !moved(id)) continue;
      v.trs.get(id)!.remove();
      v.trs.delete(id);
      v.said.delete(id);
    }
    let body = v.el.querySelector('table.F tbody');
    if (want.length && !body) {
      v.el.querySelector('.rows')!.innerHTML = '<table class="F cf zt" role="grid"><tbody></tbody></table>';
      body = v.el.querySelector('table.F tbody');
    } else if (!want.length) {
      // Gmail says so when a list is empty.
      v.el.querySelector('.rows')!.innerHTML = '<table class="cf TB"><tbody><tr class="TD"><td class="TC">No new mail!</td></tr></tbody></table>';
      body = null;
    }
    let before: Element | null = body?.firstElementChild ?? null;
    for (const f of want) {
      let tr = v.trs.get(f.id);
      if (!tr) {
        tr = this.doc.createElement('tr');
        this.paint(tr, f);
        v.trs.set(f.id, tr);
        body!.insertBefore(tr, before);
        this.behind.delete(f.id);
      } else {
        if (v.said.get(f.id) !== sig(f)) {
          this.paint(tr, f);
          this.behind.delete(f.id);
        }
        before = tr.nextElementSibling;
      }
      v.said.set(f.id, sig(f));
    }
    v.order = want.map((f) => f.id);
    v.at = this.tops;
    this.touch(v.el);
  }

  /** The list is known to be as the mailbox is (it was just loaded, or Refresh has come back): every row that says what is true says so as of now. */
  private fresh(v: ListView): void {
    for (const id of v.order) {
      const f = this.box.get(id);
      if (f && v.said.get(id) === sig(f)) this.behind.delete(id);
    }
  }

  /**
   * One row, as Gmail writes it. A conversation with an attachment has it
   * listed as a chip under the subject (.brd), which makes its row twice as
   * high as the others where the rows are on one line (seen live,
   * 2026-12-24).
   */
  private paint(tr: HTMLElement, f: Facts): void {
    tr.className = `zA ${f.unread ? 'zE' : 'yO'}`;
    tr.setAttribute('role', 'row');
    const star = f.starred
      ? f.star
        ? `<span class="T-KT xg" aria-label='Starred with "${esc(f.star)}"' role="button"></span>`
        : '<span class="T-KT T-KT-Jp" aria-label="Starred" role="button"></span>'
      : '<span class="aXw T-KT" aria-label="Not starred" role="button"></span>';
    const chips = f.labels
      .map((l) => {
        const c = f.labelColors[l] ?? '#ddd';
        return `<div class="ar as"><div class="at" title="${esc(l)}" style="background-color: ${c}; border-color: ${c}"><div class="au" style="border-color:${c}"><div class="av" style="color: #666">${esc(l.split('/').pop()!)}</div></div></div></div>`;
      })
      .join('');
    const senders = f.senders.map((s) => `<span class="${f.unread ? 'zF' : 'yP'}" email="${esc(s.toLowerCase().replace(/\s+/g, '.'))}@example.com" name="${esc(s)}">${esc(s)}</span>`).join(', ');
    tr.innerHTML = `
      <td class="PF xY"></td>
      <td class="oZ-x3 xY"><div class="oZ-jc T-Jo J-J5-Ji" role="checkbox" aria-checked="false"></div></td>
      <td class="apU xY">${star}</td>
      <td class="WA xY"><div class="pG" aria-label="${f.important ? 'Important' : 'Not important'}"></div></td>
      <td class="yX xY"><div class="yW"><span class="bA4">${senders}</span></div></td>
      <td class="a4W xY"><div class="xS"><div class="xT">${chips ? `<div class="yi">${chips}</div>` : ''}<div class="y6"><span class="bog"><span data-thread-id="#${esc(f.id)}" data-legacy-thread-id="${legacyOf(f.id)}"${f.unread ? ' class="bqe"' : ''}>${esc(f.subject)}</span></span></div><span class="y2"> - Text</span></div></div>${f.attachment ? '<div class="brd"><div class="brc" role="link" title="file.pdf"><span class="brg">file.pdf</span></div></div>' : ''}</td>
      <td class="yf xY">${f.attachment ? '<img class="yE" alt="Attachment">' : ''}</td>
      <td class="xW xY"><span title="Wed, Dec 23"><span${f.unread ? ' class="bq3"' : ''}>Dec 23</span></span></td>
      <td class="bq4 xY"><ul class="bqY" role="toolbar"><li class="bqX brq" data-tooltip="Archive"></li><li class="bqX bru" data-tooltip="Delete"></li><li class="bqX ${f.unread ? 'brr' : 'SHFPQe'}" data-tooltip="${f.unread ? 'Mark as read' : 'Mark as unread'}"></li><li class="bqX brv" data-tooltip="Snooze"></li></ul></td>`;
  }

  /** Gmail's count over a list. `total`: the number to write when it is not the true one. */
  private count(v: ListView, total = this.query(INBOX).length): void {
    const from = this.paged() ? (v.page - 1) * this.pageSize + 1 : 1;
    const to = from + this.pageOf(v.page).length - 1;
    const dj = v.el.querySelector('span.Dj')!;
    dj.innerHTML = to < from ? '' : `<span><span class="ts">${from}</span>–<span class="ts">${to}</span></span> of <span class="ts">${total.toLocaleString('en-US')}</span>`;
    this.lastTotal = total;
    this.touch(v.el);
  }

  /** The rows and the count of a list brought up to date, a moment apart from each other. */
  private sync(v: ListView): void {
    const lag = this.chance(0.5) ? this.between(1, 60) : 0;
    const rows = () => this.draw(v);
    const count = () => this.count(v);
    const [first, second] = this.chance(0.5) ? [rows, count] : [count, rows];
    first();
    // Nothing in a list changes while it is not on show.
    if (lag) this.sched.after(lag, () => this.list() === v && second());
    else second();
  }

  // ---- Refresh, and what comes by itself ----

  /** "Loading…" goes up after `ms`; the call it returns takes it down again. */
  private loading(ms: number): () => void {
    let up = false;
    let over = false;
    this.sched.after(ms, () => {
      if (over) return;
      up = true;
      if (++this.loads === 1) this.sign(true);
    });
    return () => {
      over = true;
      if (up && --this.loads === 0) this.sign(false);
    };
  }

  private sign(on: boolean): void {
    this.set(this.notice, 'class', on ? 'vY' : 'vY nq');
    this.set(this.notice.firstElementChild!, 'style', on ? '' : 'display: none;');
  }

  /** Refresh was pressed over a list. */
  private pressed(v: ListView): void {
    // Not while the list is not on show, and not while a Refresh is on its way: Gmail ignores that press.
    if (this.list() !== v || this.refreshing || this.chance(this.quirks.deaf)) return;
    this.refreshing = true;
    this.presses++;
    const answer = this.between(400, 710);
    const rows = answer + this.between(100, 230);
    const hide = rows + this.between(75, 210);
    // The notice may come before the rows, after them, or only for an instant.
    const show = this.chance(0.3) ? this.between(answer - 100, rows) : this.chance(0.5) ? this.between(rows, hide) : hide;
    const down = this.loading(show);
    this.sched.after(rows, () => {
      if (this.list() === v) this.sync(v);
    });
    this.sched.after(hide, () => {
      down();
      this.refreshing = false;
      // The notice goes with the list still on show: whoever pressed knows the list is fresh.
      if (this.list() === v) this.fresh(v);
      if (this.chance(this.quirks.redraw)) this.sched.after(this.between(20, 200), () => this.list() === v && this.redraw(v));
    });
  }

  /** Gmail draws the cells of every row once more: the same rows, saying the same. */
  private redraw(v: ListView): void {
    for (const id of v.order) {
      const f = this.box.get(id);
      // Only what the row said already: this is no news.
      if (f && v.said.get(id) === sig(f)) this.paint(v.trs.get(id)!, f);
    }
    this.touch(v.el);
  }

  /**
   * A change from outside. Until a row of the conversation shows it,
   * nobody knows of it. Now and then Gmail brings it into the list on show
   * by itself, seconds later.
   */
  private later(p: number, id: ThreadId): void {
    this.behind.set(id, false);
    this.outsideAt.set(id, this.sched.now);
    if (!this.chance(p * this.quirks.bySelf)) return;
    this.sched.after(this.between(100, 9000), () => this.catchUp());
  }

  /** Gmail did not do what it lets everyone expect of it: how the conversation is, apart from where, is not as anyone knows. */
  private unshown(id: ThreadId): void {
    if (!this.behind.has(id)) this.behind.set(id, true);
  }

  // ---- telling the engine ----

  /** Something in or under `el` changed. */
  private touch(el: Node): void {
    for (const w of this.watchers) {
      if (w.due || !(w.node === el || w.node.contains(el))) continue;
      w.due = true;
      this.sched.after(0, () => {
        w.due = false;
        if (this.watchers.has(w)) w.fn();
      });
    }
  }

  /** An attribute is set, and whoever follows it hears what it was. */
  private set(el: Element, name: string, value: string): void {
    const was = el.getAttribute(name);
    if (was === value) return;
    el.setAttribute(name, value);
    for (const a of this.attrs) if (a.node === el && a.name === name) this.sched.after(0, () => this.attrs.has(a) && a.fn(was));
  }

  private chance(p: number): boolean {
    return p > 0 && this.rand() < p;
  }

  private between(lo: number, hi: number): number {
    return hi <= lo ? lo : lo + Math.floor(this.rand() * (hi - lo));
  }
}
