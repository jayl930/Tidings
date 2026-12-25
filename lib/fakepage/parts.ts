/**
 * An inbox that Gmail splits, for the stand-in page (page.ts): into tabs by
 * category, or into sections under one another. Off by default: a scene
 * says which (`FakePage.divided`), before the page starts.
 *
 * Known from the structure in use, tried on real Gmail (2026-12-20) with
 * tabs, with Important first and with Unread first:
 * - With tabs there is a [role="tablist"] in Gmail's view. '#inbox' is the
 *   tab Primary, with its own count; another tab is '#category/social'. Mail
 *   of a category that is no tab of the inbox stands under such an address
 *   too, also what is not in the inbox.
 * - With sections '#inbox' is one view with several lists (div.ae4), each
 *   with its first rows and a count of its own ("1-3 of 3", "1-10 of 147").
 * - The search in:inbox has all of it, newest first, in pages
 *   ('#search/in%3Ainbox/p2'), whatever the kind of inbox.
 * - The unread number at Gmail's entry for the inbox, and so in the tab's
 *   title, is that of Primary alone.
 *
 * Not looked up, and made up here: the rest of the markup of the tabs and of
 * a section's heading, where in the section its count stands, that the
 * toolbar has no count of its own with sections, what an empty section says,
 * and that a tab other than Primary is a view of its own.
 */
import type { Facts, ThreadId } from '../core/types';

/** How the inbox is split. 'important', 'unread' and 'starred': such mail first, everything else in a section below. */
export type Parts = 'tabs' | 'important' | 'unread' | 'starred';

const TABS: [name: string, hash: string][] = [
  ['Primary', 'inbox'],
  ['Promotions', 'category/promotions'],
  ['Social', 'category/social'],
  ['Updates', 'category/updates'],
  ['Forums', 'category/forums'],
];

/** Which category an address shows, by the name Gmail's menu has for it. Null: it is no tab's. */
export const categoryAt = (hash: string): string | null => (hash.startsWith('category/') ? (TABS.find(([, h]) => h === hash)?.[0] ?? null) : null);

/** A list gets its tabs, over its rows. `at`: the address it is of. */
export function addTabs(el: HTMLElement, at: string): void {
  const tabs = el.ownerDocument.createElement('div');
  tabs.className = 'fake-tabs';
  tabs.setAttribute('role', 'tablist');
  tabs.innerHTML = TABS.map(([name, hash]) => `<div role="tab" aria-selected="${hash === at}" aria-label="${name}">${name}</div>`).join('');
  el.querySelector('.Nr')!.before(tabs);
}

/** Which rows stand in the first section. */
const FIRST: Record<Exclude<Parts, 'tabs'>, (f: Facts) => boolean> = {
  important: (f) => !!f.important,
  unread: (f) => f.unread,
  starred: (f) => f.starred,
};
const NAME: Record<Exclude<Parts, 'tabs'>, string> = { important: 'Important', unread: 'Unread', starred: 'Starred' };

/** The mail of the inbox cut into its sections, each in the inbox's order. */
export const cutBy = (parts: Exclude<Parts, 'tabs'>, all: readonly Facts[]): Facts[][] => [all.filter(FIRST[parts]), all.filter((f) => !FIRST[parts](f))];

/**
 * The page draws the rows of an inbox in one list. For one with sections
 * they are brought together before that (`gather`) and stand in their
 * sections after it (`spread`): the very same rows.
 */
export function gather(el: HTMLElement, order: readonly ThreadId[], trs: ReadonlyMap<ThreadId, HTMLElement>): void {
  const [first, ...more] = [...el.querySelectorAll<HTMLElement>('.ae4')];
  for (const head of el.querySelectorAll('.fake-section')) head.remove();
  let body = first!.querySelector('table.F tbody');
  if (order.length && !body) {
    first!.querySelector('.rows')!.innerHTML = '<table class="F cf zt" role="grid"><tbody></tbody></table>';
    body = first!.querySelector('table.F tbody');
  }
  for (const id of order) body!.append(trs.get(id)!);
  for (const section of more) section.remove();
}

/** `sizes`: how many conversations each section has in all, for its count. */
export function spread(el: HTMLElement, parts: Exclude<Parts, 'tabs'>, rows: readonly Facts[], trs: ReadonlyMap<ThreadId, HTMLElement>, sizes: readonly number[]): void {
  const first = el.querySelector<HTMLElement>('.ae4')!;
  const second = el.ownerDocument.createElement('div');
  second.className = first.className;
  second.innerHTML = '<div class="Cp"><div class="rows"></div></div>';
  first.after(second);
  cutBy(parts, rows).forEach((some, i) => {
    const section = [first, second][i]!;
    const place = section.querySelector('.rows')!;
    if (!some.length) place.innerHTML = `<table class="cf TB"><tbody><tr class="TD"><td class="TC">${i ? 'Nothing else' : `No ${NAME[parts].toLowerCase()} mail`}</td></tr></tbody></table>`;
    else {
      if (i) place.innerHTML = '<table class="F cf zt" role="grid"><tbody></tbody></table>';
      for (const f of some) place.querySelector('tbody')!.append(trs.get(f.id)!);
    }
    const count = some.length ? `<span><span class="ts">1</span>–<span class="ts">${some.length}</span></span> of <span class="ts">${sizes[i]!.toLocaleString('en-US')}</span>` : '';
    section.querySelector('.Cp')!.insertAdjacentHTML('beforebegin', `<div class="fake-section"><h3>${i ? 'Everything else' : NAME[parts]}</h3><span class="Dj">${count}</span></div>`);
  });
}
