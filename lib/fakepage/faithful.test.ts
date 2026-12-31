/**
 * Where the page made for tests once did what no Gmail and no browser does,
 * and a random user (random.test.ts) took it for a fault of ours. Each is
 * told here in a few steps, so that it stays put right.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_GROUPING } from '../core/bundles';
import { INBOX, type Facts, type Op, type ThreadId } from '../core/types';
import { rng, Sched } from '../sim/sched';
import { mail } from '../sim/world';
import { gmailLongId, NO_QUIRKS } from './page';
import { TestPage } from './testPage';

const t = (n: number): ThreadId => 'thread-f:' + n;
const SEEDS = [1, 2, 3, 4, 5, 6];
let page: TestPage;
let sched: Sched;
afterEach(() => page.dispose());

function gmail(mails: readonly Facts[], seed = 1, pageSize = 0): void {
  sched = new Sched();
  page = new TestPage(sched, rng(seed), { ...NO_QUIRKS, bySelf: 0 }, DEFAULT_GROUPING, pageSize);
  for (const f of mails) {
    page.box.set(f.id, f);
    page.order.push(f.id);
  }
  page.start();
  sched.drain();
}
const until = (so: () => boolean): void => {
  for (let ms = 0; !so(); ms++) {
    if (ms > 20_000) throw new Error('it did not come');
    sched.advance(1);
  }
};
const main = (): Element => page.doc.querySelector('div[role="main"]')!;
function press(el: Element | null): void {
  const { MouseEvent } = page.doc.defaultView!;
  page.byUser(() => {
    for (const type of ['mousedown', 'mouseup', 'click']) el!.dispatchEvent(new MouseEvent(type, { bubbles: true }));
  });
}

describe("the browser's Forward", () => {
  it('on the last step of the tab does nothing: the email Gmail was sent to behind the inbox stays behind it', () => {
    gmail([mail(t(2)), mail(t(1), [], { inbox: false })]);
    page.env.go('all/' + gmailLongId(t(1)), true);
    page.browserForward();
    until(() => page.visited === t(1));
    expect(page.opened).toBeNull();
  });

  it('to the step of an email brings it up as the one that is read', () => {
    gmail([mail(t(2)), mail(t(1), [], { inbox: false })]);
    page.env.go('all/' + gmailLongId(t(1)), true);
    until(() => page.visited === t(1));
    page.browserBack();
    sched.advance(3000);
    page.browserForward();
    until(() => page.opened === t(1));
    expect(page.visited).toBeNull();
  });
});

describe("Gmail's Undo of its Move to Inbox, pressed over the list of a search", () => {
  it('puts each back where it was: in Trash, or in the archive', () => {
    for (const seed of SEEDS) {
      gmail([mail(t(4)), mail(t(3), [], { inbox: false, trash: true, starred: true }), mail(t(2), [], { inbox: false, starred: true }), mail(t(1))], seed);
      const inbox = (): string => page.query(INBOX).map((f) => f.id.slice(9)).join(' ');
      page.visit('search/' + encodeURIComponent('in:anywhere is:starred'));
      until(() => page.query(INBOX).length === 2 && !!page.rowEl(t(3)));
      for (const box of main().querySelectorAll('tr.zA .oZ-jc')) press(box);
      sched.advance(500);
      press(main().querySelector('[act="8"]'));
      until(() => !!page.doc.querySelector('#link_undo'));
      expect(inbox(), `seed ${seed}`).toBe('4 3 2 1');
      const heard = page.did.length;
      press(page.doc.querySelector('#link_undo'));
      sched.advance(3000);
      const at = (n: number): unknown => [page.box.get(t(n))!.inbox, !!page.box.get(t(n))!.trash];
      expect([inbox(), at(3), at(2), page.did.length], `seed ${seed}`).toEqual(['4 1', [false, true], [false, false], heard]);
      page.dispose();
    }
  });
});

describe('whoever watches the page', () => {
  it('is told of a change before anything else that is due at that moment: no timer comes in between, as in a browser', () => {
    gmail([mail(t(1))]);
    const heard: string[] = [];
    const row = page.rowEl(t(1))!;
    page.env.watch(main(), () => heard.push('watcher'));
    sched.after(100, () => (press(row.querySelector('.oZ-jc')), heard.push('change')));
    sched.after(100, () => heard.push('timer'));
    sched.advance(100);
    expect(heard).toEqual(['change', 'watcher', 'timer']);
  });
});

describe('what a search finds', () => {
  it('is more than its first page shows, and can be asked for as a whole', () => {
    gmail(Array.from({ length: 5 }, (_, i) => mail(t(5 - i), [], { important: true })), 1, 2);
    const words = 'search:is:important' as const;
    expect([page.finds(words).length, page.query(words).length]).toEqual([2, 5]);
  });
});

describe('a slow Gmail', () => {
  it('shows "Loading…" with every Refresh, and takes it away when the list is up to date: nothing else tells whoever pressed', () => {
    for (let seed = 1; seed <= 20; seed++) {
      gmail([mail(t(2)), mail(t(1))], seed);
      page.slower(3);
      const said: (string | null)[] = [];
      const sign = page.doc.querySelector('div.vY')!;
      page.env.attr(sign, 'class', () => said.push(sign.getAttribute('class')));
      page.elsewhere(t(2), { type: 'archive' });
      press(main().querySelector('[act="20"]'));
      const from = sched.now;
      until(() => said.length === 2);
      expect([said, page.rowEl(t(2)) !== undefined], `seed ${seed}`).toEqual([['vY', 'vY nq'], false]);
      // (0.6-1.1s with Gmail as it is.)
      expect(sched.now - from).toBeGreaterThan(3 * 575 - 1);
      page.dispose();
    }
  });
});

describe('the box of a reply', () => {
  it('is another one with the same text and lines once Gmail is back from its settings, with the focus in it and the caret at its start', () => {
    gmail([mail(t(1))]);
    page.replies.on = true;
    page.visit('inbox/' + gmailLongId(t(1)));
    until(() => page.opened === t(1));
    const key = new (page.doc.defaultView!.KeyboardEvent)('keydown', { key: 'r', bubbles: true });
    page.doc.body.dispatchEvent(key);
    until(() => page.replies.editor !== null);
    const box = page.replies.editor!;
    const html = 'one<div>two</div><div><br></div>';
    box.innerHTML = html;
    box.dispatchEvent(new (page.doc.defaultView!.Event)('input', { bubbles: true }));
    until(() => page.replies.saved.has(t(1)));
    page.doc.getSelection()!.collapse(box.firstChild!, 2);
    page.visit('settings/labels');
    until(() => page.replies.editor === null);
    page.visit('inbox/' + gmailLongId(t(1)));
    until(() => page.doc.activeElement === page.replies.editor);
    const { focusNode, focusOffset } = page.doc.getSelection()!;
    const again = page.replies.editor!;
    expect([again === box, again.innerHTML, focusNode === again, focusOffset]).toEqual([false, html, true, 0]);
  });
});
