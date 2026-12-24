/**
 * The screen of the new structure on Gmail's page as it was seen live
 * (lib/fakepage), with everything behind it: what is on show, what our own
 * list says, what the keys do, and what never reaches Gmail.
 */
import { describe, expect, it } from 'vitest';
import { FRESHEN_EVERY_MS, FRESHEN_GAP_MS } from '../app/app';
import type { Facts, ThreadId } from '../core/types';
import { HOST_ID, PANE_ID, STAGE } from '../engine/column';
import { gmailLongId } from '../fakepage/page';
import { appWorld, type AppWorld, type AppWorldOptions } from '../fakepage/world';
import { mail } from '../sim/world';
import { ROW } from './list';

const t = (n: number): ThreadId => 'thread-f:' + n;
const m = (n: number, more: Partial<Facts> = {}): Facts => mail(t(n), [], more);
const box = (n: number): Facts[] => Array.from({ length: n }, (_, i) => m(n - i));
const num = (id: string | null): string => (id ?? '').replace('thread-f:', '');

/** The app on a page whose inbox has been read, at rest, with nothing reaching Gmail's list by itself. */
function up(mails: readonly Facts[], o: AppWorldOptions = {}): AppWorld {
  const w = appWorld(mails, { ...o, quirks: { bySelf: 0, ...o.quirks } });
  w.sched.advance(10_000);
  return w;
}

const doc = (w: AppWorld): Document => w.gmail.doc;
const stage = (w: AppWorld): string | null => doc(w).documentElement.getAttribute(STAGE);
const host = (w: AppWorld): HTMLElement => doc(w).getElementById(HOST_ID)!;
const ours = (w: AppWorld): HTMLElement[] => [...host(w).querySelectorAll<HTMLElement>(`[${ROW}]`)];
/** The conversations of our list, top to bottom, by their numbers. */
const shown = (w: AppWorld): string => ours(w).map((r) => num(r.getAttribute(ROW))).join(' ');
/** The row of ours the cursor is on. */
const cursorAt = (w: AppWorld): string => ours(w).filter((r) => r.classList.contains('btb')).map((r) => num(r.getAttribute(ROW))).join(' ');
const column = (w: AppWorld): HTMLElement => doc(w).querySelector<HTMLElement>('div.nH.bkK')!;

/**
 * The user presses a key and lets go of it, with nothing in particular
 * under the cursor. Returns whether Gmail got to hear any of it: the key
 * going down, what it types, or its going up.
 */
function key(w: AppWorld, k: string, more: { code?: string; ctrlKey?: boolean; on?: Element } = {}): boolean {
  const win = doc(w).defaultView!;
  const code = more.code ?? (k.length === 1 && /[a-z]/i.test(k) ? 'Key' + k.toUpperCase() : k);
  const types = ['keydown', 'keypress', 'keyup'];
  const heard: string[] = [];
  const gmail = (e: Event) => heard.push(e.type);
  for (const type of types) doc(w).body.addEventListener(type, gmail);
  for (const type of types) {
    (more.on ?? doc(w).body).dispatchEvent(new win.KeyboardEvent(type, { key: k, code, ctrlKey: !!more.ctrlKey, bubbles: true, cancelable: true }) as unknown as Event);
  }
  for (const type of types) doc(w).body.removeEventListener(type, gmail);
  // All of a key is taken, or none of it.
  expect([0, types.length], `${k}: Gmail heard ${heard.join(', ')}`).toContain(heard.length);
  return heard.length > 0;
}

function click(w: AppWorld, el: Element): void {
  const win = doc(w).defaultView!;
  el.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }) as unknown as Event);
}

