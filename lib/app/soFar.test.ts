/**
 * What a tab says of how much there is before it has read all of the inbox:
 * the count over our list, and the numbers beside the bundles. At no moment
 * does the user see a number that is not so (lib/core/inboxCount.ts).
 */
import { afterEach, describe, expect, it } from 'vitest';
import { BAR } from '../engine/bar';
import { INBOX, labelView, type Facts, type ViewKey } from '../core/types';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';

const t = (n: number): string => 'thread-f:' + n;
const m = (n: number, labels: string[] = []): Facts => mail(t(n), labels, { unread: n % 2 === 0 });
/** Eight, on pages of three: two of Work on the first, one more on the second. */
const MAILS = [m(8, ['Work']), m(7), m(6, ['Work']), m(5), m(4, ['Work']), m(3), m(2), m(1)];

const worlds: AppWorld[] = [];
afterEach(() => worlds.splice(0).forEach((w) => w.dispose()));

/** The count over our list. Null: none is to be seen. */
const count = (w: AppWorld): string | null => {
  const place = w.gmail.doc.querySelector<HTMLElement>(`.${BAR} .ar5`);
  return !place || place.style.visibility === 'hidden' ? null : place.textContent!.trim();
};
const words = (w: AppWorld): string | null => w.gmail.doc.getElementById('tidings-panel')?.shadowRoot?.querySelector('.coverage')?.textContent ?? null;

/** A tab with the screen `key` up. `says`: what stood there, each thing as it came. */
function tab(key: ViewKey, o: AppWorldOptions = {}, says: (w: AppWorld) => string | null = count, mails = MAILS): { w: AppWorld; seen: (string | null)[] } {
  const w = appWorld(mails, { page: 3, ...o, quirks: { bySelf: 0, ...o.quirks } });
  worlds.push(w);
  if (key !== INBOX) w.app.core.show(key);
  const seen: (string | null)[] = [];
  w.sched.onMoment = () => void (says(w) !== seen.at(-1) && seen.push(says(w)));
  return { w, seen };
}

describe('the count over our list, while not all of the inbox was read', () => {
  it("is Gmail's own of the whole inbox from the first page on, and stays it as the other pages come", () => {
    const { w, seen } = tab(INBOX);
    w.sched.advance(20_000);
    expect(seen).toEqual([null, '1–3 of 8', '1–6 of 8', '1–8 of 8']);
  });

  it("is there as soon as Gmail's own is, which comes a moment after its rows", () => {
    const { w } = tab(INBOX);
    const page = w.gmail as unknown as { build(n: number): { el: HTMLElement }; touch(el: Element): void };
    const build = page.build.bind(page);
    let place: HTMLElement | null = null;
    let theirs: ChildNode[] = [];
    page.build = (n) => {
      const v = build(n);
      place = v.el.querySelector<HTMLElement>('span.Dj')!;
      theirs = [...place.childNodes];
      place.replaceChildren();
      page.build = build;
      return v;
    };
    while (!w.gmail.doc.querySelector(`.${BAR} .ar5`)) w.sched.advance(5);
    expect(count(w)).toBeNull();
    place!.replaceChildren(...theirs);
    page.touch(place!);
    w.sched.advance(5);
    expect(count(w)).toBe('1–3 of 8');
  });

  it('goes with the mail the user archives meanwhile, by one each, and is right at the end', () => {
    const { w, seen } = tab(INBOX);
    while (count(w) === null) w.sched.advance(20);
    w.app.core.actOn([t(7)], { type: 'archive' });
    w.sched.advance(20_000);
    expect(new Set(seen.slice(2).map((x) => x!.replace(/.* /, '')))).toEqual(new Set(['7']));
    expect(seen.at(-1)).toBe('1–7 of 7');
  });

  it('is not there over a bundle nobody can say the number of, until all is read', () => {
    const { w, seen } = tab(labelView('Work'));
    w.sched.advance(20_000);
    expect(seen).toEqual([null, '1–3 of 3']);
  });

  it('over a bundle is of as many as the panel says, where that has the note of the last time', () => {
    const before = tab(INBOX);
    before.w.sched.advance(20_000);
    const { w, seen } = tab(labelView('Work'), { beside: before.w });
    w.sched.advance(20_000);
    expect(seen).toEqual([null, '1–2 of 3', '1–3 of 3']);
  });
});

describe('the numbers in the panel, while an inbox nobody has noted is read', () => {
  it('are said to be of a part of it, with nothing to be done about it, until all is read', () => {
    const { w, seen } = tab(INBOX, {}, words);
    w.sched.advance(20_000);
    expect(seen).toEqual([null, 'Counting 3 of 8 inbox emails.', 'Counting 6 of 8 inbox emails.', null]);
  });

  it('and the header says how much of the inbox is new only once that is known', () => {
    const { w, seen } = tab(INBOX, {}, (x) => x.gmail.doc.querySelector('.tidings-head')?.shadowRoot?.querySelector('section')?.textContent ?? null);
    w.sched.advance(20_000);
    expect(seen).toEqual([null, 'Inbox', 'Inbox4 new']);
  });

  it('are not where there is a note: they are those of the last time. Nor are they said to be while that is being fetched', () => {
    const before = tab(INBOX);
    before.w.sched.advance(20_000);
    for (const keptDelay of [undefined, 900]) {
      const { w, seen } = tab(INBOX, { beside: before.w, keptDelay }, words);
      const rows: number[] = [];
      while (!w.app.core.remembers && !w.app.core.readThrough) (w.sched.advance(5), rows.push(w.app.core.rows(INBOX).length));
      // (The rows are there before the note.)
      if (keptDelay) expect(rows.some((n) => n > 0)).toBe(true);
      w.sched.advance(20_000);
      expect(seen).toEqual([null]);
    }
  });
});
