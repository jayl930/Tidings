/**
 * The core, the runner and the engine wired to a page made for the test:
 * everything that will run in Gmail's tab, with a stand-in for Gmail's
 * page and a clock the test moves.
 */
import { startApp, startScreen, type App, type Screen } from '../app/app';
import { Elsewhere } from '../app/elsewhere';
import { Served } from '../app/served';
import { ERRAND_NOTE } from '../app/errand';
import type { Clock } from '../app/labelLog';
import { browserClock } from '../app/outside';
import { InboxNote } from '../app/inboxNote';
import { offerKey, type Rules } from '../app/oldMail';
import { Owed } from '../app/owed';
import { OwedNotes } from '../app/owedNotes';
import { DEFAULT_PREFS, PREFS_KEY, settingsKey, type Kept, type Prefs } from '../app/stored';
import { DEFAULT_GROUPING, type Grouping } from '../core/bundles';
import { Core } from '../core/core';
import { lookedAt, onScreen } from '../core/ahead';
import { whereabouts } from '../core/gather';
import { DEFAULT_PANEL, type PanelSettings } from '../core/panel';
import type { Port, PortEvent } from '../core/port';
import { Runner } from '../core/runner';
import { INBOX, type Facts, type ThreadId } from '../core/types';
import { cleanHash } from '../engine/dom';
import { GmailPort } from '../engine/gmailPort';
import { lastUp } from '../engine/peek';
import { rng, Sched } from '../sim/sched';
import type { Call } from '../sim/world';
import { Neighbours } from './neighbours';
import { NO_QUIRKS, type Quirks } from './page';
import type { Parts } from './parts';
import { TODAY } from './search';
import { TestPage } from './testPage';
import { toldIn, type Told } from './told';

/**
 * The place the user's settings are kept in, for a test: a shelf whose
 * reads are answered a moment later on the test's clock, with what was
 * there when they were asked, and whose changes are told to whoever
 * follows them.
 */
export class TestKept implements Kept {
  private values = new Map<string, unknown>();
  private watchers = new Map<string, Set<(value: unknown) => void>>();
  /** How long a read takes to be answered, and a write to be done. */
  delay = 5;
  /** Everything that was written from the screen, in order. */
  readonly written: [key: string, value: unknown][] = [];

  constructor(
    private sched: Sched,
    values: Record<string, unknown> = {},
  ) {
    for (const [key, value] of Object.entries(values)) this.values.set(key, value);
  }

  read(key: string, fn: (value: unknown) => void): void {
    const value = this.values.get(key) ?? null;
    this.sched.after(this.delay, () => fn(value));
  }

  watch(key: string, fn: (value: unknown) => void): () => void {
    if (!this.watchers.has(key)) this.watchers.set(key, new Set());
    this.watchers.get(key)!.add(fn);
    return () => this.watchers.get(key)!.delete(fn);
  }

  write(key: string, value: unknown, done: (kept: boolean) => void): void {
    this.written.push([key, value]);
    this.sched.after(this.delay, () => {
      this.set(key, value);
      done(true);
    });
  }

  /** What is kept under `key` now. */
  get(key: string): unknown {
    return this.values.get(key) ?? null;
  }

  /** A value is kept, here or in another tab: whoever follows it hears of it a moment later. */
  set(key: string, value: unknown): void {
    this.values.set(key, value);
    for (const fn of this.watchers.get(key) ?? []) this.sched.after(0, () => this.watchers.get(key)?.has(fn) && fn(value));
  }

  /** The layout is set (what is not named stays as it was kept, or the default). */
  setPrefs(prefs: Partial<Prefs>): void {
    this.set(PREFS_KEY, { ...((this.values.get(PREFS_KEY) as object | undefined) ?? {}), ...prefs });
  }

  /** How many are following values at the moment. */
  get followed(): number {
    let n = 0;
    for (const set of this.watchers.values()) n += set.size;
    return n;
  }
}