describe('our own list', () => {
  it('stands in front of Gmail\'s column once Gmail\'s first page is there, and Gmail\'s column gives way', () => {
    const w = appWorld(box(3), { quirks: { bySelf: 0 } });
    // Gmail is still loading: nothing of ours yet, and Gmail's column is kept out of sight.
    expect(stage(w)).toBe('boot');
    w.sched.advance(10_000);
    expect(stage(w)).toBe('list');
    expect(shown(w)).toBe('3 2 1');
    expect(host(w).nextElementSibling?.id).toBe(PANE_ID);
    expect(doc(w).getElementById(PANE_ID)!.nextElementSibling).toBe(column(w));
    // Gmail still has exactly one main view, and it is not ours.
    expect(doc(w).querySelectorAll('[role="main"]').length).toBe(1);
    expect(host(w).querySelector('[role="main"]')).toBeNull();
    w.dispose();
  });

  it('has the whole inbox, also what Gmail has on its further pages', () => {
    const w = up(box(7), { page: 3 });
    expect(shown(w)).toBe('7 6 5 4 3 2 1');
    // Gmail itself is back on its first page, with three rows on it.
    expect(w.gmail.onShow).toBe('home');
    expect(column(w).querySelectorAll('[role="main"] tr.zA').length).toBe(3);
    // The cursor goes on past what Gmail has on show, and that email opens.
    for (let i = 0; i < 4; i++) key(w, 'j');
    expect(cursorAt(w)).toBe('3');
    key(w, 'Enter');
    w.sched.advance(5000);
    expect(w.gmail.opened).toBe(t(3));
    expect(stage(w)).toBe('read');
    w.dispose();
  });

  it('is made of copies of Gmail\'s rows that say the same and carry nothing Gmail could find them by', () => {
    const f = m(2, { unread: false, starred: true, attachment: true, labels: ['Work'], labelColors: { Work: '#16a765' }, senders: ['Ann Lee'], subject: 'Lunch & plans' });
    const w = up([m(3), f, m(1)]);
    const row = ours(w)[1]!;
    const gmails = w.gmail.rowEl(t(2))!;
    expect(row).not.toBe(gmails);
    expect(row.textContent).toBe(gmails.textContent);
    expect(row.className.replace(/\s*btb/, '')).toBe(gmails.className);
    expect(row.querySelector('.at')?.getAttribute('style')).toBe(gmails.querySelector('.at')?.getAttribute('style'));
    for (const el of [row, ...row.querySelectorAll('*')]) {
      for (const name of el.getAttributeNames()) expect(name === ROW || !/^(id|js.*|data-.*|tabindex|draggable|href)$/.test(name) || name === 'data-tooltip', `${el.tagName} ${name}`).toBe(true);
    }
    // Gmail's own rows are as they were.
    expect(gmails.querySelector('[data-thread-id]')).not.toBeNull();
    expect(gmails.isConnected).toBe(true);
    w.dispose();
  });

  it('stands in a frame with the classes Gmail\'s list stands in, and nothing else of Gmail\'s view', () => {
    const w = up(box(3));
    const body = ours(w)[0]!.parentElement!;
    const chain: string[] = [];
    for (let el: HTMLElement | null = body.parentElement; el && el !== host(w); el = el.parentElement) chain.unshift(el.className);
    expect(chain).toEqual(['bGI nH oy8Mbf S4', 'Nr UI vy S2', 'Nu tf aZ6', 'ae4', 'Cp', 'rows', 'F cf zt']);
    expect(host(w).querySelector('[act]')).toBeNull();
    expect(host(w).querySelector('.Dj')).toBeNull();
    w.dispose();
  });

  it('follows Gmail: new mail comes in at the top, mail that left goes, and a row Gmail drew anew is copied anew', () => {
    const w = up(box(3));
    const before = ours(w);
    w.gmail.arrive(m(4));
    w.gmail.elsewhere(t(2), { type: 'archive' });
    w.gmail.elsewhere(t(1), { type: 'read', on: true });
    w.gmail.catchUp();
    w.sched.advance(200);
    expect(shown(w)).toBe('4 3 1');
    const after = ours(w);
    // The row that did not change is the same element; the one that says something else was made anew.
    expect(after[1]).toBe(before[0]);
    expect(after[2]).not.toBe(before[2]);
    expect(after[2]!.classList.contains('yO')).toBe(true);
    w.dispose();
  });

  it('puts a conversation that got a reply at the top, where Gmail has it', () => {
    const w = up(box(4));
    key(w, 'j');
    expect(cursorAt(w)).toBe('3');
    w.gmail.bump(t(1));
    w.gmail.catchUp();
    w.sched.advance(200);
    expect(shown(w)).toBe('1 4 3 2');
    expect(cursorAt(w)).toBe('3');
    w.dispose();
  });

  it('copies a row anew when Gmail only words it another way, with nothing in it the core goes by', () => {
    const w = up(box(3));
    const before = ours(w);
    w.gmail.reword(t(2), 'Now at five');
    w.sched.advance(100);
    const after = ours(w);
    expect(after[1]).not.toBe(before[1]);
    expect(after[1]!.textContent).toContain('Now at five');
    expect(after[1]!.textContent).toBe(w.gmail.rowEl(t(2))!.textContent);
    expect([after[0], after[2]]).toEqual([before[0], before[2]]);
    w.dispose();
  });

  it('keeps the cursor on its row when mail comes in above it, and moves it to the next row when its own leaves', () => {
    const w = up(box(4));
    key(w, 'j');
    expect(cursorAt(w)).toBe('3');
    w.gmail.arrive(m(5));
    w.gmail.catchUp();
    w.sched.advance(200);
    expect(shown(w)).toBe('5 4 3 2 1');
    expect(cursorAt(w)).toBe('3');
    w.gmail.elsewhere(t(3), { type: 'archive' });
    w.gmail.catchUp();
    w.sched.advance(200);
    expect(cursorAt(w)).toBe('2');
    w.dispose();
  });

  it('shows an email that was opened as read at once, whatever Gmail\'s own row still says', () => {
    const w = up(box(3));
    key(w, 'Enter');
    w.sched.advance(3000);
    expect(stage(w)).toBe('read');
    key(w, 'u');
    // Our list is back at once, and its row is read; Gmail has not drawn its own row yet.
    expect(stage(w)).toBe('list');
    expect(ours(w)[0]!.className.replace(/\s*btb/, '')).toBe('zA yO');
    expect(ours(w)[0]!.querySelector('.bog > span')!.classList.contains('bqe')).toBe(false);
    expect(ours(w)[0]!.querySelector('.yW [email]')!.className).toBe('yP');
    // The others are as they were.
    expect(ours(w)[1]!.className).toBe('zA zE');
    w.sched.advance(5000);
    expect(ours(w)[0]!.className.replace(/\s*btb/, '')).toBe('zA yO');
    w.dispose();
  });
});

