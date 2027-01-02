/**
 * Copies of Gmail's list for our own. The markup here is Gmail's own as it
 * was looked up live (2026-12-23), written out by hand with everything a
 * copy must not take along: ids, Gmail's action attributes, the
 * conversation's id.
 */
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import type { Facts } from '../core/types';
import { changeAt, copyFrame, copyRow, drawNear, GLIDES, holdPlace, isNarrow, isSized, isSplit, narrowFrame, NEAR, partOf, patchRow, placeOf, reveal, ROW_ALIGN, ROW_HIGH, ROW_INNER, showButtons, SIZED, sizeRows } from './copy';
import { FIRST } from './places';

function page(body: string): Document {
  const win = new Window({ url: 'https://mail.google.com/mail/u/0/' });
  win.document.body.innerHTML = body;
  return win.document as unknown as Document;
}

const ROW = `<tr class="zA zE" id=":2a" jscontroller="ZdOxDb" jsaction="mouseenter:xUjgsb; click:JIbuQc" jsmodel="y8Aajc" tabindex="-1" role="row" aria-labelledby=":2b" draggable="true">
  <td class="PF xY" jslog="12345"></td>
  <td class="oZ-x3 xY" id=":2c" data-tooltip="Select"><div id=":2d" class="oZ-jc T-Jo J-J5-Ji" role="checkbox" aria-checked="false" dir="ltr" tabindex="-1"><div class="T-Jo-auh"></div></div></td>
  <td class="apU xY"><span id=":2e" class="aXw T-KT" title="Not starred" aria-label="Not starred" role="button" data-tooltip="Not starred" jsaction="click:star"></span></td>
  <td class="WA xY"><div class="pG" aria-label="Not important" data-tooltip-contained="true" data-tooltip-align="b,l"><div class="T-ays-a45"></div></div></td>
  <td class="yX xY" id=":2f"><div class="yW"><span class="bA4"><span class="zF" email="ann@example.com" name="Ann Lee" data-hovercard-id="ann@example.com" translate="no">Ann Lee</span></span>, <span class="bA4"><span class="zF" email="bo@example.com" name="Bo">Bo</span></span></div></td>
  <td class="a4W xY" role="gridcell" tabindex="-1"><div class="xS" role="link"><div class="xT"><div class="yi"><div class="ar as"><div class="at" title="Work" style="background-color: rgb(22, 167, 101); border-color: rgb(22, 167, 101);"><div class="au" style="border-color: rgb(22, 167, 101);"><div class="av" style="color: rgb(4, 80, 46);">Work</div></div></div></div></div><div class="y6"><span class="bog" id=":2b"><span class="bqe" data-thread-id="#thread-f:1786000000000000001" data-legacy-thread-id="18c92d0d44a48001" data-legacy-last-message-id="18c92d0d44a48002">Quarterly numbers</span></span></div><span class="y2"><span class="Zt">&nbsp;-&nbsp;</span>A first look</span></div></div></td>
  <td class="yf xY"><img class="yE" src="//ssl.gstatic.com/ui/v1/icons/mail/images/cleardot.gif" alt="Attachment" title="Attachment"></td>
  <td class="xW xY"><span title="Wed, Dec 23, 2026, 9:14 AM" id=":2g" aria-label="Wed, Dec 23, 2026, 9:14 AM"><span class="bq3">9:14 AM</span></span></td>
  <td class="bq4 xY"><ul class="bqY" role="toolbar"><li class="bqX brq" data-tooltip="Archive" jsaction="click:archive" id=":2h"></li><li class="bqX bru" data-tooltip="Delete"></li><li><a href="https://example.com/out">out</a></li></ul></td>
</tr>`;

const list = (rows: string, split = false) => `<div class="nH bkK"><div class="aeF"><div class="nH" id="views">
  <div class="bGI nH oy8Mbf S4" role="main" id=":3">
    <div class="D E G-atb" gh="tm"><div class="T-I" act="20" role="button"></div><span class="Dj">1–1 of 1</span></div>
    ${
      split
        ? `<div class="Nr UI Nm vy"><div class="Nu tf aZ6" style="flex-grow: 39.4107; height: 799px;" id=":4"><div class="ae4 Zs"><div class="Cp"><div><table class="F cf zt" role="grid" id=":5"><colgroup><col class="k0vOLb" id=":6"><col class="Ci"></colgroup><tbody>${rows}</tbody></table></div></div></div></div><div class="Nt"></div><div class="Nu S3 aZ6" style="flex-grow: 60.5893; height: 799px;"></div></div>`
        : `<div class="Nr UI vy S2"><div class="Nu tf aZ6" style="height: 714px;"><div class="ae4 UI"><div class="Cp"><div><table class="F cf zt" role="grid" id=":5"><colgroup><col class="k0vOLb" id=":6"><col class="Ci"></colgroup><tbody>${rows}</tbody></table></div></div></div></div></div>`
    }
  </div>
</div></div></div>`;

