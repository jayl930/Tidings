/**
 * Gmail's page in a real tab, for the browser tests of Tidings:
 * the same stand-in the unit tests run against (lib/fakepage/page.ts),
 * drawn in the browser's own document, with the browser's own address,
 * history and timers. e2e/lib/v2.mjs bundles this file and answers Gmail's
 * address with it.
 *
 * The test reaches the page's side as `gmail` on the window: the mailbox
 * behind the page (mail coming in, changes made elsewhere) and the user's
 * hands on Gmail's own controls. What our own code does it only ever sees
 * as the user does: on the page.
 */
import { ERRAND_NOTE } from '../../lib/app/errand';
import { DEFAULT_GROUPING } from '../../lib/core/bundles';
import type { Facts } from '../../lib/core/types';
import { cleanHash } from '../../lib/engine/dom';
import { FakePage, gmailLongId, NO_QUIRKS, type Quirks } from '../../lib/fakepage/page';
import type { Parts } from '../../lib/fakepage/parts';
import { menusAt, shutBy, type Shuts } from '../../lib/fakepage/shut';
import type { Filter } from '../../lib/fakepage/settings';
import type { Tab } from '../../lib/fakepage/tab';
import { rng } from '../../lib/sim/sched';

/** What a test asks for when it makes the page. */
export interface Setup {
  /** The mailbox, newest first. */
  mails: Facts[];
  /** Gmail shows its lists with the reading pane beside them. */
  split?: boolean;
  /** Rows of the inbox on one page of Gmail's. All of them when left out. */
  page?: number;
  /** False: Gmail does not stand on the list the user looks at (lib/engine/ahead.ts), and is at its inbox with nothing asked of it. Only for a script that is about something else and needs it there: with everybody it stands there. (Whether Gmail is where it is to be: `gmailRests` below.) */
  ahead?: boolean;
  /** Gmail's habits (lib/fakepage/page.ts). None but the ones named. */
  quirks?: Partial<Quirks>;
  seed?: number;
  /** Gmail builds its page this long after the document is there, as the real one does. */
  lateMs?: number;
  /** The inbox's list comes this long after the page in a tab opened on it (null: never). 300 to 1500 ms when left out. */
  listMs?: number | null;
  /** An email's text comes to its place this long after the email, ms, and its label chips so long after the one the tab was opened on (`headAfter` and `chipsAfter` in lib/fakepage/page.ts). */
  headAfter?: number;
  chipsAfter?: number;
  /** The text itself comes this long after the head of the email, ms (`textAfter` there). */
  textAfter?: number;
  /** The text of these emails, as it is written, and so long after an email is up again its pictures get their height, ms (`texts` in page.ts, `pictures` in lib/fakepage/rebuilt.ts). */
  texts?: Record<string, string>;
  pictures?: number[];
  /** Gmail's top bar is there with the page, as it is on the real one. With the first view when left out. */
  bar?: boolean;
  /** What the tab's title says once the first list is there: on the real page it has the address in it. */
  title?: string;
  /** What Gmail says in its empty search box this long after its page came, ms. "Search mail" for good when left out. */
  hint?: [text: string, ms: number];
  /** The address the page is signed in with, as its account button says. The page never says when left out. */
  account?: string;
  /** Labels no conversation has, and those among all of them that Gmail's label menu only shows when they are searched for. */
  labels?: string[];
  tucked?: string[];
  /** The colours of labels: of the chip, and of its text. */
  tints?: Record<string, readonly [back: string, text: string]>;
  /** Gmail's keyboard shortcuts are turned on in its settings. They are when left out: the panel says so where they are not. */
  keys?: boolean;
  /** Gmail's own list of labels, in its settings and in its menu at the left: each with its colour, and whether that menu has it. */
  labelList?: [path: string, color: string | null, listed?: boolean][];
  /** Gmail's filters, as its settings list them. */
  filters?: Filter[];
  /** Replies can be written (lib/fakepage/replyBox.ts), and the drafts that are there already, by the email they answer. */
  replies?: boolean;
  drafts?: Record<string, string>;
  /** A new message can be written: its window is there this long after it was asked for, ms (lib/fakepage/message.ts). */
  message?: number;
  /** Gmail splits the inbox, into tabs or into sections (lib/fakepage/parts.ts), and the category of a conversation by its name in Gmail's menu ('Social'). */
  divided?: Parts;
  categories?: Record<string, string>;
  /** Gmail is set to show no importance markers. */
  unmarked?: boolean;
  /** How a menu of Gmail's that is closed is hidden, and that all of them are made with the first (lib/fakepage/shut.ts). As it was seen on real Gmail when left out. */
  shuts?: Shuts;
  /** Where the menus of Gmail's toolbar come up, px from the window's left edge. */
  menusAt?: number;
}