describe('what is on show', () => {
  it('is our list until Gmail\'s reader shows the very email asked for, then Gmail\'s column, and our list again the moment it is closed', () => {
    const w = up(box(3));
    key(w, 'j');
    key(w, 'Enter');
    expect(w.app.core.view.open).toBe(t(2));
    // Asked for, not up yet.
    expect(stage(w)).toBe('list');
    w.sched.advance(3000);
    expect(w.gmail.opened).toBe(t(2));
    expect(stage(w)).toBe('read');
    key(w, 'Escape');
    expect(stage(w)).toBe('list');
    // Gmail is still on the email at that moment: its column is out of the way all the same.
    expect(w.gmail.opened).toBe(t(2));
    w.sched.advance(3000);
    expect(w.gmail.opened).toBeNull();
    expect(stage(w)).toBe('list');
    w.dispose();
  });

  it('keeps the email that was up on show until the next one is, from one email to the next, as Gmail itself does', () => {
    for (const split of [false, true]) {
      const w = up(box(4), { split });
      const read = split ? 'read-split' : 'read';
      key(w, 'Enter');
      w.sched.advance(3000);
      expect(stage(w)).toBe(read);
      key(w, 'j');
      key(w, 'j');
      expect(w.app.core.view.open).toBe(t(2));
      const seen = new Set<string>();
      for (let ms = 0; ms < 4000; ms += 10) {
        expect(stage(w)).toBe(read);
        seen.add(num(w.gmail.opened));
        w.sched.advance(10);
      }
      // Gmail went by the one in between, and so did the user.
      expect([...seen].join(' ')).toBe('4 3 2');
      w.dispose();
    }
  });

  it('never has an email on show that the user did not go to: when Gmail comes up with another one, our list stands in front of it', () => {
    const w = up(box(4));
    key(w, 'Enter');
    w.sched.advance(3000);
    expect(stage(w)).toBe('read');
    key(w, 'j');
    w.sched.advance(20);
    // On the way to the next one the tab is sent to yet another email (a link, the browser's Forward).
    w.gmail.visit('inbox/' + gmailLongId(t(1)));
    let other = 0;
    for (let ms = 0; ms < 5000; ms += 10) {
      if (w.gmail.opened === t(1)) {
        other++;
        expect(stage(w)).toBe('list');
      }
      w.sched.advance(10);
    }
    expect(other).toBeGreaterThan(100);
    // The email asked for never came: the reading is over, and Gmail is back on its list.
    w.sched.advance(60_000);
    expect(w.app.core.view.open).toBeNull();
    expect(w.gmail.opened).toBeNull();
    expect(stage(w)).toBe('list');
    w.dispose();
  });

  it('does not take an email for one the user went to because it was read some time before', () => {
    const w = up(box(3));
    key(w, 'Enter');
    w.sched.advance(3000);
    key(w, 'Escape');
    w.sched.advance(3000);
    key(w, 'j');
    key(w, 'Enter');
    expect(w.app.core.view.open).toBe(t(2));
    w.sched.advance(20);
    // On the way there the tab is sent to the email that was read before.
    w.gmail.visit('inbox/' + gmailLongId(t(3)));
    let other = 0;
    for (let ms = 0; ms < 5000; ms += 10) {
      if (w.gmail.opened === t(3)) {
        other++;
        expect(stage(w)).toBe('list');
      }
      w.sched.advance(10);
    }
    expect(other).toBeGreaterThan(100);
    w.dispose();
  });

  it('is our list from the moment an email is closed, also when it is asked for again before Gmail has left it', () => {
    const w = up(box(3));
    key(w, 'Enter');
    w.sched.advance(3000);
    key(w, 'Escape');
    key(w, 'Enter');
    expect(w.app.core.view.open).toBe(t(3));
    // Gmail still has it up, on its way back to its list: shown now, it would be gone again in a moment.
    expect(w.gmail.opened).toBe(t(3));
    let gone = false;
    for (let ms = 0; ms < 4000 && !gone; ms += 10) {
      expect(stage(w)).toBe('list');
      w.sched.advance(10);
      gone = w.gmail.opened === null;
    }
    expect(gone).toBe(true);
    expect(stage(w)).toBe('list');
    w.sched.advance(4000);
    expect(w.gmail.opened).toBe(t(3));
    expect(stage(w)).toBe('read');
    w.dispose();
  });

  it("is our list again the moment the user leaves an email by Gmail's own Back, before Gmail's list is in", () => {
    const w = up(box(3));
    key(w, 'Enter');
    w.sched.advance(3000);
    expect(stage(w)).toBe('read');
    w.gmail.visit('inbox');
    w.sched.advance(1);
    expect(w.gmail.opened).toBe(t(3));
    expect(w.app.core.view.open).toBeNull();
    expect(stage(w)).toBe('list');
    // The keys are the list's again: the next row is gone to, not opened.
    expect(key(w, 'j')).toBe(false);
    expect(cursorAt(w)).toBe('2');
    for (let ms = 0; ms < 3000; ms += 10) {
      expect(stage(w)).toBe('list');
      w.sched.advance(10);
    }
    expect(w.app.core.view.open).toBeNull();
    expect(w.gmail.opened).toBeNull();
    w.dispose();
  });

  it('stays our list when the email does not come up', () => {
    const w = up(box(3), { quirks: { refused: 1 } });
    key(w, 'Enter');
    w.sched.advance(60_000);
    expect(stage(w)).toBe('list');
    expect(w.app.core.view.open).toBeNull();
    w.dispose();
  });

  it('is Gmail\'s own while Gmail shows something that is not its inbox, and ours again when it is back', () => {
    const w = up(box(3));
    w.gmail.visit('sent');
    // On its way there Gmail still has its list of the inbox on show: ours stays in front of it.
    w.sched.advance(1);
    expect(w.gmail.onShow).toBe('home');
    expect(stage(w)).toBe('list');
    for (let ms = 0; w.gmail.onShow === 'home'; ms += 5) {
      expect(stage(w)).toBe('list');
      w.sched.advance(5);
    }
    // The moment Gmail has Sent on show, Gmail's column is.
    expect(w.gmail.onShow).toBe('other');
    expect(stage(w)).toBe('native');
    w.sched.advance(5000);
    expect(stage(w)).toBe('native');
    // Back: our list at once, Gmail's own still on its way.
    w.gmail.visit('inbox');
    w.sched.advance(1);
    expect(w.gmail.onShow).toBe('other');
    expect(stage(w)).toBe('list');
    w.sched.advance(5000);
    expect(stage(w)).toBe('list');
    expect(shown(w)).toBe('3 2 1');
    w.dispose();
  });

  it('is Gmail\'s own with the email still in it when the user goes somewhere else from an email', () => {
    const w = up(box(3));
    key(w, 'Enter');
    w.sched.advance(3000);
    expect(stage(w)).toBe('read');
    w.gmail.visit('settings/general');
    for (let ms = 0; ms < 1000; ms += 5) {
      // Never our list in between: the email, then the settings.
      expect(stage(w)).not.toBe('list');
      w.sched.advance(5);
    }
    expect(stage(w)).toBe('native');
    expect(w.app.core.view.open).toBeNull();
    w.dispose();
  });

  it('is Gmail\'s own from the start when the tab is opened on something else', () => {
    const w = appWorld(box(3), { at: 'settings/general', quirks: { bySelf: 0 } });
    expect(stage(w)).toBe('native');
    w.sched.advance(60_000);
    expect(stage(w)).toBe('native');
    w.gmail.visit('inbox');
    w.sched.advance(10_000);
    expect(stage(w)).toBe('list');
    expect(shown(w)).toBe('3 2 1');
    w.dispose();
  });

  it('is Gmail\'s own while Gmail\'s page is not as the engine knows it', () => {
    const w = up(box(3));
    // Gmail puts its Refresh away (rows of its own list are ticked): nothing fresh can be had.
    const group = column(w).querySelector<HTMLElement>('.G-Ni')!;
    group.style.display = 'none';
    w.app.runner.refresh();
    w.sched.advance(2000);
    expect(w.app.engine.broken).toBe(true);
    expect(stage(w)).toBe('native');
    group.style.display = '';
    w.gmail.catchUp();
    w.sched.advance(5000);
    expect(w.app.engine.broken).toBe(false);
    expect(stage(w)).toBe('list');
    w.dispose();
  });

  it('is Gmail\'s own empty list while the inbox has not a single row, and ours when mail comes', () => {
    const w = up([]);
    expect(stage(w)).toBe('native');
    w.gmail.arrive(m(1));
    w.gmail.catchUp();
    w.sched.advance(2000);
    expect(stage(w)).toBe('list');
    expect(shown(w)).toBe('1');
    // Emptied again: Gmail's own, with what Gmail says of an empty inbox.
    w.gmail.elsewhere(t(1), { type: 'archive' });
    w.gmail.catchUp();
    w.sched.advance(2000);
    expect(stage(w)).toBe('native');
    expect(column(w).querySelector('[role="main"] td.TC')).not.toBeNull();
    w.dispose();
  });

  it('with Gmail set to its split layout: our list at its split width, an empty pane beside it, then Gmail\'s column beside it with the email', () => {
    const w = up(box(3), { split: true });
    expect(stage(w)).toBe('list-split');
    expect(doc(w).documentElement.style.getPropertyValue('--tidings-split')).toBe('420px');
    // The frame of our list is the split one, so that the rows are drawn narrow as Gmail's are.
    expect(host(w).querySelector('.Nr.Nm .Nu.tf .ae4.Zs table.F.zt')).not.toBeNull();
    expect(host(w).querySelector('.S3')).toBeNull();
    key(w, 'Enter');
    w.sched.advance(3000);
    expect(stage(w)).toBe('read-split');
    // With the list beside the email the arrows go on to the next one.
    expect(key(w, 'ArrowDown')).toBe(false);
    expect(w.app.core.view.open).toBe(t(2));
    // The email that was up stays beside the list until the next one is.
    expect(stage(w)).toBe('read-split');
    expect(w.gmail.opened).toBe(t(3));
    w.sched.advance(3000);
    expect(w.gmail.opened).toBe(t(2));
    expect(stage(w)).toBe('read-split');
    key(w, 'ArrowLeft');
    expect(stage(w)).toBe('list-split');
    w.dispose();
  });

  it("follows Gmail when its layout is changed to the split one while the tab is open", () => {
    const w = up(box(3));
    expect(stage(w)).toBe('list');
    const first = ours(w);
    // Gmail's list is given the split layout's classes and its width (the scene plays Gmail here).
    const home = w.app.engine.homeView()!;
    home.querySelector('.Nr')!.className = 'Nr UI vy Nm';
    home.querySelector<HTMLElement>('.Nu.tf')!.style.width = '500px';
    w.wake();
    expect(stage(w)).toBe('list-split');
    expect(host(w).querySelectorAll('.bGI').length).toBe(1);
    expect(host(w).querySelector('.Nr.Nm table.F.zt')).not.toBeNull();
    expect(doc(w).documentElement.style.getPropertyValue('--tidings-split')).toBe('500px');
    // The same rows of ours, in the new frame.
    expect(ours(w)).toEqual(first);
    w.dispose();
  });

  it("is back in Gmail's row, rows and all, after Gmail built that row anew without it", () => {
    const w = up(box(3));
    const row = column(w).parentElement!;
    const fresh = doc(w).createElement('div');
    fresh.className = row.className;
    fresh.append(row.querySelector('.aeN')!, column(w));
    row.replaceWith(fresh);
    expect(doc(w).getElementById(HOST_ID)).toBeNull();
    // Seen to when the tab is looked at again, at the latest.
    w.wake();
    expect(host(w).nextElementSibling?.id).toBe(PANE_ID);
    expect(doc(w).getElementById(PANE_ID)!.nextElementSibling).toBe(column(w));
    expect(shown(w)).toBe('3 2 1');
    expect(stage(w)).toBe('list');
    w.dispose();
  });

  it('goes on being drawn after whoever heard a word of the engine failed on it', () => {
    const w = up(box(3));
    let fails = true;
    const stop = w.app.core.watch(() => {
      if (fails) throw new Error('a listener failed');
    });
    // New mail comes in: the engine says so, and the one who hears it fails on it.
    w.gmail.arrive(m(4));
    w.gmail.catchUp();
    expect(() => w.sched.advance(1000)).toThrow('a listener failed');
    fails = false;
    stop();
    w.sched.advance(10_000);
    expect(shown(w)).toBe('4 3 2 1');
    key(w, 'j');
    expect(cursorAt(w)).toBe('2');
    w.dispose();
  });

  it('leaves nothing of ours on the page when it is stopped', () => {
    const w = up(box(3));
    w.app.stop();
    expect(stage(w)).toBeNull();
    expect(doc(w).getElementById(HOST_ID)).toBeNull();
    expect(doc(w).getElementById(PANE_ID)).toBeNull();
    expect(doc(w).querySelector('style#tidings-stage')).toBeNull();
    expect(doc(w).querySelectorAll(`[${ROW}]`).length).toBe(0);
    // No key is taken any more, and nothing more is asked of Gmail, whatever happens.
    expect(key(w, 'j')).toBe(true);
    const presses = w.gmail.presses;
    w.gmail.arrive(m(4));
    w.gmail.retitle('Inbox (4) - Gmail');
    w.wake();
    w.sched.advance(FRESHEN_EVERY_MS * 3);
    expect(w.gmail.presses).toBe(presses);
    expect(w.gmail.address).toBe('inbox');
    expect(stage(w)).toBeNull();
    w.gmail.dispose();
  });
});

