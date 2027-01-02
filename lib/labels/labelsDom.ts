/**
 * Gmail's Labels settings (#settings/labels) and the menu of a label in Gmail's
 * list at the left, read and driven as a person does it (live 2026-12-31).
 *
 * - The settings: a row for each label with its own name, further in where it
 *   is inside another, and the links "edit" and "remove", known by what they
 *   do (act="ed", "lpe") and so in any language. Gmail draws the rows anew by
 *   itself after a change.
 * - New, edit and remove open the same kind of dialog. A name Gmail does not
 *   take leaves it open, and it says why.
 * - A colour is set from the label's line at the left only.
 */
import { press } from '../sort/filtersDom';
import { hexOf, leafOf, outerOf, pathsOf, within, type Label } from './protocol';

/** Where Gmail lists the labels. */
export const LABELS = 'settings/labels';

const DIALOG = 'div.uW2Fw-bHo[role="alertdialog"]';
const COLOR_WAIT_MS = 5_000;
const WAIT_MS = 15_000;
/** A tab hears of what was done in another one a while later. */
const KNOWN_MS = 4_000;

const clean = (s: string | null | undefined): string => (s ?? '').replace(/\s+/g, ' ').trim();
const visible = (el: Element): boolean => (el as HTMLElement).offsetParent !== null || getComputedStyle(el).position === 'fixed';
const seen = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document): T[] => [...root.querySelectorAll<T>(sel)].filter(visible);

/** What stopped it, in words for the user. */
export class Refused extends Error {}
const NO_ANSWER = 'Gmail did not answer. Try again.';
/** This tab does not have the label it was asked about: what labels it knows of says nothing. */
export class Behind extends Refused {}

/**
 * What `get` gives once there is anything. It looks whenever the page changes:
 * a tab that was out of sight for some minutes has its clock looked at once a
 * minute only.
 */
function until<T>(get: () => T | null | undefined | false, ms = WAIT_MS): Promise<T> {
  return new Promise((done, fail) => {
    const end = Date.now() + ms;
    const look = (): void => {
      let v: T | null | undefined | false;
      try {
        v = get();
      } catch (e) {
        return over(() => fail(e));
      }
      if (v) over(() => done(v));
      else if (Date.now() > end) over(() => fail(new Refused(NO_ANSWER)));
    };
    const over = (then: () => void): void => {
      seer.disconnect();
      clearInterval(clock);
      then();
    };
    const seer = new MutationObserver(look);
    seer.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
    const clock = setInterval(look, 100);
    look();
  });
}

/* ---------- the list ---------- */

interface Row {
  path: string;
  el: HTMLElement;
}

function rows(): Row[] {
  const its = seen('table.cf.alO tr').filter((tr) => tr.querySelector('.alP[act="lpe"]') && tr.querySelector('.alC'));
  const name = (tr: Element): HTMLElement => tr.querySelector<HTMLElement>('.alC')!;
  const paths = pathsOf(its.map((tr) => ({ name: clean(name(tr).textContent), indent: parseFloat(name(tr).closest<HTMLElement>('.Zsjd8d')?.style.marginLeft || '0') })));
  return its.map((el, i) => ({ el, path: paths[i]! }));
}

/** The line of each label in Gmail's list at the left. */
function lines(): Map<string, HTMLElement> {
  const out = new Map<string, HTMLElement>();
  for (const a of document.querySelectorAll('.TO a[href*="#label/"]')) {
    try {
      out.set(decodeURIComponent(a.getAttribute('href')!.split('#label/')[1]!.replace(/\+/g, ' ')), a.closest<HTMLElement>('.TO')!);
    } catch {
      /* an address that says no name */
    }
  }
  return out;
}

/** The colour stands on the button of the line's menu, or on the sign beside the name. */
function colorOn(line: HTMLElement): string | null {
  for (const el of line.querySelectorAll<HTMLElement>('.pM, .p6, .qj')) {
    const c = hexOf(el.style.backgroundColor) ?? hexOf(el.style.borderTopColor) ?? hexOf(el.style.color);
    if (c) return c;
  }
  return null;
}

/** The settings are on screen. (The user may have gone somewhere else: that no label is in sight then says nothing.) */
const onShow = (): boolean => seen('button.alZ').length > 0;

/** Null: they are not in sight. */
export function labels(): Label[] | null {
  if (!onShow()) return null;
  const at = lines();
  return rows().map(({ path }) => ({ path, color: at.has(path) ? colorOn(at.get(path)!) : null, listed: !!at.get(path)?.querySelector('.pM') }));
}

/** The labels are on screen, all of them. */
export async function openLabels(): Promise<void> {
  // (A new message that is open has its own word behind the address, and may close where that is gone.)
  if (!location.hash.startsWith('#' + LABELS)) location.hash = '#' + LABELS;
  await until(onShow);
  // Gmail may still be drawing them: they are all there once their number stays.
  for (let was = -1; was !== rows().length; ) {
    was = rows().length;
    await new Promise((r) => setTimeout(r, 200));
  }
  if (!onShow()) throw new Refused(NO_ANSWER);
}