const view = (doc: Document) => doc.querySelector<HTMLElement>('div.bGI')!;
const facts = (more: Partial<Facts> = {}): Facts => ({ id: 'thread-f:1786000000000000001', inbox: true, unread: true, starred: false, important: false, attachment: true, labels: ['Work'], labelColors: {}, senders: ['Ann Lee', 'Bo'], subject: 'Quarterly numbers', ...more });

describe("a copy of one of Gmail's rows", () => {
  it('looks and reads the same, and carries nothing Gmail could find it by or act on', () => {
    const doc = page(list(ROW));
    const own = doc.querySelector<HTMLElement>('tr.zA')!;
    const before = own.outerHTML;
    const copy = copyRow(own);
    expect(copy).not.toBe(own);
    expect(copy.textContent).toBe(own.textContent);
    expect(copy.className).toBe('zA zE');
    const names = new Set([copy, ...copy.querySelectorAll('*')].flatMap((el) => el.getAttributeNames()));
    expect([...names].sort()).toEqual(['alt', 'aria-checked', 'aria-label', 'class', 'data-tooltip', 'dir', 'email', 'name', 'role', 'src', 'style', 'title']);
    // What draws it is all there: the chip's colours, the icon, the tooltips, what a screen reader is told.
    expect(copy.querySelector('.at')!.getAttribute('style')).toBe('background-color: rgb(22, 167, 101); border-color: rgb(22, 167, 101);');
    expect(copy.querySelector('img.yE')!.getAttribute('src')).toBe('//ssl.gstatic.com/ui/v1/icons/mail/images/cleardot.gif');
    expect(copy.querySelector('li.brq')!.getAttribute('data-tooltip')).toBe('Archive');
    expect(copy.querySelector('.yW [email]')!.getAttribute('name')).toBe('Ann Lee');
    // Gmail's own row is as it was.
    expect(own.outerHTML).toBe(before);
    expect(doc.querySelectorAll('[data-thread-id]').length).toBe(1);
  });

  it('is made to say what the core says: unread or read', () => {
    const doc = page(list(ROW));
    const copy = copyRow(doc.querySelector<HTMLElement>('tr.zA')!);
    patchRow(copy, facts({ unread: false }), { cursor: false, picked: false });
    expect(copy.className).toBe('zA yO');
    expect(copy.querySelector('.bog > span')!.classList.contains('bqe')).toBe(false);
    expect([...copy.querySelectorAll('.yW [email]')].map((s) => s.className)).toEqual(['yP', 'yP']);
    expect(copy.querySelector('td.xW span > span')!.classList.contains('bq3')).toBe(false);
    patchRow(copy, facts({ unread: true }), { cursor: false, picked: false });
    expect(copy.className).toBe('zA zE');
    expect(copy.querySelector('.bog > span')!.classList.contains('bqe')).toBe(true);
    expect([...copy.querySelectorAll('.yW [email]')].map((s) => s.className)).toEqual(['zF', 'zF']);
    expect(copy.querySelector('td.xW span > span')!.classList.contains('bq3')).toBe(true);
  });

  it("keeps each sender's name as Gmail had it in an unread conversation: bold only for the ones whose mail is unread", () => {
    // Ann's mail was read, Bo's is new: Gmail has only Bo in bold.
    const doc = page(list(ROW.replace('<span class="zF" email="ann@example.com"', '<span class="yP" email="ann@example.com"')));
    const copy = copyRow(doc.querySelector<HTMLElement>('tr.zA')!);
    const names = () => [...copy.querySelectorAll('.yW [email]')].map((s) => s.className);
    patchRow(copy, facts({ unread: true }), { cursor: true, picked: false });
    expect(names()).toEqual(['yP', 'zF']);
    // Read (the email was opened): none is in bold.
    patchRow(copy, facts({ unread: false }), { cursor: true, picked: false });
    expect(names()).toEqual(['yP', 'yP']);
    // Unread again, as Gmail's row had it: the names as Gmail had them.
    patchRow(copy, facts({ unread: true }), { cursor: false, picked: false });
    expect(names()).toEqual(['yP', 'zF']);
  });

  it('sets every name in bold when it is not Gmail that said "unread": Gmail\'s row was read when it was copied', () => {
    const doc = page(list(ROW.replace('class="zA zE"', 'class="zA yO"').replaceAll('<span class="zF"', '<span class="yP"')));
    const copy = copyRow(doc.querySelector<HTMLElement>('tr.zA')!);
    const names = () => [...copy.querySelectorAll('.yW [email]')].map((s) => s.className);
    patchRow(copy, facts({ unread: false }), { cursor: false, picked: false });
    expect(names()).toEqual(['yP', 'yP']);
    patchRow(copy, facts({ unread: true }), { cursor: false, picked: false });
    expect(names()).toEqual(['zF', 'zF']);
  });

  it('is made to say what the core says of its star, drawn and called as Gmail does it, before Gmail has', () => {
    const doc = page(list(ROW));
    const copy = copyRow(doc.querySelector<HTMLElement>('tr.zA')!);
    const star = copy.querySelector('td.apU span')!;
    const says = () => [star.className, star.getAttribute('aria-label'), star.getAttribute('title'), star.getAttribute('data-tooltip')];
    patchRow(copy, facts({ starred: true }), { cursor: false, picked: false });
    expect(says()).toEqual(['T-KT T-KT-Jp', 'Starred', 'Starred', 'Starred']);
    patchRow(copy, facts({ starred: false }), { cursor: false, picked: false });
    expect(says()).toEqual(['aXw T-KT', 'Not starred', 'Not starred', 'Not starred']);
  });

  it('is not called starred while its star is off, nor the other way round, though Gmail says so for 2s more', () => {
    for (const [cls, says, right, starred] of [['aXw T-KT', 'Starred', 'Not starred', false], ['aXw T-KT', 'Starred with "blue-star"', 'Not starred', false], ['T-KT T-KT-Jp', 'Not starred', 'Starred', true], ['T-KT xg', 'Starred with "blue-star"', 'Starred with "blue-star"', true]] as const) {
      const doc = page(list(ROW.replace(/<span id=":2e".*?<\/span>/, `<span class="${cls}" aria-label='${says}' data-tooltip='${says}' role="button"></span>`)));
      const copy = copyRow(doc.querySelector<HTMLElement>('tr.zA')!);
      patchRow(copy, facts({ starred }), { cursor: false, picked: false });
      const star = copy.querySelector('td.apU span')!;
      expect([star.className, star.getAttribute('aria-label'), star.getAttribute('data-tooltip')]).toEqual([cls, right, right]);
    }
  });

  it("keeps the kind of star Gmail's row had, which may be another than the yellow one, and has it back when a star that was taken off is put on again", () => {
    const blue = `<span class="T-KT xg" aria-label='Starred with "blue-star"' role="button"></span>`;
    const doc = page(list(ROW.replace(/<span id=":2e".*?<\/span>/, blue)));
    const copy = copyRow(doc.querySelector<HTMLElement>('tr.zA')!);
    const star = copy.querySelector('td.apU span')!;
    const says = () => [star.className, star.getAttribute('aria-label'), star.hasAttribute('title')];
    patchRow(copy, facts({ starred: true }), { cursor: true, picked: false });
    expect(says()).toEqual(['T-KT xg', 'Starred with "blue-star"', false]);
    patchRow(copy, facts({ starred: false }), { cursor: true, picked: false });
    expect(says()).toEqual(['aXw T-KT', 'Not starred', false]);
    patchRow(copy, facts({ starred: true }), { cursor: true, picked: false });
    expect(says()).toEqual(['T-KT xg', 'Starred with "blue-star"', false]);
  });

  it("carries our screen's marks the way Gmail marks its own rows: the cursor and the tick", () => {
    const doc = page(list(ROW));
    const copy = copyRow(doc.querySelector<HTMLElement>('tr.zA')!);
    patchRow(copy, facts(), { cursor: true, picked: true });
    expect(copy.classList.contains('btb')).toBe(true);
    expect(copy.querySelector('td.PF')!.classList.contains('PE')).toBe(true);
    expect(copy.classList.contains('x7')).toBe(true);
    const box = copy.querySelector('.oZ-jc')!;
    expect(box.classList.contains('T-Jo-Jp')).toBe(true);
    expect(box.getAttribute('aria-checked')).toBe('true');
    patchRow(copy, facts(), { cursor: false, picked: false });
    expect(copy.className).toBe('zA zE');
    expect(copy.querySelector('td.PF')!.className).toBe('PF xY');
    expect(box.className).toBe('oZ-jc T-Jo J-J5-Ji');
    expect(box.getAttribute('aria-checked')).toBe('false');
  });

  /** A row with the four buttons a row of Gmail's has: the one that marks it is in the page's language. */
  const withButtons = (mark: string) => ROW.replace('<li><a href="https://example.com/out">out</a></li>', `${mark}<li class="bqX brv" data-tooltip="Snooze"></li>`);
  const READ = '<li class="bqX brr" data-tooltip="읽은 상태로 표시"></li>';
  const UNREAD = '<li class="bqX SHFPQe" data-tooltip="읽지 않은 상태로 표시"></li>';

  it("has the button that marks it for the state the core says, in Gmail's own words where Gmail's row had that one", () => {
    for (const [mark, had, cls, words, other, name] of [
      [READ, true, 'bqX brr', '읽은 상태로 표시', 'bqX SHFPQe', 'Mark as unread'],
      [UNREAD, false, 'bqX SHFPQe', '읽지 않은 상태로 표시', 'bqX brr', 'Mark as read'],
    ] as const) {
      const row = had ? withButtons(mark) : withButtons(mark).replace('class="zA zE"', 'class="zA yO"');
      const copy = copyRow(page(list(row)).querySelector<HTMLElement>('tr.zA')!);
      const li = copy.querySelectorAll('ul.bqY > li')[2]!;
      const says = () => [li.className, li.getAttribute('data-tooltip')];
      patchRow(copy, facts({ unread: had }), { cursor: false, picked: false });
      expect(says()).toEqual([cls, words]);
      patchRow(copy, facts({ unread: !had }), { cursor: false, picked: false });
      expect(says()).toEqual([other, name]);
      patchRow(copy, facts({ unread: had }), { cursor: false, picked: false });
      expect(says()).toEqual([cls, words]);
      // The others are the same on every row.
      expect([...copy.querySelectorAll('ul.bqY > li')].map((x) => x.className)).toEqual(['bqX brq', 'bqX bru', cls, 'bqX brv']);
    }
  });

  it("shows its buttons while the mouse is on it, and not because it was on Gmail's own row", () => {
    const own = page(list(ROW.replace('class="zA zE"', 'class="zA zE aqw"'))).querySelector<HTMLElement>('tr.zA')!;
    const copy = copyRow(own);
    expect([own.className, copy.className]).toEqual(['zA zE aqw', 'zA zE']);
    showButtons(copy, true);
    // Whatever else is said of it meanwhile.
    patchRow(copy, facts({ unread: false }), { cursor: true, picked: true });
    expect(copy.classList.contains('aqw')).toBe(true);
    showButtons(copy, false);
    expect(copy.classList.contains('aqw')).toBe(false);
  });

  it('tells what the button a click landed on does, and that it is no change for Snooze, between the buttons, or anywhere else on the row', () => {
    const copy = copyRow(page(list(withButtons(READ))).querySelector<HTMLElement>('tr.zA')!);
    const at = (sel: string) => changeAt(copy.querySelector(sel)!);
    expect([at('li.brq'), at('li.bru'), at('li.brr')]).toEqual([{ type: 'archive' }, { type: 'trash' }, { type: 'read', on: true }]);
    patchRow(copy, facts({ unread: false }), { cursor: false, picked: false });
    expect(at('li.SHFPQe')).toEqual({ type: 'read', on: false });
    expect([at('li.brv'), at('ul.bqY'), at('td.bq4'), at('.bog'), at('.T-KT')]).toEqual([null, null, null, null, null]);
    for (const sel of ['li.brq', 'li.brv', 'ul.bqY']) expect(partOf(copy.querySelector(sel)!), sel).toBe('action');
  });

  it('tells which part of it a click landed on', () => {
    const doc = page(list(ROW));
    const copy = copyRow(doc.querySelector<HTMLElement>('tr.zA')!);
    expect(partOf(copy.querySelector('.T-Jo-auh')!)).toBe('tick');
    expect(partOf(copy.querySelector('.oZ-x3')!)).toBe('tick');
    expect(partOf(copy.querySelector('.T-KT')!)).toBe('star');
    expect(partOf(copy.querySelector('li.brq')!)).toBe('action');
    expect(partOf(copy.querySelector('.bog span')!)).toBe('row');
    expect(partOf(copy.querySelector('.yW [email]')!)).toBe('row');
    expect(partOf(copy)).toBe('row');
  });
});