describe('the keys', () => {
  it('move the cursor in our list, and Gmail never hears them', () => {
    const w = up(box(4));
    expect(cursorAt(w)).toBe('4');
    expect(key(w, 'j')).toBe(false);
    expect(key(w, 'ArrowDown')).toBe(false);
    expect(cursorAt(w)).toBe('2');
    expect(key(w, 'k')).toBe(false);
    expect(key(w, 'ArrowUp')).toBe(false);
    expect(key(w, 'ArrowUp')).toBe(false);
    expect(cursorAt(w)).toBe('4');
    w.dispose();
  });

  it('go by the letter on the key whichever language is being typed', () => {
    const w = up(box(3));
    expect(key(w, 'ㅓ', { code: 'KeyJ' })).toBe(false);
    expect(cursorAt(w)).toBe('2');
    expect(key(w, 'ㅏ', { code: 'KeyK' })).toBe(false);
    expect(cursorAt(w)).toBe('3');
    w.dispose();
  });

  it('that Gmail\'s list would act on stop at our list: Gmail\'s own list is not on show', () => {
    const w = up(box(3));
    for (const k of ['e', '#', 'x', 'z', 'm', '!', 's', 'g', 'I', '*', 'Delete', 'Backspace', 'Escape']) expect(key(w, k), k).toBe(false);
    // Nothing changed for it.
    expect(shown(w)).toBe('3 2 1');
    expect(w.app.runner.idle()).toBe(true);
    w.dispose();
  });

  it('that have nothing to do with a list go on to Gmail', () => {
    const w = up(box(3));
    for (const k of ['c', '/', '?', ' ', 'Tab', 'F5', 'Shift', 'PageDown']) expect(key(w, k), k).toBe(true);
    expect(key(w, 'j', { ctrlKey: true })).toBe(true);
    expect(cursorAt(w)).toBe('3');
    w.dispose();
  });

  it('are Gmail\'s while something is being typed', () => {
    const w = up(box(3));
    const input = doc(w).createElement('input');
    doc(w).body.append(input);
    expect(key(w, 'j', { on: input })).toBe(true);
    expect(cursorAt(w)).toBe('3');
    w.dispose();
  });

  it('are Gmail\'s while Gmail shows something of its own', () => {
    const w = up(box(3));
    w.gmail.visit('sent');
    w.sched.advance(1000);
    expect(key(w, 'j')).toBe(true);
    expect(key(w, 'e')).toBe(true);
    w.dispose();
  });

  it('open the cursor\'s email, and while it is coming up only our own keys do anything', () => {
    const w = up(box(3));
    expect(key(w, 'o')).toBe(false);
    expect(w.app.core.view.open).toBe(t(3));
    // Gmail's reader is not up yet: what it would do with a key, it would do to something else.
    expect(key(w, 'e')).toBe(false);
    expect(key(w, '#')).toBe(false);
    expect(key(w, 'j')).toBe(false);
    expect(w.app.core.view.open).toBe(t(2));
    w.sched.advance(3000);
    expect(w.gmail.opened).toBe(t(2));
    w.dispose();
  });

  it('take an email back that was asked for and is not up yet: it never comes on show', () => {
    for (const back of ['Escape', 'u', 'ArrowLeft']) {
      const w = up(box(3));
      key(w, 'Enter');
      expect(w.app.core.view.open).toBe(t(3));
      expect(key(w, back), back).toBe(false);
      expect(w.app.core.view.open, back).toBeNull();
      for (let ms = 0; ms < 4000; ms += 20) {
        expect(stage(w), back).toBe('list');
        w.sched.advance(20);
      }
      expect(w.gmail.opened, back).toBeNull();
      w.dispose();
    }
  });

  it('with the email up: u, Esc and the left arrow close it, j and k go to the next, and the rest is Gmail\'s', () => {
    const w = up(box(3));
    key(w, 'Enter');
    w.sched.advance(3000);
    expect(stage(w)).toBe('read');
    // The email on show is the one a key of Gmail's acts on.
    expect(key(w, 'e')).toBe(true);
    expect(key(w, 'r')).toBe(true);
    // The arrows scroll the email.
    expect(key(w, 'ArrowDown')).toBe(true);
    expect(key(w, 'j')).toBe(false);
    expect(w.app.core.view.open).toBe(t(2));
    w.sched.advance(3000);
    expect(w.gmail.opened).toBe(t(2));
    for (const k of ['u', 'Escape', 'ArrowLeft']) {
      expect(key(w, k), k).toBe(false);
      expect(w.app.core.view.open).toBeNull();
      w.sched.advance(3000);
      key(w, 'Enter');
      w.sched.advance(3000);
      expect(stage(w)).toBe('read');
    }
    w.dispose();
  });
});

