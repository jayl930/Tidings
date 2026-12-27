/**
 * What the page made for tests says nobody can know (`behind`): a change
 * made elsewhere, for as long as no row has shown it. The random run holds
 * our screen against Gmail's mailbox for every other conversation, so one
 * that is struck off that list too early makes a right screen look wrong.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GROUPING } from '../core/bundles';
import type { Facts } from '../core/types';
import { readerButton } from '../engine/dom';
import { press as pressed } from '../engine/press';
import { rng, Sched } from '../sim/sched';
import { mail } from '../sim/world';
import { gmailLongId, NO_QUIRKS } from './page';
import { TestPage } from './testPage';

const t = (n: number): string => 'thread-f:' + n;

function gmail(mails: readonly Facts[], seed: number) {
  const sched = new Sched();
  const page = new TestPage(sched, rng(seed), { ...NO_QUIRKS, bySelf: 0 }, DEFAULT_GROUPING);
  for (const f of mails) {
    page.box.set(f.id, f);
    page.order.push(f.id);
  }
  page.start();
  sched.drain();
  const press = (act: number): void => {
    const b = page.doc.querySelector(`div[role="main"] [act="${act}"]`)!;
    for (const type of ['mousedown', 'mouseup']) b.dispatchEvent(new (b.ownerDocument.defaultView!.MouseEvent)(type, { bubbles: true }));
  };
  return { page, sched, press };
}

describe('what nobody can know, on the page made for tests', () => {
  it('mail archived elsewhere after Refresh drew the rows and before "Loading…" went: its row still stands there, and says nothing of it', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const g = gmail([mail(t(3)), mail(t(2)), mail(t(1))], seed);
      g.page.arrive(mail(t(4)));
      g.press(20);
      while (!g.page.rowEl(t(4))) g.sched.advance(1);
      g.page.elsewhere(t(1), { type: 'archive' });
      g.sched.drain();
      expect(g.page.rowEl(t(1)), `seed ${seed}`).toBeTruthy();
      expect([...g.page.behind], `seed ${seed}`).toEqual([[t(1), false]]);
      // The next Refresh takes the row out: from then on it is known where the conversation is (and no more than that).
      g.press(20);
      g.sched.drain();
      expect(g.page.rowEl(t(1))).toBeUndefined();
      expect([...g.page.behind]).toEqual([[t(1), true]]);
    }
  });

  it('mail archived elsewhere while its email is up: back on the list its row is drawn as read, and says nothing of it', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const g = gmail([mail(t(3)), mail(t(2)), mail(t(1))], seed);
      g.page.visit('inbox/' + BigInt(2).toString(16).padStart(16, '0'));
      g.sched.drain();
      expect(g.page.box.get(t(2))!.unread, 'Gmail marked it read by itself').toBe(false);
      g.page.elsewhere(t(2), { type: 'archive' });
      g.page.visit('inbox');
      g.sched.drain();
      expect(g.page.rowEl(t(2))!.classList.contains('yO'), `seed ${seed}`).toBe(true);
      expect([...g.page.behind], `seed ${seed}`).toEqual([[t(2), false]]);
    }
  });

  it("mail it has read behind the inbox, and the user presses Undo of \"marked as unread\" for: that it is read is their doing from then on", () => {
    // (Random use, "22,paged,calm", "11,paged" and "313,paged,clicks": it was read already, so the press changed nothing, and was held to be no word on it.)
    for (let seed = 1; seed <= 20; seed++) {
      const g = gmail([mail(t(3)), mail(t(2)), mail(t(1), [], { inbox: false, unread: true })], seed);
      const theirs: string[] = [];
      g.page.knownUnread = () => true;
      g.page.self = (id, op) => void theirs.push(`${id} ${JSON.stringify(op)}`);
      const visit = (): void => {
        g.page.env.go('all/' + gmailLongId(t(1)), true);
        for (let ms = 0; ms < 2000 && g.page.box.get(t(1))!.unread; ms++) g.sched.advance(1);
        expect(g.page.box.get(t(1))!.unread, 'Gmail marked it read by itself').toBe(false);
        // (Sooner than that it does not take "Mark as unread".)
        g.sched.advance(60);
      };
      visit();
      pressed(readerButton(g.page.doc, 'unread')!);
      g.sched.advance(500);
      expect(g.page.box.get(t(1))!.unread).toBe(true);
      visit();
      expect(theirs, `seed ${seed}`).toEqual([]);
      g.page.byUser(() => g.page.doc.querySelector<HTMLElement>('.b8.UC.bAp #link_undo')!.click());
      expect(theirs, `seed ${seed}`).toEqual([`${t(1)} {"type":"read","on":true}`]);
      expect(g.page.box.get(t(1))!.unread).toBe(false);
    }
  });
});