describe("the frame of our list, after Gmail's", () => {
  const chain = (root: HTMLElement, body: HTMLElement): string[] => {
    const out: string[] = [];
    for (let el: HTMLElement | null = body; el; el = el === root ? null : el.parentElement) out.unshift(el.tagName === 'DIV' ? el.className : el.tagName.toLowerCase() + (el.className ? '.' + el.className : ''));
    return out;
  };

  it("has the elements Gmail's rows stand in, with their classes, down to the table, and nothing else of the view", () => {
    const doc = page(list(ROW));
    const frame = copyFrame(view(doc))!;
    expect(chain(frame.root, frame.body)).toEqual(['bGI nH oy8Mbf S4', 'Nr UI vy S2', 'Nu tf aZ6', 'ae4 UI', 'Cp', '', 'table.F cf zt', 'tbody']);
    expect(frame.scroller.className).toBe('Nu tf aZ6');
    // No toolbar, no count, no rows, and nothing Gmail could find it by.
    expect(frame.root.querySelector('[act], .Dj, tr')).toBeNull();
    expect([frame.root, ...frame.root.querySelectorAll('*')].flatMap((el) => el.getAttributeNames().filter((n) => n !== 'class' && n !== 'style'))).toEqual([]);
    expect(frame.root.getAttribute('role')).toBeNull();
    // The columns of Gmail's table come along: they size the cells.
    expect([...frame.root.querySelectorAll('colgroup > col')].map((c) => c.className)).toEqual(['k0vOLb', 'Ci']);
    expect(frame.body.parentElement!.firstElementChild!.tagName).toBe('COLGROUP');
    // Gmail's own view is untouched.
    expect(view(doc).querySelectorAll('tr.zA').length).toBe(1);
  });

  it("is sized by itself, not by the sizes Gmail's script wrote on its own: it fills its place, and the list part scrolls", () => {
    const doc = page(list(ROW));
    const frame = copyFrame(view(doc))!;
    expect(frame.scroller.style.overflowY).toBe('auto');
    expect(frame.scroller.style.height).toBe('auto');
    expect(parseFloat(frame.scroller.style.minHeight)).toBe(0);
    for (let el = frame.scroller.parentElement; el; el = el.parentElement) {
      expect(el.style.display).toBe('flex');
      expect(el.style.flexDirection).toBe('column');
      expect(parseFloat(el.style.minHeight)).toBe(0);
    }
    // Below the part that scrolls nothing is set: Gmail's own style sheet lays the rows out.
    expect(frame.scroller.firstElementChild!.getAttribute('style')).toBeNull();
  });

  it("follows Gmail's split layout, without the pane and the divider", () => {
    const doc = page(list(ROW, true));
    expect(isSplit(view(doc))).toBe(true);
    const frame = copyFrame(view(doc))!;
    // (Whether Gmail's own list was marked narrow at that moment is left out: ours has its own word on it.)
    expect(chain(frame.root, frame.body)).toEqual(['bGI nH oy8Mbf S4', 'Nr UI Nm vy', 'Nu tf aZ6', 'ae4', 'Cp', '', 'table.F cf zt', 'tbody']);
    expect(frame.root.querySelector('.Nt, .S3')).toBeNull();
    // Nothing of the sizes Gmail's script wrote on its own list.
    expect(frame.scroller.style.flexGrow).toBe('1');
    expect(frame.scroller.style.height).toBe('auto');
    expect(isSplit(view(page(list(ROW))))).toBe(false);
  });

  it('draws its rows narrow, on three lines, or on one, as it is told: not as Gmail had its own list at the moment of the copy', () => {
    for (const split of [true, false]) {
      const frame = copyFrame(view(page(list(ROW, split))))!;
      expect(isNarrow(frame), String(split)).toBe(false);
      narrowFrame(frame, true);
      expect(isNarrow(frame)).toBe(true);
      expect(frame.root.querySelector('.ae4.Zs')).not.toBeNull();
      narrowFrame(frame, false);
      expect(isNarrow(frame)).toBe(false);
      expect(frame.root.querySelector('.Zs')).toBeNull();
    }
  });

  it('is the same after an empty inbox, where Gmail has a table of another kind in its place, and none before there is either', () => {
    const says = '<table class="cf TB"><tbody><tr class="TD"><td class="TC">No new mail!</td></tr></tbody></table>';
    const empty = list(ROW).replace(/<table[^]*<\/table>/, says);
    const chain = (html: string): string[] => {
      const { root } = copyFrame(view(page(html)))!;
      return [root, ...root.querySelectorAll('*')].filter((e) => !e.matches('colgroup, col')).map((e) => `${e.tagName} ${e.className} ${(e as HTMLElement).style.cssText}`);
    };
    expect(chain(empty)).toEqual(chain(list(ROW)));
    expect(chain(empty).filter((e) => /^(TABLE|T)/.test(e))).toEqual(['TABLE F cf zt ', 'TBODY  ']);
    expect(copyFrame(view(page(list(ROW).replace(/<table[^]*<\/table>/, ''))))).toBeNull();
  });
});

