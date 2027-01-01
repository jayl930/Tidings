/**
 * Gmail's search goes by what its server knows, and finds mail "in the inbox" that
 * was archived a moment ago (`oldFound`). It is not to come back into our list by
 * that: not by the search for a bundle before the inbox was read through, and not by
 * that for its older mail. (Seed "3405,paged" of random.test.ts.)
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { Facts } from '../core/types';
import { appWorld, type AppWorld } from '../fakepage/world';
import { HOST_ID, PANEL_ID } from '../engine/column';
import { KEY } from '../widgets/panel';
import { mail } from '../sim/world';

const t = (n: number): string => 'thread-f:' + n;
let w: AppWorld;
afterEach(() => w.dispose());
const until = (so: () => boolean, step = 10, most = 120_000): void => {
  const from = w.sched.now;
  while (!so()) {
    if (w.sched.now - from > most) throw new Error('that never came to be');
    w.sched.advance(step);
  }
};
const press = (key: string): void => {
  const { doc } = w.gmail;
  for (const type of ['keydown', 'keyup']) (doc.activeElement ?? doc.body).dispatchEvent(new doc.defaultView!.KeyboardEvent(type, { key, bubbles: true, cancelable: true }) as unknown as Event);
};
const click = (key: string): void => {
  const row = [...w.gmail.doc.getElementById(PANEL_ID)!.shadowRoot!.querySelectorAll(`[${KEY}]`)].find((r) => r.getAttribute(KEY) === key)!;
  row.dispatchEvent(new w.gmail.doc.defaultView!.MouseEvent('click', { bubbles: true, cancelable: true }) as unknown as Event);
};
const drawn = (id: string): boolean => !!w.gmail.doc.getElementById(HOST_ID)?.innerHTML.includes(id);
/** From when to when (ms after now) our list has the mail that Gmail does not have in its inbox. */
const back = (id: string, ms: number): string => {
  const spans: string[] = [];
  let since: number | null = null;
  for (let at = 0; at <= ms; at += 20) {
    const wrong = drawn(id) && w.app.core.rows().includes(id) && !w.gmail.box.get(id)!.inbox;
    if (wrong && since === null) since = at;
    if (!wrong && since !== null) spans.push(`${since}-${at}`), (since = null);
    w.sched.advance(20);
  }
  if (since !== null) spans.push(`${since}-the end`);
  return spans.join(', ') || 'never';
};

describe('mail archived a moment ago', () => {
  it('stays away: the last known mail of a bundle, read and archived before the inbox is read through', () => {
    // (Five rows to a page; no going on to the next bundle, as the user can set it.)
    const mails: Facts[] = [mail(t(900), ['B']), ...Array.from({ length: 40 }, (_, i) => mail(t(800 - i), []))];
    w = appWorld(mails, { page: 5, quirks: { bySelf: 0, oldFound: 1 }, prefs: { autoAdvance: false } });
    until(() => w.app.core.rows('label:B').length === 1 && !!w.gmail.doc.getElementById(PANEL_ID)?.shadowRoot?.querySelector(`[${KEY}="label:B"]`));
    click('label:B');
    until(() => drawn(t(900)));
    press('Enter');
    until(() => w.app.engine.showing() === t(900));
    w.sched.advance(1000);
    press('e');
    until(() => !w.gmail.box.get(t(900))!.inbox, 1);
    expect(back(t(900), 60_000)).toBe('never');
  });

  it('stays away: a long inbox, and the next bundle it was in too', () => {
    // 700 in the inbox: the newest 500 are read, and never the rest. One mail has two labels.
    const mails: Facts[] = Array.from({ length: 700 }, (_, i) => mail(t(9000 - i), i === 3 ? ['Work', 'Club'] : i % 20 === 0 ? ['Work'] : i % 20 === 1 ? ['Club'] : []));
    w = appWorld(mails, { page: 100, quirks: { bySelf: 0, oldFound: 1 } });
    until(() => w.app.core.readThrough && w.app.runner.idle());
    click('label:Work');
    until(() => w.app.runner.idle());
    w.sched.advance(3000);
    w.app.core.actOn([t(8997)], { type: 'archive' });
    until(() => !w.gmail.box.get(t(8997))!.inbox, 1);
    w.sched.advance(1000);
    click('label:Club');
    expect(back(t(8997), 60_000)).toBe('never');
  });
});
