/**
 * Bundles switched off and on, so people can fall back to plain Gmail: by
 * the button in Gmail's top bar or by its key (Shift+\). Off, Gmail is
 * exactly as it is without us, but for the button itself. There is one switch
 * for this browser, so every Gmail tab follows it at once.
 *
 * This is what a tab starts, and it starts everything else. It stands
 * around the app (app.ts): on, there is one, and off there is none.
 *
 * - A tab goes by the note of how the switch stood last (atHand.ts) and is
 *   put right by the browser's storage a moment later, should that say
 *   something else. Without a note it waits for that moment.
 * - One turn at a time. Off, our screen goes as the user is to see it
 *   (leave.ts), and what is pressed meanwhile counts once that is over: off
 *   and on again within a moment is a new start, never half of each.
 * - While our screen goes, no key does anything to mail: neither our list,
 *   which is on its way out, nor Gmail's, which nobody sees yet, gets one.
 * - Switched on in a tab that is looked at, our screen comes in front of the
 *   user (`byHand`). At a tab's start it is there with Gmail's first frame.
 * - The button is Gmail's to move: Gmail builds its bar late, and may build
 *   it anew. So the page is watched for that. The script that runs
 *   before Gmail draws has mostly put it there already (boot.ts).
 * - Several tabs, or two presses in a row: what the user did last in this
 *   tab holds in it until it is kept. Then what is kept holds.
 * - Gmail changes its page when it likes. Should our screen fail as it
 *   starts, or have nothing to show for longer than anything takes, all of
 *   it goes, and the tab is plain Gmail: whole, and never half of each.
 *   Bundles switched off and on again, or the tab loaded again, is another
 *   try. (Gmail's page is there, and is not as the engine knows it: then
 *   Gmail's own column is on show already, and nothing of ours; stage.ts.)
 */
import { stageOf, unmount } from '../engine/column';
import { Between } from '../engine/between';
import type { Wheel } from '../engine/env';
import { isOurs } from '../engine/press';
import { gmailIsDark, onTheme } from '../engine/theme';
import { TheirPane } from '../engine/theirPane';
import { standInBar } from '../engine/topBar';
import { typing } from '../engine/popups';
import { drawOnOff, makeOnOff, ONOFF_ID } from '../widgets/onOff';
import { startApp, type App, type Outside } from './app';
import type { Notes } from './atHand';
import type { Kept } from './item';

/** Where the switch is kept: true or none is on. */
export const ON_KEY = 'local:bundlesOn';
/** Shift+\ on the keyboard. (\ alone folds the panel.) */
export const ONOFF_KEY = '|';

/** While Gmail does not say whether it is dark it is asked this often, ms: its style sheets come in, and its card with them, without a word. */
export const COLOR_MS = 1500;
/** Our screen, begun with the tab, has had something to show by now, or never will, ms (Gmail's own page is on show after 12.5 s at the latest: SLOW_MS in app.ts). */
export const GIVE_UP_MS = 20_000;
/** Gmail is on its way from one view to another, or has yet to save what is written in its split pane: bundles wait with coming on, and look again after this, ms. */
const WAIT_MS = 50;

export interface Switched {
  /** Everything there is while bundles are on. Null while they are off. */
  readonly app: App | null;
  /** All of ours goes at once, the button too: the extension was reloaded under the tab. */
  stop(): void;
}

