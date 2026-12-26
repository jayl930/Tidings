/**
 * The first page of the inbox as Gmail kept it, on show again after the
 * further ones were read: what it says is as old as the moment it was left
 * (`asLeft`, inbox.ts). Random use (880, on several pages): new mail had
 * pushed a row to the second page, where it stood with a star. The read was
 * cut short back on the first page, and its answer had the row as it stood
 * there before, with none. The user's key that took the star off was called
 * done with that, and Gmail was never told.
 */
import { describe, expect, it } from 'vitest';
import type { PortEvent } from '../core/port';
import { DEFAULT_GROUPING } from '../core/bundles';
import { INBOX, type ThreadId } from '../core/types';
import { NO_QUIRKS } from '../fakepage/page';
import { TestPage } from '../fakepage/testPage';
import { pageStarted } from '../fakepage/world';
import { rng, Sched } from '../sim/sched';
import { mail } from '../sim/world';
import { GmailPort } from './gmailPort';

const t = (n: number): ThreadId => 'thread-f:' + n;
const box = [8, 7, 6, 5, 4, 3, 2, 1].map((n) => mail(t(n), []));

/** The inbox is read, and Gmail is at its second page: it was loaded with 9 in the inbox by then, 6 pushed down to it, and a star on 6. */
function atSecond() {
  const sched = new Sched();
  const gmail = new TestPage(sched, rng(1), { ...NO_QUIRKS, bySelf: 0 }, DEFAULT_GROUPING, 3);
  for (const f of box) gmail.box.set(f.id, f), gmail.order.push(f.id);
  const said: PortEvent[] = [];
  let stamp = 0;
  const engine = new GmailPort(gmail.env, (ev) => said.push(ev), () => ++stamp);
  gmail.start();
  engine.start();
  const until = (is: () => boolean): void => {
    for (let ms = 0; !is(); ms += 5) {
      if (ms > 60_000) throw new Error('it never came to that');
      sched.advance(5);
    }
  };
  engine.read(INBOX, ++stamp);
  until(() => gmail.address === 'inbox/p2');
  gmail.arrive(mail(t(9), []));
  gmail.elsewhere(t(6), { type: 'star', on: true });
  until(() => gmail.address === 'inbox/p3');
  const row = (n: number) => said.flatMap((ev) => ('rows' in ev ? ev.rows : [])).findLast((f) => f.id === t(n))!;
  expect(row(6).starred).toBe(true);
  return { sched, gmail, engine, until, row, answer: () => said.findLast((ev) => ev.type === 'rows' && ev.asked), end: () => (engine.stop(), gmail.dispose()) };
}

describe('the first page as Gmail kept it', () => {
  it('says nothing of mail that a further page has shown since: a read that is cut short there has that as it was last loaded', () => {
    const b = atSecond();
    b.until(() => b.gmail.onShow === 'home');
    b.sched.advance(30);
    b.engine.hurry();
    b.until(() => !!b.answer());
    expect([b.answer(), b.row(6).starred]).toMatchObject([{ complete: false }, true]);
    b.end();
  });

  it('is gone by again once it was loaded afresh', () => {
    const b = atSecond();
    // (Back as it was before Gmail comes to its first page again: 9 is out, and 6 stands there in the very row it had.)
    b.gmail.elsewhere(t(9), { type: 'archive' });
    b.gmail.elsewhere(t(6), { type: 'star', on: false });
    b.until(() => !!b.answer());
    expect(b.row(6).starred).toBe(false);
    b.end();
  });

  it('and the star the user takes off after that is one Gmail is told of', () => {
    const w = pageStarted(box, { page: 3, quirks: { bySelf: 0 } });
    w.runner.refresh();
    const until = (is: () => boolean): void => {
      for (let ms = 0; !is() && ms < 60_000; ms += 5) w.sched.advance(5);
      expect(is()).toBe(true);
    };
    until(() => w.gmail.address === 'inbox/p2');
    w.gmail.arrive(mail(t(9), []));
    w.gmail.elsewhere(t(6), { type: 'star', on: true });
    until(() => w.gmail.address === 'inbox/p3');
    const c = w.core.actOn([t(6)], { type: 'star', on: false })!;
    until(() => w.gmail.onShow === 'home');
    // They open an email just then, and the read ends where it is.
    w.core.open(t(4));
    until(() => c.state === 'done' || w.gmail.opened === t(4));
    w.core.close();
    w.sched.drain();
    expect([c.state, w.gmail.box.get(t(6))!.starred]).toEqual(['done', false]);
    w.dispose();
  });
});