declare global {
  interface Window {
    tidingsSetup: Setup;
    /** There once Gmail has built its page. */
    gmail?: FakePage;
    /** Gmail is where it is to be with nothing asked of it: at its inbox, or on the list the user looks at behind ours (lib/engine/ahead.ts, which notes the address of that in the tab), and that list is there. */
    gmailRests: () => boolean;
    /** What an email goes by in Gmail's address. */
    inAddress?: (id: string) => string;
  }
}

/** The tab as the browser has it. Gmail goes where its address says when the browser tells it of a change. */
const tab: Tab = {
  address: () => location.hash.replace(/^#/, ''),
  go(hash, push) {
    if (push) location.hash = hash;
    else location.replace('#' + hash);
  },
  back: () => history.back(),
  forward: () => history.forward(),
  // Whose step it is and what is below it only the browser knows: the engine asks it itself.
  mine: () => false,
  rewind: () => false,
  takeBack: () => false,
  atop: () => false,
  held: () => false,
  spare: () => false,
  parts: () => {},
  steps: { at: () => null, below: () => null, list: () => null, there: () => false, hold: () => {}, spares: () => {}, recall: () => [], on: () => false, onWalk: () => () => {} },
  holdsBelow: () => false,
  by: () => null,
  below: () => null,
  onMove: (fn) => window.addEventListener('hashchange', fn),
};

const clock = {
  get now(): number {
    return performance.now();
  },
  after(ms: number, fn: () => void): void {
    window.setTimeout(fn, ms);
  },
};

const setup = window.tidingsSetup;
window.sessionStorage.setItem('tidings-ahead', setup.ahead === false ? '0' : '1');
window.gmailRests = () => {
  const { gmail } = window;
  if (!gmail || gmail.refreshing) return false;
  const at = cleanHash(location.hash);
  if (at === 'inbox') return gmail.onShow === 'home';
  return at === window.sessionStorage.getItem(ERRAND_NOTE) && (gmail.onShow === 'aside' || gmail.onShow === 'other');
};
window.setTimeout(() => {
  const gmail = new FakePage(clock, rng(setup.seed ?? 1), { ...NO_QUIRKS, ...setup.quirks }, DEFAULT_GROUPING, setup.page ?? 0, document, tab);
  gmail.split = !!setup.split;
  gmail.divided = setup.divided ?? null;
  gmail.unmarked = !!setup.unmarked;
  for (const [id, name] of Object.entries(setup.categories ?? {})) gmail.category.set(id, name);
  gmail.account = setup.account ?? null;
  gmail.labels.push(...(setup.labels ?? []));
  for (const label of setup.tucked ?? []) gmail.tucked.add(label);
  Object.assign(gmail.tints, setup.tints);
  gmail.keys = setup.keys ?? true;
  // (So no j of ours is needed to find that out: what a script says of the keys Gmail hears is about the user's.)
  gmail.marksFirst = true;
  gmail.settings.labels.put(setup.labelList ?? []);
  gmail.settings.filters.push(...(setup.filters ?? []));
  gmail.replies.on = !!setup.replies;
  gmail.message.comes = setup.message ?? null;
  for (const [id, text] of Object.entries(setup.drafts ?? {})) gmail.replies.saved.set(id, text);
  for (const f of setup.mails) {
    gmail.box.set(f.id, f);
    gmail.order.push(f.id);
  }
  gmail.firstList = setup.listMs;
  gmail.headAfter = setup.headAfter ?? null;
  gmail.textAfter = setup.textAfter ?? 0;
  for (const [id, text] of Object.entries(setup.texts ?? {})) gmail.texts.set(id, text);
  gmail.rebuilds.pictures = setup.pictures ?? [];
  gmail.chipsAfter = setup.chipsAfter ?? gmail.chipsAfter;
  if (setup.bar && gmail.account !== null) gmail.signIn(gmail.account);
  shutBy(document, setup.shuts ?? 'seen', !!setup.shuts);
  if (setup.menusAt) menusAt(document, setup.menusAt);
  gmail.start();
  // Gmail's script sizes the card of its column from where that begins, and only when it hears of another size of the window
  // (live 2026-12-31). What stands above the card, px:
  window.addEventListener('resize', () => {
    const card = document.querySelector<HTMLElement>('div.bkK > div.nH:not([role])');
    card?.style.setProperty('--gmail-above', `${card.offsetTop - card.parentElement!.offsetTop}px`);
  });
  if (setup.title && setup.listMs !== null) clock.after(setup.listMs ?? 1500, () => gmail.retitle(setup.title!));
  if (setup.hint) clock.after(setup.hint[1], () => gmail.hint(setup.hint![0]));
  window.gmail = gmail;
  window.inAddress = gmailLongId;
}, setup.lateMs ?? 0);
