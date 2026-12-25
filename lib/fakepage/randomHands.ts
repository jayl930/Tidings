/**
 * Random use of Gmail's own controls, next to ours (random.test.ts): now and
 * then the user presses a button of the toolbar over the email, picks
 * something in one of Gmail's menus, types one of its keys, clicks the star
 * or the x of a label at the subject, or a row's own button in a view of
 * Gmail's beside our panel; and now and then they click the Undo in Gmail's
 * notice. What has to be true then is with the other rules of a run
 * (lib/sim/randomRun.ts): z is about the newest change, whoever made it, and
 * at rest our list is Gmail's mailbox.
 */
import { isList, mainView, readRows, systemNames } from '../engine/dom';
import { menuItem, readersButton } from './hands';
import type { TestPage } from './testPage';
import type { PageWorld } from './world';

/** How often the user did each of these, in all the runs so far. */
export const byOwnHand: Record<string, number> = {};

type Dice = () => number;

/** The user's mouse and keys: what a test presses with (random.test.ts). */
export interface Fingers {
  mouse(page: TestPage, el: Element): void;
  key(page: TestPage, name: string): void;
}

/** What can be pressed over the email: a button or a key, and what is picked in the menu it opens, if it opens one. */
const OVER: { name: string; button?: string; key?: string; item?: string[] }[] = [
  { name: 'Archive', button: '7' },
  { name: 'Archive', button: '7' },
  { name: 'Delete', button: '10' },
  { name: 'Mark as unread', button: '2' },
  { name: 'Report spam', button: '9' },
  { name: 'Report spam', key: '!' },
  { name: 'Mute', key: 'm' },
  { name: 'Mute', button: 'More', item: ['Mute'] },
  { name: 'Snooze', button: '290', item: ['Later today', 'Tomorrow'] },
  { name: 'Snooze', key: 'b', item: ['Tomorrow'] },
  { name: 'Move to', button: 'Move to', item: ['A', 'B', 'Spam', 'Trash'] },
  { name: 'Move to', key: 'v', item: ['A', 'Trash'] },
];

const one = <T>(xs: readonly T[], dice: Dice): T => xs[Math.floor(dice() * xs.length)]!;
const did = (name: string, more = ''): string => {
  byOwnHand[name] = (byOwnHand[name] ?? 0) + 1;
  return `the user, with Gmail's own: ${name}${more}`;
};

/** The user's own hand on Gmail, once. `up`: Gmail's reader is on screen for them, with the email our screen is on. Says what they did. */
export function ownHand(w: PageWorld, up: boolean, dice: Dice, pass: (ms: number) => void, { mouse, key }: Fingers): string | undefined {
  const page = w.gmail as TestPage;
  const { doc } = page;
  const undo = doc.querySelector<HTMLElement>('.b8.UC.bAp #link_undo');
  if (undo && dice() < 0.3) {
    mouse(page, undo);
    return did('Undo');
  }
  if (!w.engine.atHome()) {
    const view = mainView(doc);
    const rows = view && isList(view) ? readRows(view, systemNames(doc)) : [];
    if (!rows.length) return undefined;
    const row = one(rows, dice);
    const [name, cls] = one([['Archive', '.brq'], ['Delete', '.bru'], ['Mark as read or unread', '.brr, .SHFPQe']] as const, dice);
    mouse(page, row.el.querySelector(`li:is(${cls})`)!);
    return did(`${name}, on a row`, ` of ${row.id}`);
  }
  if (!up) return undefined;
  const id = page.opened;
  const roll = dice();
  if (roll < 0.1) {
    const star = doc.querySelector('.adn [data-star]');
    if (!star) return undefined;
    mouse(page, star);
    return did('the star', ` of ${id}`);
  }
  if (roll < 0.2) {
    const chips = [...doc.querySelectorAll('.ha .hN')].map((name) => name.closest('.ahR')?.querySelector('.hO')).filter((x) => !!x);
    if (!chips.length) return undefined;
    mouse(page, one(chips, dice)!);
    return did('the x of a label', ` of ${id}`);
  }
  const what = one(OVER, dice);
  if (what.key) key(page, what.key);
  else {
    const button = readersButton(page, what.button!);
    if (!button) return undefined;
    mouse(page, button);
  }
  const from = `${what.name}${what.key ? ', with its key' : ''}`;
  if (!what.item) return did(from, ` on ${id}`);
  const words = one(what.item, dice);
  pass(one([60, 60, 300, 1200], dice));
  const item = menuItem(page, words);
  // (Its keys may be turned off, and Gmail may have gone somewhere else.)
  if (!item) return did(`${what.name}, and no menu`);
  if (dice() < 0.2) {
    key(page, 'Escape');
    return did(`${what.name}, closed again`);
  }
  mouse(page, item);
  return did(from, ` ${words} on ${id}`);
}