export interface PageWorld {
  sched: Sched;
  /** The page, and the mailbox behind it. */
  gmail: TestPage;
  core: Core;
  runner: Runner;
  engine: GmailPort;
  /** Every request made of the engine, in order. */
  calls: Call[];
  /** Everything the engine said, in order. */
  said: PortEvent[];
  /** How many tabs there were before this one, each loaded anew. */
  day: number;
  /** Our screen on the page, when the world was made with one. */
  screen: Screen | null;
  /** What the user was told could not be done. */
  told: Told[];
  /** How the screen is laid out. */
  prefs: Prefs;
  /** Where the inbox is noted down for the next tab, in a world that does so. */
  kept: TestKept | null;
  /** The user sets something about the bundles or about Home. */
  set(change: Partial<PanelSettings>): void;
  /** From now on Gmail's server knows of what Gmail is told only later (lib/app/served.ts). */
  serves(): void;
  /** The page is let go of. */
  dispose(): void;
}

export interface PageWorldOptions {
  seed?: number;
  quirks?: Partial<Quirks>;
  /** Rows of the inbox on one page of Gmail's. All of them when left out. */
  page?: number;
  /** What is a bundle, and anything else the user set about the bundles. */
  grouping?: Grouping & Partial<PanelSettings>;
  /** The address the tab is opened on. */
  at?: string;
  /** Runs before each request reaches the engine: where a test checks the rules at the door. */
  before?: (call: Call, w: PageWorld) => void;
  /** Our screen stands on the page too: our own list, what is on show, the keys. */
  screen?: boolean;
  /** Gmail shows its lists with the reading pane beside them. */
  split?: boolean;
  /** How the user laid the screen out, where it is not the default. */
  prefs?: Partial<Prefs>;
  /** What is kept back while its email is read is written down for the next tab, as the app does it (lib/app/owed.ts). */
  owes?: boolean;
  /** The inbox is noted down for the next tab as the app does it (lib/app/inboxNote.ts), and this one starts with what is kept there already. */
  notes?: Record<string, unknown>;
  /** The tab before this one, which was loaded anew: its mailbox, and what the browser keeps for the site. Whatever else it knew is gone. */
  over?: PageWorld;
  /** Our screen knows whether Gmail's own keys are turned on (lib/engine/shortcuts.ts has found it out). Left out: nothing is said of them. */
  knowsKeys?: boolean;
  /** Gmail splits the inbox, into tabs or into sections (parts.ts). */
  divided?: Parts;
  /** The category Gmail has put a conversation in, by its name ('Social'): with tabs it is on that one. */
  categories?: Record<ThreadId, string>;
  /** Gmail is set to show no importance markers. */
  unmarked?: boolean;
  /** Many conversations are changed by way of a search that has them together (lib/core/gather.ts). */
  gathers?: boolean;
  /** Gmail stands on the list the user looks at when nothing else is asked of it (lib/engine/ahead.ts), and loads the mail of that ahead. */
  standsAhead?: boolean;
  /** Gmail's menu has its numbers, and what they tell of mail changed elsewhere is searched for (lib/app/elsewhere.ts). */
  numbers?: boolean;
}

/** Gmail is set as the test wants it: how its inbox is split, and whether its rows have markers. */
function divide(gmail: TestPage, o: Pick<PageWorldOptions, 'divided' | 'categories' | 'unmarked'>): void {
  gmail.unmarked = !!o.unmarked;
  gmail.divided = o.divided ?? null;
  for (const [id, name] of Object.entries(o.categories ?? {})) gmail.category.set(id, name);
}

/**
 * `mails` newest first. Gmail is loading, and nothing has been asked of it yet: `runner.refresh()` starts the first read.
 * `serves` false: whoever calls this says when that begins (PageWorld.serves). Its clock runs for two minutes, and a
 * start that waits until nothing runs would wait for that.
 */
