import { describe, expect, it } from 'vitest';
import { DEFAULT_GROUPING } from '../core/bundles';
import type { Facts } from '../core/types';
import { numbersIn } from '../engine/numbers';
import { rng, Sched } from '../sim/sched';
import { mail } from '../sim/world';
import { NUMBERS_MS } from './numbers';
import { NO_QUIRKS } from './page';
import { TestPage } from './testPage';

const t = (n: number): string => 'thread-f:' + n;

function gmail(mails: readonly Facts[]) {
  const sched = new Sched();
  const page = new TestPage(sched, rng(1), { ...NO_QUIRKS, bySelf: 0 }, DEFAULT_GROUPING);
  page.titles = true;
  for (const f of mails) {
    page.box.set(f.id, f);
    page.order.push(f.id);
  }
  page.start();
  sched.drain();
  page.numbers.start();
  const says = (): unknown => {
    const { inbox, labels } = numbersIn(page.doc);
    return [inbox, Object.fromEntries(labels), page.doc.title.split(' - ')[0]];
  };
  return { page, sched, says };
}

describe("the numbers in the menu of the page made for tests", () => {
  it('unread mail of the inbox, and of each label also what is archived, but nothing in Trash', () => {
    const g = gmail([mail(t(5), ['Work', 'Home/to do']), mail(t(4)), mail(t(3), ['Work'], { inbox: false }), mail(t(2), ['Work'], { inbox: false, trash: true }), mail(t(1), ['Bills'], { unread: false })]);
    expect(g.says()).toEqual([2, { Work: 2, 'Home/to do': 1, Bills: 0 }, 'Inbox (2)']);
  });

  it('what is changed elsewhere comes into them by itself, and late; the rows on show say nothing of it', () => {
    const g = gmail([mail(t(2), ['Work']), mail(t(1))]);
    g.page.elsewhere(t(2), { type: 'read', on: true });
    g.page.arrive(mail(t(3), ['Work']));
    g.page.arrive(mail(t(4), ['Work']));
    g.sched.advance(NUMBERS_MS - 1);
    expect(g.says()).toEqual([2, { Work: 1 }, 'Inbox (2)']);
    g.sched.advance(1);
    expect(g.says()).toEqual([3, { Work: 2 }, 'Inbox (3)']);
    expect(g.page.doc.querySelectorAll('div[role="main"] tr.zA')).toHaveLength(2);
  });

  it('what is done in this tab is in them at once, with what was changed elsewhere left out as before', () => {
    const g = gmail([mail(t(2), ['Work']), mail(t(1), ['Work'])]);
    g.page.elsewhere(t(1), { type: 'read', on: true });
    g.sched.advance(10_000);
    g.page.doc.querySelector<HTMLElement>('div[role="main"] tr.zA')!.click();
    g.sched.advance(3_000);
    expect(g.says()).toEqual([1, { Work: 1 }, 'Subject thread-f:2']);
  });
});