describe('the keys, on the way from one email to the next', () => {
  it('do nothing but ours: what Gmail would do with a key, it would do to the email that is up or to the next', () => {
    const w = up(box(4));
    key(w, 'Enter');
    w.sched.advance(3000);
    expect(key(w, 'j')).toBe(false);
    expect(stage(w)).toBe('read');
    expect(w.gmail.opened).toBe(t(4));
    expect(key(w, 'e')).toBe(false);
    expect(key(w, 'r')).toBe(false);
    // With the email up alone the arrows are not for our list, which is not on show.
    expect(key(w, 'ArrowDown')).toBe(false);
    expect(w.app.core.view.open).toBe(t(3));
    w.sched.advance(5000);
    expect(w.gmail.opened).toBe(t(3));
    expect(key(w, 'e')).toBe(true);
    expect(key(w, 'ArrowDown')).toBe(true);
    w.dispose();
  });

  it('are not Gmail\'s either when the user is back on the email that is still up, while Gmail is on its way to the other', () => {
    const w = up(box(4));
    key(w, 'Enter');
    w.sched.advance(3000);
    key(w, 'j');
    key(w, 'k');
    expect(w.app.core.view.open).toBe(t(4));
    expect(w.gmail.opened).toBe(t(4));
    expect(stage(w)).toBe('read');
    expect(key(w, 'e')).toBe(false);
    w.sched.advance(5000);
    expect(w.gmail.opened).toBe(t(4));
    expect(stage(w)).toBe('read');
    expect(key(w, 'e')).toBe(true);
    w.dispose();
  });

  it("are Gmail's only while the email in its reader is the very one being read, as the page stands at the moment of the key", () => {
    const w = up(box(4));
    key(w, 'Enter');
    w.sched.advance(3000);
    key(w, 'j');
    w.sched.advance(5000);
    expect(w.gmail.opened).toBe(t(3));
    expect(key(w, 'e')).toBe(true);
    // Gmail's reader has the one before in it again, and nobody was told yet.
    doc(w).querySelector('div[role="main"] h2.hP')!.setAttribute('data-thread-perm-id', t(4));
    expect(key(w, 'e')).toBe(false);
    expect(key(w, 'r')).toBe(false);
    w.dispose();
  });

  it('with our list beside the email: the arrows go on moving', () => {
    const w = up(box(4), { split: true });
    key(w, 'Enter');
    w.sched.advance(3000);
    expect(key(w, 'ArrowDown')).toBe(false);
    expect(key(w, 'ArrowDown')).toBe(false);
    expect(w.app.core.view.open).toBe(t(2));
    expect(key(w, 'e')).toBe(false);
    w.sched.advance(5000);
    expect(w.gmail.opened).toBe(t(2));
    expect(stage(w)).toBe('read-split');
    expect(key(w, 'e')).toBe(true);
    w.dispose();
  });
});