export function pageWorld(mails: readonly Facts[], o: PageWorldOptions = {}, serves = true): PageWorld {
  const sched = new Sched();
  const grouping = o.grouping ?? DEFAULT_GROUPING;
  const gmail = new TestPage(sched, rng(o.seed ?? 1), { ...NO_QUIRKS, ...o.quirks }, grouping, o.page, o.at);
  gmail.split = !!o.split;
  divide(gmail, o);
  for (const f of mails) {
    gmail.box.set(f.id, f);
    gmail.order.push(f.id);
  }
  if (o.over) gmail.goesOnFrom(o.over.gmail);
  let settings: PanelSettings = { ...DEFAULT_PANEL, ...grouping };
  const core = new Core(
    () => settings,
    () => w.prefs.autoAdvance,
  );
  const calls: Call[] = [];
  const said: PortEvent[] = [];
  /** When the read in flight was asked for. */
  let readAt = 0;
  const engine: GmailPort = new GmailPort(
    gmail.env,
    (ev) => {
      said.push(ev);
      // What the answer does not have up is not wanted any more: it did not come, or was closed.
      if (ev.type === 'opened' && ev.asked) gmail.wanted = ev.id;
      // The whole inbox, read: it says where every conversation is that did not change after the read was asked for.
      if (ev.type === 'rows' && ev.asked && ev.complete && ev.list === INBOX) gmail.wholeRead(readAt);
      // The one that was asked for was up behind the inbox already, and is on show from this look on.
      const up = engine.showing();
      if (up !== null && up === gmail.wanted) gmail.stays(up);
      // (It did not come up: nobody waits for it any more.)
      if (ev.type === 'opened' && ev.asked && ev.id !== gmail.wanted) gmail.wanted = null;
      if (!w.screen) return gmail.emit(ev);
      w.screen.during(() => {
        gmail.emit(ev);
        w.screen!.update();
      });
    },
    () => core.mail.tick(),
  );
  const note = (call: Call) => {
    o.before?.(call, w);
    calls.push(call);
  };
  const port: Port = {
    near: (ids, op) => engine.near(ids, op),
    kept: (ids) => engine.kept(ids),
    // (What a press of Gmail's buttons does from here on goes down under this command.)
    act: (cmd, op, ids, stamp, among) => (note({ type: 'act', cmd, op, ids: [...ids], ...(among === undefined ? {} : { among }) }), (gmail.cmd = cmd), (gmail.also = null), (gmail.asked = [...ids]), engine.act(cmd, op, ids, stamp, among)),
    also: (cmd, op, id) => engine.also(cmd, op, id) && (note({ type: 'act', cmd, op, ids: [id] }), (gmail.also = cmd), true),
    undo: (cmd, of) => (note({ type: 'undo', cmd, of }), (gmail.cmd = cmd), engine.undo(cmd, of)),
    beforeUndo: () => engine.beforeUndo(),
    read: (list, stamp, page) => {
      note({ type: 'read', list });
      if (list === INBOX) readAt = sched.now;
      engine.read(list, stamp, page);
    },
    hurry: () => engine.hurry(),
    open: (id, noted) => (note({ type: 'open', id }), gmail.wants(id), engine.open(id, noted)),
    close: () => {
      note({ type: 'close' });
      // (One the user went to by its address, and left for a list of ours before it was up, is not to be read any more either.)
      gmail.turnedAway();
      engine.close();
    },
  };
  const runner = new Runner(core, port);
  core.lastMessage = (id) => engine.lastMessage(id);
  engine.noted = (id) => core.noted(id);
  engine.awaited = (id) => core.view.open === id;
  if (o.gathers !== undefined) runner.gathers = o.gathers;
  engine.gmails.finds = whereabouts(core.mail, core.commands);
  const store = gmail.doc.defaultView!.localStorage;
  const was = o.over?.gmail.doc.defaultView!.localStorage;
  for (let i = 0; i < (was?.length ?? 0); i++) store.setItem(was!.key(i)!, was!.getItem(was!.key(i)!)!);
  // (Each tab begins a day after the one before: the page's clock begins anew with it.)
  const day = o.over ? o.over.day + 1 : 0;
  const now = (): number => DAY + day * 86_400_000 + sched.now;
  const owed = o.owes ? new Owed(core, runner, (id) => engine.lastMessage(id), new OwedNotes(() => store, 'u0', new Neighbours(sched).join(), now), { now, after: gmail.env.after }, () => engine.arrivesOn, (id) => lastUp(gmail.doc, id)) : null;
  if (owed) core.watch(() => owed.look());
  let served: Served | null = null;
  const elsewhere = o.numbers ? new Elsewhere(gmail.env, core, runner, () => engine.numbers, () => settings.hidden) : null;
  gmail.emit = (ev) => {
    runner.handle(ev);
    if (ev.type === 'rows' && ev.list === INBOX) owed?.read(ev.stamp, ev.complete);
    elsewhere?.heard(ev);
  };
  const kept = o.notes ? new TestKept(sched, o.notes) : null;
  const noted = kept && new InboxNote(gmail.env, core, kept, () => sched.now);
  const w: PageWorld = {
    sched,
    gmail,
    core,
    runner,
    engine,
    calls,
    said,
    day,
    screen: null,
    told: toldIn(core, engine),
    kept,
    prefs: { ...DEFAULT_PREFS, ...o.prefs },
    set: (change) => setSettings(() => change),
    serves: () => void (served ??= new Served(gmail.env, core)),
    dispose: () => {
      engine.stop();
      elsewhere?.stop();
      served?.stop();
      noted?.stop();
      w.screen?.stop();
      gmail.dispose();
    },
  };
  if (serves) w.serves();
  gmail.start();
  // (A run is over before real Gmail's would say anything.)
  if (elsewhere) gmail.numbers.start(5_000);
  engine.start();
  // (The page says whose mail it is a moment after it is there: lib/app/outside.ts.)
  if (noted) sched.after(20, () => noted.use(ACCOUNT));
  const setPrefs = (change: Partial<Prefs>): void => {
    w.prefs = { ...w.prefs, ...change };
    w.screen?.update();
  };
  const setSettings = (change: (now: PanelSettings) => Partial<PanelSettings>): void => {
    settings = { ...settings, ...change(settings) };
    core.regroup();
  };
  const shortcuts = {
    get says() {
      return gmail.keys ? null : ('off' as const);
    },
    turnOn: () => {},
  };
  if (o.standsAhead) {
    gmail.loadsAhead = true;
    engine.ahead.finds = lookedAt(core, runner, () => settings);
    engine.owes = () => core.owes();
    core.watch(() => engine.ahead.look(onScreen(core)));
  }
  if (o.screen) w.screen = startScreen(gmail.env, core, engine, { refresh: () => runner.refresh(true), brings: () => runner.brings, options: () => {}, ...(o.knowsKeys ? { shortcuts } : {}) }, { prefs: () => w.prefs, prefsKnown: () => true, settingsKnown: () => true, setPrefs, setSettings });
  return w;
}

