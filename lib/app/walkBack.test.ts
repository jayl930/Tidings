/**
 * The tab's history as a user has it (steps.ts): a walk of eighty keys by the
 * dice, with bundles, Home, emails, View all, Gmail's own views and what is
 * archived and taken back on the way, and then the browser's Back until the
 * page's first step. Each Back shows something else than before, leads to what
 * was on show earlier, in order, and never to an email that is archived. And
 * every place the user went to comes up again.
 *
 * These are walks that found something. WALKS="1 2 3" npx vitest run
 * lib/app/walkBack.test.ts makes others: 3 s each.
 */
import { afterEach, it } from 'vitest';
import { bundleOf, HOME, type ThreadId } from '../core/types';
import { PANEL_ID } from '../engine/column';
import { ALL_QUIRKS } from '../fakepage/page';
import { appWorld, type AppWorld } from '../fakepage/world';
import { PASS_MS } from './steps';
import { rng } from '../sim/sched';
import { mail } from '../sim/world';
import { KEY } from '../widgets/panel';

const t = (n: number): ThreadId => 'thread-f:' + n;
const BUNDLES = ['label:Work', 'label:News', 'label:Bills'];
const MAILS = Array.from({ length: 24 }, (_, i) => 24 - i).map((n) => mail(t(n), [['Work', 'News', 'Bills'][n % 3]!]));

let world: AppWorld | null = null;
afterEach(() => (world?.dispose(), (world = null)));

const pick = (w: AppWorld, key: string): boolean => {
  const row = [...(w.gmail.doc.getElementById(PANEL_ID)?.shadowRoot?.querySelectorAll(`[${KEY}]`) ?? [])].find((r) => r.getAttribute(KEY) === key);
  row?.dispatchEvent(new w.gmail.doc.defaultView!.MouseEvent('click', { bubbles: true, cancelable: true }) as unknown as Event);
  return !!row;
};
const press = (w: AppWorld, key: string): void => {
  const { doc } = w.gmail;
  for (const type of ['keydown', 'keyup']) (doc.activeElement ?? doc.body).dispatchEvent(new doc.defaultView!.KeyboardEvent(type, { key, code: key, bubbles: true, cancelable: true }) as unknown as Event);
};
/** One of Gmail's own keys, with the numbers a browser gives its events. */
const gmails = (w: AppWorld, key: string): void => {
  const { doc } = w.gmail;
  const code = key.toUpperCase().charCodeAt(0);
  w.gmail.byUser(() => {
    for (const type of ['keydown', 'keypress', 'keyup']) (doc.activeElement ?? doc.body).dispatchEvent(new doc.defaultView!.KeyboardEvent(type, { key, keyCode: type === 'keypress' ? key.charCodeAt(0) : code, bubbles: true, cancelable: true, composed: true } as KeyboardEventInit) as unknown as Event);
  });
};
/** What the user sees: the screen, and the email that is up, or the view of Gmail's own. */
const sees = (w: AppWorld): string => {
  const { key, open, guest } = w.app.core.view;
  return w.app.engine.atHome() ? [key, open ?? guest].filter(Boolean).join(' ') : w.gmail.address;
};