describe('the mouse', () => {
  it('opens the email of the row that is clicked', () => {
    const w = up(box(3));
    click(w, ours(w)[2]!.querySelector('.bog')!);
    expect(w.app.core.view.open).toBe(t(1));
    expect(cursorAt(w)).toBe('1');
    w.sched.advance(3000);
    expect(w.gmail.opened).toBe(t(1));
    expect(stage(w)).toBe('read');
    w.dispose();
  });

  it('ticks a row by its box, and leaves the star and the buttons over a row alone for now', () => {
    const w = up(box(3));
    click(w, ours(w)[1]!.querySelector('.oZ-jc')!);
    expect(w.app.core.view.picked).toEqual([t(2)]);
    expect(ours(w)[1]!.classList.contains('x7')).toBe(true);
    expect(ours(w)[1]!.querySelector('.oZ-jc')!.getAttribute('aria-checked')).toBe('true');
    click(w, ours(w)[1]!.querySelector('.T-KT')!);
    click(w, ours(w)[1]!.querySelector('li.brq')!);
    expect(w.app.core.view.open).toBeNull();
    expect(w.app.runner.idle()).toBe(true);
    // Gmail's own rows were never clicked.
    expect(w.gmail.rowEl(t(2))!.querySelector('.oZ-jc')!.getAttribute('aria-checked')).toBe('false');
    w.dispose();
  });
});