const rowOf = (path: string): Promise<HTMLElement> =>
  until(() => rows().find((r) => r.path === path)?.el, KNOWN_MS).catch(() => {
    throw onShow() ? new Behind(`The open Gmail tab does not have the label “${path}”. Reload that tab and try again.`) : new Refused(NO_ANSWER);
  });

/* ---------- the dialogs ---------- */

const dialogUp = (): HTMLElement | undefined => seen(DIALOG)[0];
const button = (box: HTMLElement, does: 'ok' | 'cancel'): HTMLButtonElement | null => box.querySelector(`[data-mdc-dialog-action="${does}"]`);
/** The button that does it, once it can be pressed, in the dialog that is still up. */
const okOf = (box: HTMLElement): Promise<HTMLButtonElement> =>
  until(() => {
    const ok = dialogUp() === box && button(box, 'ok');
    return ok && !ok.disabled && ok;
  });

/** Gmail has done it: its dialog is closed. True: the settings show it, too. */
const isSeen = (done: (paths: string[]) => boolean): Promise<boolean> => until(() => !onShow() || done(rows().map((r) => r.path))).then(onShow, () => false);

function type(field: HTMLInputElement, text: string): void {
  field.focus();
  field.select();
  // As typed: Gmail's page is told of it by the browser.
  if (document.execCommand('insertText', false, text) && field.value === text) return;
  // (Past what a page may have put in the way of `value`: it is to notice.)
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, text);
  for (const kind of ['input', 'change']) field.dispatchEvent(new Event(kind, { bubbles: true }));
}

/** In the dialog that is up: the label is to be inside `outer`, or in none (''). `old`: the label as it was, which cannot be inside itself. */
async function putInside(box: HTMLElement, outer: string, old: string | null): Promise<void> {
  const tick = box.querySelector<HTMLInputElement>('input[type="checkbox"]');
  if (!tick) throw new Refused('Gmail does not say where this label goes.');
  if (tick.checked !== !!outer) press(tick);
  if (tick.checked !== !!outer) throw new Refused('Gmail does not let this label move.');
  if (!outer) return;
  const list = await until(() => seen('[role="combobox"]', box)[0]);
  press(list);
  const all = await until(() => {
    const its = seen('ul[role="listbox"] li[role="option"]').filter((li) => li.getAttribute('aria-disabled') !== 'true');
    return its.length > 0 && its;
  });
  // An entry says the last part of its name only. Where several say the same, their order tells them apart, as long as they are all there.
  const name = leafOf(outer);
  const same = all.filter((li) => clean(li.textContent) === name);
  const there = rows().map((r) => r.path).filter((p) => leafOf(p) === name);
  const may = there.length === same.length ? there : there.filter((p) => old === null || !within(p, old));
  const pick = may.length === same.length ? same[may.indexOf(outer)] : undefined;
  if (!pick) throw new Refused(`Gmail does not offer “${outer}” to put it in.`);
  press(pick);
  await until(() => clean(list.textContent).includes(name));
}

/** What Gmail says of a name it does not take. */
function complaint(box: HTMLElement): string | null {
  const field = box.querySelector('input[type="text"]');
  if (field?.getAttribute('aria-invalid') !== 'true') return null;
  const by = (field.getAttribute('aria-labelledby') ?? '').split(' ').map((id) => id && document.getElementById(id)?.textContent).join(' ');
  return clean(field.closest('label')?.textContent) || clean(by) || 'Gmail does not take this name.';
}

/** The label `from`, or a new one, is `path` from now on. False: it is, but the settings do not show it. */
export async function save(from: string | null, path: string): Promise<boolean> {
  const row = from === null ? null : await rowOf(from);
  if (from === path) return true;
  if (outerOf(path)) await rowOf(outerOf(path));
  press(row ? row.querySelector<HTMLElement>('.alP[act="ed"]')! : seen('button.alZ')[0]!);
  const box = await until(dialogUp);
  const field = await until(() => seen<HTMLInputElement>('input[type="text"]', box)[0]);
  if (from === null || outerOf(from) !== outerOf(path)) await putInside(box, outerOf(path), from);
  if (field.value !== leafOf(path)) type(field, leafOf(path));
  press(await okOf(box));
  await until(() => {
    const why = visible(box) && box.isConnected ? complaint(box) : null;
    if (why) throw new Refused(why);
    return dialogUp() !== box;
  });
  return isSeen((now) => now.includes(path) && (from === null || !now.includes(from)));
}

/** What is shown is this path, each name in it whole or with "…" for some of it. */
function isShort(shown: string, path: string): boolean {
  const names = path.split('/');
  const its = shown.split('/');
  return its.length === names.length && its.every((s, i) => {
    const name = names[i]!;
    const [head, tail, more] = s.split('…');
    return s === name || (more === undefined && tail !== undefined && !!head && name.length > s.length && name.startsWith(head) && name.endsWith(tail));
  });
}

