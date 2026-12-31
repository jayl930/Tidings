/**
 * Gmail's Filters settings (#settings/filters), read and driven by text,
 * the way a person sees it: each filter row says "Matches: …" and
 * "Do this: …" with an "edit" link; edit opens the search box with a
 * Continue button, then the actions with "Also apply filter to N matching
 * conversations." and an Update filter button. Gmail in English only for
 * now: other languages say so in the options page.
 */

import { DRAW_MS, WAIT_MS } from './protocol';

export interface FilterRow {
  el: HTMLElement;
  match: string;
  action: string;
  deletes: boolean;
}

/** Where Gmail lists its filters. */
export const FILTERS = 'settings/filters';

const MATCHES = /^\s*Matches:\s*/i;
const DO_THIS = /\s*Do this:\s*/i;

const visible = (el: Element) => (el as HTMLElement).offsetParent !== null || getComputedStyle(el).position === 'fixed';
const clean = (s: string) => s.replace(/[ \s]+/g, ' ').trim();

/** Elements whose own text is the given words, visible first. */
function byText(re: RegExp, root: ParentNode = document, sel = '[role="button"], [role="link"], button, a, span, div'): HTMLElement[] {
  const out: HTMLElement[] = [];
  for (const el of root.querySelectorAll<HTMLElement>(sel)) {
    if (el.children.length > 2) continue;
    if (re.test(clean(el.textContent ?? '')) && visible(el)) out.push(el);
  }
  // The innermost match is the one that takes the click.
  return out.filter((el) => !out.some((o) => o !== el && el.contains(o)));
}

export function press(el: HTMLElement) {
  for (const type of ['mousedown', 'mouseup', 'click'] as const) el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window }));
}

export async function waitFor<T>(get: () => T | null | undefined | false, ms = WAIT_MS): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const v = get();
    if (v) return v;
    if (Date.now() > end) throw new Error('Gmail did not answer.');
    await new Promise((r) => setTimeout(r, 100));
  }
}

/** The filter rows on the page now, in Gmail's order. */
export function rows(): FilterRow[] {
  const main = document.querySelector('[role="main"]') ?? document.body;
  const out: FilterRow[] = [];
  const seen = new Set<Element>();
  for (const td of main.querySelectorAll<HTMLElement>('td')) {
    const t = clean(td.textContent ?? '');
    if (!MATCHES.test(t) || !DO_THIS.test(t)) continue;
    // Innermost cell that holds both lines.
    if ([...td.querySelectorAll('td')].some((c) => MATCHES.test(clean(c.textContent ?? '')))) continue;
    const tr = td.closest('tr') ?? td;
    if (seen.has(tr)) continue;
    seen.add(tr);
    const [m, a = ''] = t.replace(MATCHES, '').split(DO_THIS);
    out.push({ el: tr as HTMLElement, match: m!.trim(), action: a.trim(), deletes: /\bDelete it\b/i.test(a) });
  }
  return out;
}

/** The filter list is on screen (or Gmail says there are none). */
function filtersShown(): boolean {
  if (!/^#settings\/filters/.test(location.hash)) return false;
  if (rows().length) return true;
  return byText(/^Create a new filter$/i).length > 0;
}

export async function openFilters(): Promise<void> {
  if (!/^#settings\/filters/.test(location.hash)) location.hash = '#' + FILTERS;
  await waitFor(filtersShown);
  // Let Gmail finish drawing every row.
  await new Promise((r) => setTimeout(r, DRAW_MS));
}

/**
 * Runs one filter on the mail already there. Returns the text of Gmail's
 * "Also apply filter to N matching conversations." line.
 */
export async function applyToExisting(row: HTMLElement): Promise<string> {
  const edit = byText(/^edit$/i, row)[0];
  if (!edit) throw new Error('Gmail shows no edit link for this filter.');
  press(edit);
  const cont = await waitFor(() => byText(/^Continue$/i)[0]);
  press(cont);
  const box = await waitFor(() => alsoApply());
  const text = clean(box.label);
  if (!box.input.checked) {
    press(box.input);
    if (!box.input.checked) box.input.click();
  }
  if (!box.input.checked) throw new Error('Gmail did not tick "Also apply filter".');
  const update = await waitFor(() => byText(/^Update filter$/i)[0]);
  press(update);
  // Gmail may ask to confirm a filter that matches many: say OK.
  const end = Date.now() + WAIT_MS;
  while (Date.now() < end) {
    // Only a confirm about saving; never one that deletes (Gmail's "Really delete this filter?").
    const box = [...document.querySelectorAll<HTMLElement>('[role="alertdialog"], [role="dialog"]')].find((d) => visible(d) && !/delete|remove|trash/i.test(d.textContent ?? ''));
    const ok = box && byText(/^OK$/i, box, '[role="button"], button')[0];
    if (ok) press(ok);
    if (!byText(/^Update filter$/i).length && filtersShown()) return text;
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('Gmail did not finish saving the filter.');
}

function alsoApply(): { input: HTMLInputElement; label: string } | null {
  for (const input of document.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')) {
    const label = clean(
      (input.id && document.querySelector(`label[for="${CSS.escape(input.id)}"]`)?.textContent) || input.closest('label')?.textContent || input.parentElement?.textContent || '',
    );
    if (/also apply filter/i.test(label) && visible(input)) return { input, label };
  }
  return null;
}

/** After a failure: close whatever filter box is still open. */
export async function closeDialogs() {
  for (let i = 0; i < 3; i++) {
    const cancel = byText(/^Cancel$/i)[0];
    if (cancel) press(cancel);
    else document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true }));
    await new Promise((r) => setTimeout(r, 200));
  }
}