/** Where the user went. `ours`: a screen of ours, not a view of Gmail's own. */
interface Place {
  at: string;
  since: number;
  ours: boolean;
}
/** Eighty keys and clicks by the dice. */
function walk(seed: number, keys: number): { did: string[]; seen: string[]; places: Place[]; w: AppWorld } {
  const dice = rng(seed);
  const w = (world = appWorld(MAILS, { home: true, page: 10, seed, split: seed % 2 === 1, ...(seed % 3 ? {} : { ahead: false }), ...(seed % 4 > 1 ? { quirks: ALL_QUIRKS } : {}) }));
  w.gmail.keys = true;
  w.sched.advance(20_000);
  const seen = [sees(w)];
  const places: Place[] = [{ at: HOME, since: 0, ours: true }];
  const did: string[] = [];
  const note = (): void => void (sees(w) !== seen.at(-1) && seen.push(sees(w)));
  const wait = (ms: number): void => {
    for (let at = 0; at < ms; at += 20) (w.sched.advance(20), note());
  };
  // (Gone to and left again before it is in, it is a step of theirs all the same.)
  const theirs = (address: string): void => void (w.gmail.address === address && address !== 'inbox' && (seen.push(address), places.push({ at: address, since: w.sched.now, ours: false })));
  /** A screen of ours. (One that was on show for a moment only is not come back to.) */
  const comesTo = (at: string, since: number): void => {
    const last = places.at(-1)!;
    if (last.ours && last.at === at) return;
    if (last.ours && since - last.since < PASS_MS) places.pop();
    places.push({ at, since, ours: true });
  };
  const goes = (address: string): void => (w.gmail.visit(address), theirs(address));
  /** The bundle that was to be clicked has a place in the panel. (One that was emptied has none, and nobody went anywhere: walk 255.) */
  let there = true;
  const moves: [number, string, () => void][] = [
    [3, 'bundle', () => { const key = BUNDLES[Math.floor(dice() * 3)]!; did[did.length - 1] += ` ${key} ${(there = pick(w, key))}`; }],
    [1, 'Home', () => void pick(w, HOME)],
    [1, 'inbox', () => goes('inbox')],
    [4, 'Enter', () => press(w, 'Enter')],
    [4, 'j', () => press(w, 'j')],
    [2, 'k', () => press(w, 'k')],
    [3, 'e', () => press(w, 'e')],
    [1, 'z', () => press(w, 'z')],
    [3, 'Escape', () => press(w, 'Escape')],
    [1, 'v', () => press(w, 'v')],
    [1, 'Sent', () => goes('sent')],
    [1, 'search', () => goes('search/from%3Asomeone')],
    [0.7, 'g a', () => (gmails(w, 'g'), gmails(w, 'a'), theirs('all'))],
    [1, 'r', () => (press(w, 'r'), wait(600), press(w, 'Escape'))],
  ];
  const all = moves.reduce((n, [often]) => n + often, 0);
  /**
   * Escape is pressed with an email up in Gmail's reader still that they have gone on from to a view of Gmail's own. The key is
   * about what they see: Gmail's Back button is pressed, and it is their last word. They have left that view by a step back
   * then, as by the browser's Back, and what they go to next is written over it (walk 131).
   */
  const turnsBack = (): boolean => !places.at(-1)!.ours && w.gmail.onShow === 'reader' && w.gmail.address === places.at(-1)!.at;
  for (let n = 0; n < keys; n++) {
    let roll = dice() * all;
    const [, name, does] = moves.find(([often]) => (roll -= often) < 0)!;
    did.push(name);
    const since = w.sched.now;
    const [turns, { step }] = [name === 'Escape' && turnsBack(), w.gmail];
    there = true;
    does();
    if (there && /bundle|Home/.test(name)) comesTo(bundleOf(w.app.core.view.key), since);
    note();
    if (turns && w.gmail.step < step && w.gmail.address === 'inbox') places.pop();
    wait([40, 300, 1200, 4000][Math.floor(dice() * 4)]!);
    did[did.length - 1] += ` -> ${sees(w)} [${w.gmail.step}]`;
  }
  wait(20_000);
  return { did, seen, places, w };
}

/** The tab's history, for a message. */
const steps = ({ gmail: { tab, history, step } }: AppWorld): string => history.map((h, i) => `${h.ours ? 'ours ' : ''}${tab.holds(i) ? 'a screen ' : ''}${h.hash}${i === step ? ' <' : ''}`).join(', ');

it.each((process.env.WALKS ?? '4 6 14 19 39 45 59 109 131 231 255').split(' ').map(Number))('walk %s', { timeout: 200_000 }, (seed) => {
  const { did, seen, places, w } = walk(seed, 80);
  // (On the way here Gmail may not show a view it was sent to, and they went there all the same. Where it does so again as Back
  // comes to that view, nobody can tell that press from a dead one: it shows them all now. Walks 19, 74 and 75.)
  w.gmail.quirks = { ...w.gmail.quirks, stalls: 0 };
  const wrong: string[] = [];
  const backs = [`${sees(w)} (${steps(w)})`];
  let was = sees(w);
  // (How far back in what was on show they are.)
  let at = seen.length - 1;
  while (w.gmail.step > 0 && backs.length < 70) {
    w.gmail.browserBack();
    w.sched.advance(4000);
    const now = sees(w);
    backs.push(`${now} [${w.gmail.step}]`);
    if (now === was) wrong.push(`Back ${backs.length - 1} changes nothing: ${now}`);
    const email = /thread-f:\d+/.exec(now)?.[0];
    if (email && !w.gmail.box.get(email)?.inbox) wrong.push(`Back ${backs.length - 1} leads to an email that was archived: ${now}`);
    let i = at;
    // (An email that was up there was closed since, and has no step: what comes up is the list it was over. Walk 231, where Gmail's inbox was gone to with an email still asked for.)
    while (i >= 0 && seen[i] !== now && (email || w.gmail.address === now || seen[i]!.split(' ')[0] !== now)) i--;
    if (i < 0) wrong.push(`Back ${backs.length - 1} leads to where they had not been before that: ${now}`);
    else at = i;
    was = now;
  }
  // Every place they went to comes up again, in order: but for those with no mail left, and for one after itself.
  const list = (s: string): string => bundleOf(s.split(' ')[0]!);
  const empty = (key: string): boolean => key.startsWith('label:') && w.app.core.rows(key).length === 0;
  const due = places.map((p) => list(p.at)).filter((p, i, all) => !empty(p) && p !== all[i + 1]);
  if (due.at(-1) === list(seen.at(-1)!)) due.pop();
  let from = 0;
  for (const p of [...due].reverse()) {
    const i = backs.findIndex((b, n) => n > from && list(b) === p);
    if (i < 0) {
      if (list(backs[from]!) !== p) wrong.push(`Back never leads to ${p} after ${from}`);
    } else from = i;
  }
  if (wrong.length) throw new Error(`${wrong.join('\n')}\n--- did\n${did.join('\n')}\n--- seen\n${seen.join(', ')}\n--- places\n${places.map((p) => p.at).join(', ')}\n--- backs\n${backs.join('\n')}`);
});