/** A world where the inbox has been read and everything has come to rest. */
export function pageStarted(mails: readonly Facts[], o: PageWorldOptions = {}): PageWorld {
  const w = pageWorld(mails, o, false);
  w.runner.refresh();
  w.sched.drain();
  w.serves();
  return w;
}

export interface AppWorld {
  sched: Sched;
  gmail: TestPage;
  app: App;
  /** What the user was told could not be done. */
  told: Told[];
  /** Where the user's settings are kept: a scene changes them here. */
  kept: TestKept;
  /** The tab is looked at again, or the network is back. */
  wake(): void;
  /** Whether the tab is on show: the scene sets it. */
  shown: boolean;
  /** The tab goes out of sight, or is on show again. */
  sight(on: boolean): void;
  /** The tabs of its browser. */
  tabs: Neighbours;
  /** The accounts our options page was opened on, with a word where it was on the labels. */
  options: (string | null)[];
  dispose(): void;
}

export interface AppWorldOptions extends Omit<PageWorldOptions, 'before' | 'screen' | 'grouping'> {
  /**
   * The address Gmail's page says it is signed in with. Null: the page
   * does not say. The world's own when left out.
   */
  account?: string | null;
  /** The bundle settings kept for that account. */
  settings?: Record<string, unknown>;
  /** How long the place the settings are kept in takes to answer a read, ms. */
  keptDelay?: number;
  /** What the site's own storage in this browser has from before. */
  stored?: Record<string, string>;
  /** The tab was plain Gmail so far, and bundles are switched on in it now. */
  byHand?: boolean;
  /** Another tab of the same browser that is there: the mailbox is the same, and so is what the browser keeps. Time is one for both. */
  beside?: AppWorld;
  /** The scene is about Home, where a tab starts. Left out: the whole inbox is shown at once instead, whose rows most scenes are about. */
  home?: boolean;
  /** False: the scene says where Gmail is once a request is through, so it is to stay at its inbox then, and not go on to the list the user looks at (lib/engine/ahead.ts). */
  ahead?: false;
  /** The offer to archive old mail was not made yet for this account (lib/app/oldMail.ts), and what applies the user's label rules, where something does. */
  offer?: { rules?: Rules };
}