describe('bringing Gmail\'s list up to date', () => {
  it('is done when the tab is looked at again, and not more often than once in a while', () => {
    const w = up(box(3));
    const presses = w.gmail.presses;
    w.gmail.arrive(m(4));
    w.wake();
    w.wake();
    w.sched.advance(3000);
    expect(w.gmail.presses).toBe(presses + 1);
    expect(shown(w)).toBe('4 3 2 1');
    // Asked for again soon after: made once the while is over.
    w.gmail.arrive(m(5));
    w.wake();
    w.sched.advance(3000);
    expect(shown(w)).toBe('4 3 2 1');
    w.sched.advance(FRESHEN_GAP_MS);
    expect(w.gmail.presses).toBe(presses + 2);
    expect(shown(w)).toBe('5 4 3 2 1');
    w.dispose();
  });

  it('is done when the number of unread mail in the tab\'s title moves, and not for a title that only reads differently', () => {
    const w = up(box(3));
    w.sched.advance(FRESHEN_GAP_MS);
    const presses = w.gmail.presses;
    w.gmail.retitle('Inbox (3) - Gmail');
    w.sched.advance(3000);
    expect(w.gmail.presses).toBe(presses + 1);
    w.sched.advance(FRESHEN_GAP_MS);
    w.gmail.retitle('Someone says… - Inbox (3) - Gmail');
    w.sched.advance(3000);
    expect(w.gmail.presses).toBe(presses + 1);
    w.gmail.arrive(m(4));
    w.gmail.retitle('Inbox (4) - Gmail');
    w.sched.advance(3000);
    expect(w.gmail.presses).toBe(presses + 2);
    expect(shown(w)).toBe('4 3 2 1');
    w.dispose();
  });

  it('is done every now and then while the tab is on show, and not while it is not', () => {
    const w = up(box(3));
    const presses = w.gmail.presses;
    w.sched.advance(FRESHEN_EVERY_MS);
    expect(w.gmail.presses).toBe(presses + 1);
    w.shown = false;
    w.sched.advance(FRESHEN_EVERY_MS * 5);
    expect(w.gmail.presses).toBe(presses + 1);
    w.shown = true;
    w.sched.advance(FRESHEN_EVERY_MS);
    expect(w.gmail.presses).toBe(presses + 2);
    w.dispose();
  });
});
