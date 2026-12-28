/**
 * A tab as it starts in the browser, with the switch for bundles in it: the
 * script that runs before Gmail draws (lib/app/boot.ts), and a moment later
 * the one that starts everything (lib/app/onOff.ts), on a page made for the
 * test. Tabs can stand side by side: they share the clock and what the
 * browser keeps.
 */
import type { App } from '../app/app';
import { notesIn, OFF_NOTE } from '../app/atHand';
import { bootTab } from '../app/boot';
import { ON_KEY, startSwitched, type Switched } from '../app/onOff';
import { PREFS_KEY, settingsKey } from '../app/stored';
import { DEFAULT_GROUPING } from '../core/bundles';
import type { Facts } from '../core/types';
import { rng, Sched } from '../sim/sched';
import { Neighbours } from './neighbours';
import { NO_QUIRKS } from './page';
import { TestPage } from './testPage';
import { ACCOUNT, clockOf, TestKept, type AppWorldOptions } from './world';

export interface SwitchWorld {
  sched: Sched;
  gmail: TestPage;
  kept: TestKept;
  /** The storage of Gmail's own site, which answers at once. */
  site: Map<string, string>;
  /** The tab's own storage: it is there again when the tab is loaded anew. */
  own: Map<string, string>;
  tab: Switched;
  /** What there is while bundles are on. */
  readonly app: App;
  /** The tab is looked at again. */
  wake(): void;
  /** Whether it is on show: the scene sets it. */
  shown: boolean;
  /** The accounts our options page was opened on. */
  options: (string | null)[];
  dispose(): void;
}

export interface SwitchOptions extends Omit<AppWorldOptions, 'home' | 'keptDelay' | 'beside'> {
  /** Bundles are switched off, as the browser keeps it. */
  off?: boolean;
  /** The note of that in the site's storage. Null: there is none. As the browser keeps it when left out. */
  noted?: boolean | null;
  /** A tab of the same browser. */
  beside?: SwitchWorld;
  /** This very tab, loaded anew: it is over by now. */
  anew?: SwitchWorld;
  /** When Gmail's list comes for the first time, ms. Null: never. */
  firstList?: number | null;
  /** Gmail's row is on the page this long after the first script has run, ms. Left out: it is there before that. */
  row?: number;
  /** What is kept in the storage of Gmail's own site. */
  site?: Record<string, string>;
  /** The second script never comes. */
  alone?: boolean;
  /** Gmail's page as it is before anything of ours runs. */
  first?: (gmail: TestPage) => void;
}

/** How long after the first script the second one runs, ms. */
export const SECOND_MS = 100;

/** The first script has run, and Gmail is loading. The second runs SECOND_MS later. */
export function switchWorld(mails: readonly Facts[], o: SwitchOptions = {}): SwitchWorld {
  const other = o.anew ?? o.beside;
  const sched = other?.sched ?? new Sched();
  const gmail = new TestPage(sched, rng(o.seed ?? 1), { ...NO_QUIRKS, bySelf: 0, ...o.quirks }, DEFAULT_GROUPING, o.page, o.at);
  gmail.split = !!o.split;
  gmail.account = ACCOUNT;
  gmail.firstList = o.firstList;
  for (const f of mails) {
    gmail.box.set(f.id, f);
    gmail.order.push(f.id);
  }
  const kept =
    other?.kept ??
    new TestKept(sched, {
      ...(o.off === undefined ? {} : { [ON_KEY]: !o.off }),
      ...(o.prefs ? { [PREFS_KEY]: o.prefs } : {}),
      ...(o.settings ? { [settingsKey(ACCOUNT)]: o.settings } : {}),
    });
  const site = other?.site ?? new Map(Object.entries(o.site ?? {}));
  const own = o.anew?.own ?? new Map<string, string>();
  const noted = o.noted === undefined ? o.off : o.noted;
  if (!other && noted !== undefined && noted !== null) site.set(OFF_NOTE, noted ? '1' : '0');
  const storeOf = (of: Map<string, string>) => ({ getItem: (key: string) => of.get(key) ?? null, setItem: (key: string, value: string) => void of.set(key, value), removeItem: (key: string) => void of.delete(key) });
  const notes = notesIn(() => storeOf(site), () => storeOf(own));
  const wakers = new Set<() => void>();
  let tab: Switched | null = null;
  const w: SwitchWorld = {
    sched,
    gmail,
    kept,
    site,
    own,
    get tab() {
      return tab!;
    },
    get app() {
      return tab!.app!;
    },
    wake: () => wakers.forEach((fn) => fn()),
    shown: true,
    options: [],
    dispose: () => {
      tab?.stop();
      gmail.dispose();
    },
  };
  const { env } = gmail;
  o.first?.(gmail);
  if (o.row !== undefined) gmail.rowIn(o.row);
  bootTab({ doc: env.doc, hash: env.hash, after: env.after, attr: env.attr, grows: (fn) => env.watch(env.doc.documentElement, fn) }, notes);
  gmail.start();
  const outside = {
    onWake(fn: () => void) {
      wakers.add(fn);
      return () => wakers.delete(fn);
    },
    onSight: () => () => {},
    visible: () => w.shown,
    options: (account: string | null) => void w.options.push(account),
    clock: clockOf(sched, env.doc),
    joins: () => new Neighbours(sched).join(),
  };
  if (!o.alone)
    sched.after(SECOND_MS, () => {
      tab = startSwitched(env, outside, kept, notes);
    });
  return w;
}