/**
 * Gmail's question names these labels and no other. One it names by its whole
 * path, which it shows shortened where it is long and has whole in the title.
 * Several stand in a list, each by its own name and as far in as it is inside
 * the first. A long name is shortened there too, with no title: what is left of
 * it has to fit.
 */
function asksOf(box: HTMLElement, all: readonly string[]): boolean {
  const list = [...box.querySelectorAll('li.OpuOab')];
  const its = list.length
    ? pathsOf(list.map((li) => li.querySelector<HTMLElement>('.ajP')).map((x) => ({ name: clean(x?.textContent), indent: parseFloat(x?.style.marginLeft || '0') })))
    : [...box.querySelectorAll('b span[title]')].map((x) => clean(x.getAttribute('title')));
  const from = list.length && outerOf(all[0]!) ? outerOf(all[0]!).length + 1 : 0;
  return its.length === all.length && its.every((p, i) => (list.length ? isShort(p, all[i]!.slice(from)) : p === all[i]!));
}

/** The first of `all` goes, and Gmail takes the others, those inside it, with it. Never any that the user was not told of. False: as with `save`. */
export async function remove(all: readonly string[]): Promise<boolean> {
  const top = all[0]!;
  await rowOf(top);
  const there = rows().map((r) => r.path).filter((p) => within(p, top));
  if (there.length !== all.length || there.some((p) => !all.includes(p))) throw new Refused('Your labels changed in Gmail meanwhile. Nothing was deleted.');
  press((await rowOf(top)).querySelector<HTMLElement>('.alP[act="lpe"]')!);
  const box = await until(dialogUp);
  if (!asksOf(box, there)) throw new Refused('Gmail asked about something else. Nothing was deleted.');
  press(await okOf(box));
  await until(() => dialogUp() !== box);
  return isSeen((now) => !now.some((p) => within(p, top)));
}

/* ---------- the colour ---------- */

const point = (el: Element, ...types: string[]): void => {
  for (const kind of types) el.dispatchEvent(new MouseEvent(kind, { bubbles: true, cancelable: true, view: window }));
};

/** From the label's menu at the left. (A label that is new has its line there a moment later.) */
export async function paint(path: string, color: string | null): Promise<void> {
  const cannot = () => new Refused('The color could not be set in Gmail.');
  const line = await until(() => lines().get(path)?.querySelector('.pM') && lines().get(path)!, COLOR_WAIT_MS).catch(() => {
    throw new Refused("The color was not set: Gmail does not show this label in its list.");
  });
  if (colorOn(line) === color) return;
  press(line.querySelector<HTMLElement>('.pM')!);
  // (By what they are and where they stand, for their words are in the user's language. This is the only entry that opens a menu.)
  const entry = await until(() => seen('[role="menu"] [role="menuitem"][aria-haspopup="true"]')[0], COLOR_WAIT_MS).catch(() => {
    throw cannot();
  });
  point(entry, 'mouseover', 'mouseenter', 'mousemove');
  const cells = await until(() => {
    const its = seen('table[role="grid"] td[role="gridcell"]');
    return its.length > 0 && its;
  }, COLOR_WAIT_MS).catch(() => {
    throw cannot();
  });
  // (Under the colours stand one for a colour of the user's own, and last the one that takes the colour off.)
  const under = seen('[role="menuitem"]', cells[0]!.closest('.J-M')!);
  const pick =
    color === null
      ? under.length > 1 && under.at(-1)
      : cells.map((c) => c.querySelector<HTMLElement>('div[style*="background"]') ?? c).find((c) => hexOf(c.style.backgroundColor) === color);
  if (!pick) throw cannot();
  point(pick, 'mouseover', 'mouseenter', 'mousemove');
  press(pick);
  await until(() => {
    const now = lines().get(path);
    if (now && colorOn(now) === color) return true;
    onlyThis(dialogUp());
    return false;
  }, COLOR_WAIT_MS).catch(() => {
    throw cannot();
  });
}

const answered = new WeakSet<HTMLElement>();
/** With others inside it Gmail asks which of them are meant: this one. */
function onlyThis(box: HTMLElement | undefined): void {
  if (!box || answered.has(box)) return;
  const choices = [...box.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
  const ok = button(box, 'ok');
  if (choices.length !== 2 || !ok) return;
  answered.add(box);
  if (!choices[0]!.checked) press(choices[0]!);
  press(ok);
}

/** After a failure: what is still open closes, with nothing done. */
export async function closeAll(): Promise<void> {
  for (let i = 0; i < 4; i++) {
    const box = dialogUp();
    if (!box && !seen('[role="menu"]').length) return;
    const cancel = box && button(box, 'cancel');
    if (cancel) press(cancel);
    else (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true }));
    await new Promise((r) => setTimeout(r, 200));
  }
}