/** Gmail is where it is to be with nothing asked of it: at its inbox, or on the list the user looks at behind ours (lib/engine/ahead.ts, which notes the address of that in the tab), with that list on show. */
export function gmailRests({ gmail }: Pick<AppWorld, 'gmail'>): boolean {
  const at = cleanHash(gmail.address);
  if (at === 'inbox') return gmail.onShow === 'home';
  return at === gmail.doc.defaultView!.sessionStorage.getItem(ERRAND_NOTE) && (gmail.onShow === 'aside' || gmail.onShow === 'other');
}

/** What day it is when a test's clock begins. */
const DAY = TODAY;
/** The time of day of a world: that of its page, but for what time it is. */
export function clockOf(sched: Sched, doc: Document): Clock {
  return { ...browserClock(doc.defaultView as Window & typeof globalThis), now: () => DAY + sched.now };
}

/** The account of a world that names none. */
export const ACCOUNT = 'someone@example.com';

/** Both pages have one mailbox. What either does to it the other's list shows when it is loaded afresh, as on real Gmail. */
export function sharesWith(gmail: TestPage, was: TestPage): void {
  const { box, order, messages, category } = was;
  Object.assign(gmail, { box, order, messages, category, more: (was as unknown as { more: unknown }).more });
}

/** The whole app, screen and all, on a page made for the test. Gmail is loading; time has not moved yet. */
export function appWorld(mails: readonly Facts[], o: AppWorldOptions = {}): AppWorld {
  const sched = o.beside?.sched ?? new Sched();
  const gmail = new TestPage(sched, rng(o.seed ?? 1), { ...NO_QUIRKS, ...o.quirks }, DEFAULT_GROUPING, o.page, o.at);
  gmail.split = !!o.split;
  divide(gmail, o);
  gmail.account = o.account === undefined ? ACCOUNT : o.account;
  for (const f of mails) {
    gmail.box.set(f.id, f);
    gmail.order.push(f.id);
  }
  const tabs = o.beside?.tabs ?? new Neighbours(sched);
  const self = tabs.join();
  if (o.beside) sharesWith(gmail, o.beside.gmail);
  const win = gmail.doc.defaultView!;
  Object.defineProperty(win, 'localStorage', { value: tabs.hears(self, win.localStorage) });
  const kept = o.beside?.kept ?? new TestKept(sched, {
    ...(o.prefs ? { [PREFS_KEY]: o.prefs } : {}),
    ...(o.offer ? {} : { [offerKey(gmail.account ?? 'u0')]: { answered: true } }),
    ...(o.settings ? { [settingsKey(gmail.account ?? 'u0')]: o.settings } : {}),
  });
  if (o.keptDelay !== undefined) kept.delay = o.keptDelay;
  const wakers = new Set<() => void>();
  const watchers = new Set<(on: boolean) => void>();
  const w: AppWorld = {
    sched,
    gmail,
    kept,
    app: undefined as unknown as App,
    told: [],
    wake: () => wakers.forEach((fn) => fn()),
    shown: true,
    sight(on) {
      w.shown = on;
      // (Both hear it of the browser, in the order they asked for it: startApp has the waking first.)
      if (on) w.wake();
      watchers.forEach((fn) => fn(on));
    },
    options: [],
    tabs,
    dispose: () => {
      w.app.stop();
      gmail.dispose();
    },
  };
  for (const [key, value] of Object.entries(o.stored ?? {})) gmail.doc.defaultView!.localStorage.setItem(key, value);
  gmail.start();
  w.app = startApp(
    gmail.env,
    {
      onWake: (fn) => {
        wakers.add(fn);
        return () => wakers.delete(fn);
      },
      onSight: (fn) => {
        watchers.add(fn);
        return () => watchers.delete(fn);
      },
      visible: () => w.shown,
      options: (account, page) => void w.options.push(page ? `${account} ${page}` : account),
      clock: clockOf(sched, gmail.env.doc),
      joins: () => self,
      ...(o.offer?.rules && { rules: o.offer.rules }),
    },
    kept,
    o.byHand,
  );
  w.told = toldIn(w.app.core, w.app.engine);
  if (o.gathers !== undefined) w.app.runner.gathers = o.gathers;
  if (o.ahead === false) w.app.engine.ahead.pause(Infinity);
  if (!o.home) w.app.core.show(INBOX);
  return w;
}