export function startSwitched(env: Wheel, outside: Outside, kept: Kept, notes: Notes): Switched {
  const { doc } = env;
  let over = false;
  const noted = notes.off.read();
  /** Bundles are to be on. Null: nobody has said yet. */
  let on = noted === null ? null : !noted;

  // ---- our screen comes and goes ----
  let app: App | null = null;
  /** It is on its way out. */
  let going = false;
  /** The tab has settled how it starts. */
  let started = false;
  /** The look whether it has anything to show. */
  let look: (() => void) | null = null;
  /** Our screen could not be made here: there is none until bundles are switched off and on again. */
  const fail = (e: unknown): void => {
    try {
      app?.stop();
    } catch {
      // (What was wrong first is said below.)
    }
    app = null;
    unmount(doc);
    console.error('[tidings] this tab is plain Gmail:', e);
  };
  let wait: (() => void) | null = null;
  const between = new Between(env);
  const pane = new TheirPane(env);
  const turn = (): void => {
    wait?.();
    wait = null;
    if (!on) pane.stop();
    if (over || going || on === null) return;
    if (on && !app) {
      if (started && (between.views || !pane.leaves())) {
        wait = env.after(WAIT_MS, turn);
        return;
      }
      try {
        app = startApp(env, outside, kept, started && outside.visible(), notes);
      } catch (e) {
        fail(e);
      }
      look?.();
      look = env.after(GIVE_UP_MS, () => void (app && !going && stageOf(doc) === 'boot' && fail(new Error('nothing to show'))));
    } else if (!on && app) {
      going = true;
      app.leave(outside.visible(), () => {
        app = null;
        going = false;
        between.here();
        turn();
      });
    } else if (!on && !started) unmount(doc); // (The script before this one had no note of it, and keeps Gmail's column out of sight.)
    started = true;
  };

  // ---- the button ----
  let button = makeOnOff(doc);
  let dark = notes.dark.read() ?? false;
  /** Gmail's page said whether it is dark when it was last asked: onTheme tells of a change. (With an email up it may not say.) */
  let told = false;
  const draw = (): void => {
    // One that stands there already is the button: ours only while there is none.
    button = doc.getElementById(ONOFF_ID) ?? button;
    drawOnOff(button, on ?? true, dark);
  };
  let again: () => void = () => {};
  /** The button takes Gmail's colours. (Asking for them has the page styled: not each time the page changes.) */
  const recolor = (): void => {
    // (By the inbox where we know it: with an email up Gmail has that on show, which is white in a dark theme too.)
    const now = gmailIsDark(doc, app?.engine.homeView() ?? undefined);
    told = now !== null;
    if (now !== null) {
      dark = now;
      if (notes.dark.read() !== dark) notes.dark.write(dark);
    }
    draw();
    again();
    again = told ? () => {} : env.after(COLOR_MS, recolor);
  };
  /** What it stands before in Gmail's bar. */
  let next: Element | null = null;
  const place = (): void => {
    if (next?.isConnected && button.nextElementSibling === next) return;
    button = doc.getElementById(ONOFF_ID) ?? button;
    if (!standInBar(doc, button)) return;
    next = button.nextElementSibling;
    if (told) draw();
    else recolor();
  };

  // ---- the switch ----
  const set = (now: boolean): void => {
    if (over || now === on) return;
    on = now;
    notes.off.write(!now);
    draw();
    turn();
  };
  /** A press of ours is being kept: until it is, nobody else's word counts, and least of all the echo of the press before. */
  let keeping = false;
  const keep = (): void => {
    const value = on!;
    keeping = true;
    kept.write(ON_KEY, value, () => {
      if (over) return;
      if (on !== value) return keep();
      // (Another tab may have been heard of meanwhile, and not been listened to.)
      kept.read(ON_KEY, (v) => {
        if (over) return;
        if (on !== value) return keep();
        keeping = false;
        if (v !== undefined) set(v !== false);
      });
    });
  };
  const flip = (): void => {
    set(!(on ?? true));
    if (!keeping) keep();
  };

  // ---- the hands ----
  /** The keys that were taken as they went down: what more comes of them is taken too. */
  const held = new Set<string>();
  const take = (e: KeyboardEvent): void => {
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  const down = (e: KeyboardEvent): void => {
    if (isOurs(e) || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    const onButton = (e.target as Element | null)?.id === ONOFF_ID;
    const flips = (onButton && (e.key === 'Enter' || e.key === ' ')) || (e.key === ONOFF_KEY && !typing(doc, e));
    // (Tab and the browser's own keys stay what they are.)
    const list = /^(.|Enter|Backspace|Delete|Escape|Arrow\w+)$/u.test(e.key);
    if (!flips && !(going && list && !typing(doc, e))) return;
    held.add(e.code);
    take(e);
    if (flips && !e.repeat) flip();
  };
  const after = (e: KeyboardEvent): void => {
    if (isOurs(e) || !held.has(e.code)) return;
    if (e.type === 'keyup') held.delete(e.code);
    take(e);
  };
  const click = (e: Event): void => {
    if ((e.target as Element | null)?.closest?.('#' + ONOFF_ID)) flip();
  };
  const win = doc.defaultView;
  // (Before those of our screen, which come with it: the first to listen is the first to hear.)
  win?.addEventListener('keydown', down, true);
  win?.addEventListener('keypress', after, true);
  win?.addEventListener('keyup', after, true);
  doc.addEventListener('click', click, true);

  const unwatch = kept.watch(ON_KEY, (v) => {
    if (!keeping) set(v !== false);
  });
  const untheme = onTheme(env, recolor);
  const unplace = env.watch(doc.documentElement, place);
  recolor();
  place();
  turn();
  kept.read(ON_KEY, (v) => {
    // (It could not be read: on, as it is for whoever never touched it.)
    if (!keeping) set(v === undefined ? (on ?? true) : v !== false);
  });

  return {
    get app() {
      return app;
    },
    stop() {
      if (over) return;
      over = true;
      wait?.();
      look?.();
      again();
      between.stop();
      pane.stop();
      unwatch();
      unplace();
      untheme();
      win?.removeEventListener('keydown', down, true);
      win?.removeEventListener('keypress', after, true);
      win?.removeEventListener('keyup', after, true);
      doc.removeEventListener('click', click, true);
      app?.stop();
      app = null;
      button.remove();
    },
  };
}