describe('where a row of our list stands', () => {
  /** A frame whose part in sight is 300 high from 100 down the page, with a row at `top` that is `height` high. */
  function scene(top: number, height = 40) {
    const frame = copyFrame(view(page(list(ROW))))!;
    const row = frame.body.ownerDocument.createElement('tr');
    frame.body.append(row);
    let scrolled = 0;
    Object.defineProperty(frame.scroller, 'scrollTop', { get: () => scrolled, set: (v: number) => (scrolled = v) });
    Object.defineProperty(frame.scroller, 'clientHeight', { value: 300 });
    frame.scroller.getBoundingClientRect = () => ({ top: 100, bottom: 400 }) as DOMRect;
    // The row moves up the page as the list is scrolled down.
    row.getBoundingClientRect = () => ({ top: top - scrolled, bottom: top - scrolled + height }) as DOMRect;
    return { frame, row, scrolled: () => scrolled };
  }

  it('is told from the top of the part in sight', () => {
    const s = scene(180);
    expect(placeOf(s.frame, s.row)).toBe(80);
  });

  it('is brought into sight by scrolling our list, no further than it takes, and not at all when it is in sight', () => {
    const inSight = scene(180);
    reveal(inSight.frame, inSight.row);
    expect(inSight.scrolled()).toBe(0);
    // Below the part in sight: its bottom comes to the bottom.
    const below = scene(450);
    reveal(below.frame, below.row);
    expect(below.scrolled()).toBe(90);
    // Above it: its top comes to the top.
    const above = scene(40);
    reveal(above.frame, above.row);
    expect(above.scrolled()).toBe(-60);
    // Higher than the part in sight: its top is what is shown.
    const tall = scene(350, 400);
    reveal(tall.frame, tall.row);
    expect(tall.scrolled()).toBe(250);
  });

  it('is brought into sight with the heading over it when it is the first row of a card', () => {
    const first = (top: number) => {
      const s = scene(top);
      s.row.setAttribute(FIRST, 'next');
      return s;
    };
    // Above the part in sight: the heading, 44px of it, comes to the top.
    const above = first(40);
    reveal(above.frame, above.row);
    expect(above.scrolled()).toBe(-104);
    // Below it, the row comes to the bottom, and the heading is in sight above it.
    const below = first(450);
    reveal(below.frame, below.row);
    expect(below.scrolled()).toBe(90);
    // In sight, with the heading cut off: the heading comes too when the user went to that row, and not else.
    const cut = first(120);
    reveal(cut.frame, cut.row);
    holdPlace(cut.frame, cut.row, 20);
    expect(cut.scrolled()).toBe(0);
    reveal(cut.frame, cut.row, true);
    expect(cut.scrolled()).toBe(-24);
    // Any other row has none.
    const other = scene(120);
    reveal(other.frame, other.row, true);
    expect(other.scrolled()).toBe(0);
  });

  it('is kept when the rows above it change their height', () => {
    const s = scene(180);
    const at = placeOf(s.frame, s.row);
    // The rows above are now twice as high: the row stands 120 further down.
    s.row.getBoundingClientRect = () => ({ top: 300 - s.scrolled(), bottom: 380 - s.scrolled() }) as DOMRect;
    holdPlace(s.frame, s.row, at);
    expect(s.scrolled()).toBe(120);
    expect(placeOf(s.frame, s.row)).toBe(at);
  });

  it('is where it stands in the list, not where it shows on its way there: a row that glides is not scrolled after', () => {
    // It stands at the bottom of the part in sight, and shows 40 further down, half out of it.
    const s = scene(380);
    s.frame.body.ownerDocument.body.append(s.frame.root);
    s.row.setAttribute(GLIDES, '');
    s.row.style.transform = 'matrix(1, 0, 0, 1, 0, 40)';
    expect(placeOf(s.frame, s.row)).toBe(240);
    reveal(s.frame, s.row);
    expect(s.scrolled()).toBe(0);
    // Its way over, or not marked as gliding: it is where it shows.
    s.row.style.transform = 'none';
    expect(placeOf(s.frame, s.row)).toBe(280);
  });
});

describe('which rows of our list are drawn', () => {
  /**
   * A frame whose part in sight is 300 high from 100 down the page, with `n` rows of ours in it, each `high`
   * (40 on one line), with 10px of padding above and below what is in it.
   */
  function scene(n: number) {
    const frame = copyFrame(view(page(list(ROW))))!;
    const doc = frame.body.ownerDocument;
    doc.body.append(frame.root);
    let scrolled = 0;
    let high = 40;
    let onShow = true;
    let tops: number[] | null = null;
    /** Whether that row was drawn, and told no height, each time the height of a row was read. */
    const reads: boolean[] = [];
    Object.defineProperty(frame.scroller, 'scrollTop', { get: () => scrolled, set: (v: number) => (scrolled = v) });
    Object.defineProperty(frame.scroller, 'clientHeight', { get: () => (onShow ? 300 : 0) });
    frame.scroller.getBoundingClientRect = () => ({ top: 100, bottom: 400, height: 300 }) as DOMRect;
    const rows = Array.from({ length: n }, (_, i) => {
      const row = doc.createElement('tr');
      row.style.setProperty('padding-top', '10px');
      row.style.setProperty('padding-bottom', '10px');
      row.getBoundingClientRect = () => {
        reads.push(!frame.root.classList.contains(SIZED) || row.hasAttribute(NEAR));
        const top = 100 + (tops ? tops[i]! : i * high) - scrolled;
        return (onShow ? { top, bottom: top + high, height: high } : { top: 0, bottom: 0, height: 0 }) as DOMRect;
      };
      frame.body.append(row);
      return row;
    });
    /** The rows said to be drawn: the first and the last of them, counted from the top. */
    const near = (): string => {
      const at = rows.map((r, i) => (r.hasAttribute(NEAR) ? i : -1)).filter((i) => i >= 0);
      return at.every((v, i) => v === at[0]! + i) ? `${at[0] ?? 'none'}-${at[at.length - 1] ?? 'none'}` : at.join(' ');
    };
    return {
      frame,
      rows,
      near,
      reads,
      scroll: (v: number) => (scrolled = v),
      scrolled: () => scrolled,
      narrow: (on: boolean) => (high = on ? 80 : 40),
      /** The rows stand so far down the list from now on, and not each right under the one above. */
      stand: (at: number[]) => (tops = at),
      show: (on: boolean) => (onShow = on),
      counted: () => (isSized(frame) ? frame.root.style.getPropertyValue(ROW_INNER) : 'every row drawn'),
    };
  }

  it('reads how high a row is off the first one, which is drawn for the read: what is in it, without its padding', () => {
    const s = scene(30);
    expect(s.counted()).toBe('every row drawn');
    sizeRows(s.frame);
    expect(s.counted()).toBe('20px');
    // The rows are narrow now, and twice as high: read again, with that row drawn and told no height meanwhile.
    s.narrow(true);
    s.reads.length = 0;
    sizeRows(s.frame);
    expect(s.counted()).toBe('60px');
    expect(s.reads).toEqual([true]);
  });

  it('reads with it where in its line a row puts what stands in it, for the cells to be told outright (look.ts)', () => {
    const s = scene(30);
    expect(s.frame.root.style.getPropertyValue(ROW_ALIGN)).toBe('');
    s.rows[0]!.style.setProperty('vertical-align', 'middle');
    sizeRows(s.frame);
    expect(s.frame.root.style.getPropertyValue(ROW_ALIGN)).toBe('middle');
    // Whatever the row has: it is the row's own that its cells took.
    s.rows[0]!.style.setProperty('vertical-align', 'top');
    sizeRows(s.frame);
    expect(s.frame.root.style.getPropertyValue(ROW_ALIGN)).toBe('top');
  });

  it('draws no other row for that, however long our list is', () => {
    const s = scene(500);
    sizeRows(s.frame);
    s.scroll(400 * 40);
    drawNear(s.frame);
    /** How many rows are drawn each time the height of one is read. */
    const drawn: number[] = [];
    const first = s.rows[0]!;
    const read = first.getBoundingClientRect;
    first.getBoundingClientRect = () => (drawn.push(isSized(s.frame) ? s.rows.filter((r) => r.hasAttribute(NEAR)).length : s.rows.length), read());
    s.narrow(true);
    sizeRows(s.frame);
    // (The ones that stood in sight, three above and below them, and the first.)
    expect(drawn).toEqual([15]);
  });

  it('goes by no height while there is none to read: our list is not on show, or has no row', () => {
    const s = scene(30);
    s.show(false);
    sizeRows(s.frame);
    expect(s.counted()).toBe('every row drawn');
    // A height that was known is not gone by either: the rows may have another one when the list is back.
    s.show(true);
    sizeRows(s.frame);
    s.show(false);
    sizeRows(s.frame);
    expect(s.counted()).toBe('every row drawn');
    const empty = scene(0);
    sizeRows(empty.frame);
    expect(empty.counted()).toBe('every row drawn');
  });

  it('says of the rows in sight, and of three above and below them, that they are drawn, and of no other', () => {
    const s = scene(60);
    sizeRows(s.frame);
    // At the top: rows 0 to 7 stand in sight (the eighth only in part).
    drawNear(s.frame);
    expect(s.near()).toBe('0-10');
    // Scrolled by ten rows: the word is taken back from the rows that are far above now.
    s.scroll(400);
    drawNear(s.frame);
    expect(s.near()).toBe('7-20');
    // Scrolled to between two rows: both the one cut at the top and the one cut at the bottom count as in sight.
    s.scroll(430);
    drawNear(s.frame);
    expect(s.near()).toBe('7-21');
    // At the end of the list.
    s.scroll(60 * 40 - 300);
    drawNear(s.frame);
    expect(s.near()).toBe('49-59');
    // Narrow rows are twice as high: half as many stand in sight.
    s.narrow(true);
    sizeRows(s.frame);
    s.scroll(800);
    drawNear(s.frame);
    expect(s.near()).toBe('7-16');
  });

  it('says so of the rows that stand in sight after rows left the list or came into it', () => {
    const s = scene(60);
    sizeRows(s.frame);
    s.scroll(400);
    drawNear(s.frame);
    const was = s.rows.filter((r) => r.hasAttribute(NEAR));
    // The first twenty rows leave (the scene's rows stand where they are told: the ones left move up by hand).
    const left = s.rows.splice(0, 20);
    for (const r of left) r.remove();
    s.rows.forEach((row, i) => {
      row.getBoundingClientRect = () => ({ top: 100 + i * 40 - s.scrolled(), bottom: 140 + i * 40 - s.scrolled(), height: 40 }) as DOMRect;
    });
    drawNear(s.frame);
    expect(s.near()).toBe('7-20');
    // Other rows than before: the ones that were in sight are far above now, and drawn by the browser or not.
    expect(was.filter((r) => r.isConnected && r.hasAttribute(NEAR)).length).toBe(0);
  });

  it('knows of the headings and gaps between the rows of a list in cards', () => {
    const s = scene(60);
    const card = (id: string, rows: number) => ({ id, name: id, rows });
    s.frame.cards = [card('a', 20), card('b', 3), card('c', 37)];
    // Each card's first row has the heading above it, and the end of the card before it: worked out by hand.
    s.stand(s.rows.map((_, i) => i * 40 + (i < 20 ? 44 : i < 23 ? 112 : 180)));
    sizeRows(s.frame);
    expect(s.frame.root.style.getPropertyValue(ROW_HIGH)).toBe('40px');
    // At the top: 44 to 300 has rows 0 to 6.
    drawNear(s.frame);
    expect(s.near()).toBe('0-9');
    // Row 22 is the last of the second card and ends at 1032, row 23 the first of the last one and begins at 1100.
    s.scroll(1035);
    drawNear(s.frame);
    expect(s.near()).toBe('20-31');
    s.scroll(1010);
    drawNear(s.frame);
    expect(s.near()).toBe('19-31');
    // At the end of the list, 24px under the last row.
    s.scroll(59 * 40 + 180 + 40 + 24 - 300);
    drawNear(s.frame);
    expect(s.near()).toBe('50-59');
  });

  it('says nothing while the height of a row is not known, or while our list is not on show', () => {
    const s = scene(60);
    drawNear(s.frame);
    expect(s.near()).toBe('none-none');
    sizeRows(s.frame);
    drawNear(s.frame);
    expect(s.near()).toBe('0-10');
    // Not on show: nothing stands anywhere. What was said stays said.
    s.show(false);
    s.scroll(400);
    drawNear(s.frame);
    expect(s.near()).toBe('0-10');
  });

  it('draws at once the rows that stand in sight after a row was brought into sight', () => {
    const s = scene(60);
    sizeRows(s.frame);
    drawNear(s.frame);
    // The row 40 down the list: far out of sight, and not drawn by our word.
    expect(s.rows[40]!.hasAttribute(NEAR)).toBe(false);
    reveal(s.frame, s.rows[40]!);
    expect(s.scrolled()).toBe(41 * 40 - 300);
    expect(s.near()).toBe('30-43');
    // And where a row is held in its place after the rows changed their height.
    s.narrow(true);
    sizeRows(s.frame);
    holdPlace(s.frame, s.rows[40]!, 100);
    expect(placeOf(s.frame, s.rows[40]!)).toBe(100);
    expect(s.near()).toBe('35-45');
  });
});
