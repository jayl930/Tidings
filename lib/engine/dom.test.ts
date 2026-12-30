/**
 * Reading Gmail's page. The markup here is Gmail's own as it was looked up
 * live (2026-12-23), written out by hand: the classes and attributes the
 * reading goes by, in the places Gmail has them.
 */
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import { accountOf, accountSlot, cleanHash, cursorRow, firstOutside, headOf, headStars, isList, isOn, isTicked, listButton, loadingNotice, mainView, menusOf, moveMenu, notice, OUR_LIST, OUR_NOTICE, outside, pageHash, pageOf, pagerOf, readerButton, readFound, readRow, readRows, refreshButton, rowButton, rowEls, showsLoading, starOf, subjectIn, systemNames, tickBox, where, wordsOf } from './dom';

function page(body: string): Document {
  const win = new Window({ url: 'https://mail.google.com/mail/u/0/' });
  win.document.body.innerHTML = body;
  return win.document as unknown as Document;
}

const SIDEBAR = `<div class="aeN">
  <div class="TO nZ aiq"><div class="TN"><div class="aio"><span class="nU"><a class="J-Ke n0" href="https://mail.google.com/mail/u/0/#inbox">받은편지함</a></span></div></div></div>
  <div class="TO"><div class="TN"><div class="aio"><span class="nU"><a class="J-Ke n0" href="https://mail.google.com/mail/u/0/#starred">별표편지함</a></span></div></div></div>
  <div class="TO"><div class="TN"><div class="aio"><span class="nU"><a class="J-Ke n0" href="https://mail.google.com/mail/u/0/#sent">보낸편지함</a></span></div></div></div>
</div>`;

const chip = (title: string, colour: string, shown = title) =>
  `<div class="ar as"><div class="at" title="${title}" style="background-color: ${colour}; border-color: ${colour};"><div class="au" style="border-color:${colour}"><div class="av" style="color: #04502e">${shown}</div></div></div></div>`;

interface RowSpec {
  id?: string;
  legacy?: string;
  unread?: boolean;
  star?: string;
  chips?: string;
  senders?: string;
  subject?: string;
  important?: string;
  clip?: boolean;
}

const row = (o: RowSpec = {}) => `<tr class="zA ${o.unread ? 'zE' : 'yO'}" role="row" tabindex="-1">
  <td class="PF xY"></td>
  <td class="oZ-x3 xY"><div class="oZ-jc T-Jo J-J5-Ji" role="checkbox" aria-checked="false"></div></td>
  <td class="apU xY">${o.star ?? '<span class="aXw T-KT" aria-label="Not starred" role="button" data-tooltip="Not starred"></span>'}</td>
  <td class="WA xY"><div class="pG" aria-label="${o.important ?? 'Not important'}"><div class="T-ays-a45"></div></div></td>
  <td class="yX xY"><div class="yW">${o.senders ?? '<span class="bA4"><span class="yP" email="ann@example.com" name="Ann Lee">Ann Lee</span></span>'}</div></td>
  <td class="a4W xY" role="gridcell"><div class="xS" role="link"><div class="xT">${o.chips ? `<div class="yi">${o.chips}</div>` : ''}<div class="y6"><span class="bog"><span data-thread-id="#${o.id ?? 'thread-f:1786000000000000001'}" data-legacy-thread-id="${o.legacy ?? '18c92d0d44a48001'}">${o.subject ?? 'Quarterly numbers'}</span></span></div><span class="y2"><span class="Zt">&nbsp;-&nbsp;</span>A first look at the figures</span></div></div></td>
  <td class="yf xY">${o.clip ? '<img class="yE" src="//ssl.gstatic.com/ui/v1/icons/mail/images/cleardot.gif" alt="Attachment">' : ''}</td>
  <td class="xW xY"><span title="Wed, Dec 23, 2026, 9:14 AM"><span>9:14 AM</span></span></td>
  <td class="bq4 xY"><ul class="bqY" role="toolbar"><li class="bqX brq" data-tooltip="Archive"></li><li class="bqX bru" data-tooltip="Delete"></li></ul></td>
</tr>`;

const pager = (text: string) => `<div class="ar5 J-J5-Ji"><span class="Di"><div class="amH J-J5-Ji"><span class="Dj">${text}</span></div></span></div>`;
const NUMBERS = '<span><span class="ts">1</span>–<span class="ts">50</span></span> of <span class="ts">1,234</span>';

const list = (rows: string, o: { count?: string; main?: boolean; ticked?: boolean } = {}) => `<div class="bGI nH oy8Mbf S4"${o.main === false ? ' style="display: none;"' : ' role="main"'}>
  <div class="D E G-atb" gh="tm"><div class="nH aqK">
    <div class="Cq aqL" gh="mtb"><div class="bzn"><div class="G-tF">
      <div class="G-Ni J-J5-Ji"${o.ticked ? ' style="display: none;"' : ''}><div class="T-I J-J5-Ji nu T-I-ax7 L3" role="button" act="20" aria-label="Refresh"><div class="asa"><div class="asf T-I-J3 J-J5-Ji"></div></div></div></div>
    </div></div></div>
    <div class="Cr aqJ">${pager(o.count ?? NUMBERS)}</div>
  </div></div>
  <div class="Nr UI vy S2"><div class="Nu tf aZ6"><div class="ae4 UI"><div class="Cp"><div><table class="F cf zt" role="grid"><colgroup><col class="k0vOLb"></colgroup><tbody>${rows}</tbody></table></div></div></div></div></div>
</div>`;

const reader = (id = 'thread-f:1786000000000000001', legacy = '18c92d0d44a48001') => `<div class="nH" role="main"><div class="nH g id"><div class="nH a98 iY"><div class="nH"><div class="V8djrc byY"><div class="nH"><div class="ha"><h2 class="hP" tabindex="-1" data-thread-perm-id="${id}" data-legacy-thread-id="${legacy}">Quarterly numbers</h2></div></div></div></div></div></div></div>`;

const gmail = (views: string) => page(`<div class="vY nq"><div class="vX UC" style="display: none;"><div class="J-J5-Ji"><div class="UD"></div><div class="vh"><div class="J-J5-Ji">Loading...</div></div></div></div></div>${SIDEBAR}<div class="nH bkK"><div class="aeF"><div class="nH">${views}</div></div></div>`);

const one = (doc: Document) => doc.querySelector<HTMLElement>('tr.zA')!;

describe("Gmail's address", () => {
  it('is read without the state Gmail adds to it', () => {
    expect(cleanHash('#inbox')).toBe('inbox');
    expect(cleanHash('inbox?compose=new')).toBe('inbox');
    expect(cleanHash('#inbox/FMfcgzGwJRvf?projector=1')).toBe('inbox/FMfcgzGwJRvf');
  });

  it('is the inbox when there is none at all: Gmail shows its inbox then and writes no address', () => {
    expect(cleanHash('')).toBe('inbox');
    expect(cleanHash('#')).toBe('inbox');
    expect(cleanHash('?compose=new')).toBe('inbox');
    expect(pageOf('')).toBe(1);
    const view = mainView(gmail(list(row())));
    // The list that came on show under no address is the inbox's first page, also once the address says so.
    expect(where(view, '', '')).toEqual({ at: 'list', page: 1, view });
    expect(where(view, '#inbox', '')).toEqual({ at: 'list', page: 1, view });
  });

  it("names a page of the inbox, or does not", () => {
    expect(pageOf('inbox')).toBe(1);
    expect(pageOf('#inbox/p2')).toBe(2);
    expect(pageOf('inbox/p14?compose=new')).toBe(14);
    expect(pageOf('inbox/FMfcgzGwJRvf')).toBeNull();
    expect(pageOf('inbox/p2x')).toBeNull();
    expect(pageOf('sent')).toBeNull();
    expect(pageHash(1)).toBe('inbox');
    expect(pageHash(3)).toBe('inbox/p3');
    expect(pageOf(pageHash(7))).toBe(7);
  });
});

describe('where Gmail is', () => {
  it('is somewhere else when the address is not of the inbox', () => {
    const doc = gmail(list(row()));
    for (const hash of ['#sent', 'search/in%3Ainbox', 'label/Work', 'settings/general', 'all/FMfcgzGwJRvf']) expect(where(mainView(doc), hash, 'inbox').at, hash).toBe('away');
  });

  it("is on an email that is not in the inbox where that was opened here, under all mail's address: not where the user reads it there", () => {
    const view = mainView(gmail(reader()));
    const email = { at: 'reader', id: 'thread-f:1786000000000000001', view };
    expect(where(view, '#all/FMfcgzGwJRvf', 'all/FMfcgzGwJRvf', true)).toEqual(email);
    expect(where(view, '#all/FMfcgzGwJRvf', 'all/FMfcgzGwJRvf', false)).toEqual({ at: 'away' });
    // The list of all mail is Gmail's own at any step, and a list on show under an email's address is on its way out.
    expect(where(mainView(gmail(list(row()))), '#all', 'all', true).at).toBe('away');
    expect(where(mainView(gmail(list(row()))), '#all/FMfcgzGwJRvf', 'inbox', true).at).toBe('none');
  });

  it('is not there yet while no view is on show', () => {
    expect(where(mainView(gmail('')), 'inbox', undefined).at).toBe('none');
    expect(where(mainView(gmail(list(row(), { main: false }))), 'inbox', undefined).at).toBe('none');
  });

  it('is on a page of the inbox when the list on show first came on show under that address', () => {
    const view = mainView(gmail(list(row())));
    expect(where(view, '#inbox', 'inbox')).toEqual({ at: 'list', page: 1, view });
    expect(where(view, 'inbox?compose=new', 'inbox')).toEqual({ at: 'list', page: 1, view });
    expect(where(view, '#inbox/p3', 'inbox/p3')).toEqual({ at: 'list', page: 3, view });
  });

  it('is on its way while the list on show is one that came under another address', () => {
    const view = mainView(gmail(list(row())));
    // Back from Sent, a label or a search: their list stays on screen until the inbox is in, and looks no different.
    expect(where(view, 'inbox', 'sent').at).toBe('none');
    expect(where(view, 'inbox', 'label/Work').at).toBe('none');
    expect(where(view, 'inbox', 'search/in%3Ainbox').at).toBe('none');
    // From one page to the next.
    expect(where(view, 'inbox/p2', 'inbox').at).toBe('none');
    expect(where(view, 'inbox', 'inbox/p2').at).toBe('none');
    expect(where(view, 'inbox/p3', 'inbox/p2').at).toBe('none');
    // A list nobody saw coming.
    expect(where(view, 'inbox', undefined).at).toBe('none');
  });

  it('is on an email when a view that is no list names one', () => {
    const view = mainView(gmail(list(row(), { main: false }) + reader()));
    expect(where(view, '#inbox/FMfcgzGwJRvfgllNhSjnpzlJLtMsxXfg', 'inbox/x')).toEqual({ at: 'reader', id: 'thread-f:1786000000000000001', view });
    // The email is still up while the address is the list's again, and the list while it names an email.
    expect(where(view, 'inbox', 'inbox/x').at).toBe('none');
    expect(where(mainView(gmail(list(row()))), 'inbox/FMfcgzGwJRvf', 'inbox').at).toBe('none');
  });

  it('tells a list from another view', () => {
    expect(isList(mainView(gmail(list(row())))!)).toBe(true);
    expect(isList(mainView(gmail(reader()))!)).toBe(false);
  });
});

describe("Gmail's count over a list", () => {
  it('is three numbers, with whatever Gmail puts between the digits', () => {
    expect(pagerOf(mainView(gmail(list(row())))!)).toEqual({ from: 1, to: 50, total: 1234 });
    const far = '<span><span class="ts">1 051</span>–<span class="ts">1 100</span></span> / <span class="ts">12.345</span>';
    expect(pagerOf(mainView(gmail(list(row(), { count: far })))!)).toEqual({ from: 1051, to: 1100, total: 12345 });
  });

  it('has no total when Gmail does not say how many', () => {
    const many = '<span><span class="ts">1</span>–<span class="ts">50</span></span> of many';
    expect(pagerOf(mainView(gmail(list(row(), { count: many })))!)).toEqual({ from: 1, to: 50, total: null });
  });

  it('is not there over an empty list', () => {
    expect(pagerOf(mainView(gmail(list('', { count: '' })))!)).toBeNull();
  });
});

describe("Gmail's Refresh and its Loading notice", () => {
  it('finds Refresh over the list, and not while rows are ticked', () => {
    expect(refreshButton(mainView(gmail(list(row())))!)?.getAttribute('act')).toBe('20');
    expect(refreshButton(mainView(gmail(list(row(), { ticked: true })))!)).toBeNull();
    expect(refreshButton(mainView(gmail(reader()))!)).toBeNull();
  });

  it('finds the notice, and tells from its class whether it is up', () => {
    expect(loadingNotice(gmail(list(row())))?.className).toBe('vY nq');
    expect(loadingNotice(page('<div><div class="vY"></div></div>'))).toBeNull();
    expect(showsLoading('vY')).toBe(true);
    expect(showsLoading('vY nq')).toBe(false);
    expect(showsLoading('nq vY')).toBe(false);
    expect(showsLoading('vY nqx')).toBe(true);
    expect(showsLoading(null)).toBe(false);
  });
});

describe('what a row says', () => {
  const NAMES = new Set(['Inbox', 'Starred', 'Sent', '받은편지함']);

  it('gives both ids of its conversation', () => {
    const r = readRow(one(gmail(list(row({ id: 'thread-f:1786000000000000123', legacy: '18c92d0d44a4807b' })))), NAMES)!;
    expect(r.id).toBe('thread-f:1786000000000000123');
    expect(r.legacy).toBe('18c92d0d44a4807b');
    expect(r.facts.id).toBe(r.id);
    expect(r.el.tagName).toBe('TR');
  });

  it('is read or unread, in the inbox', () => {
    expect(readRow(one(gmail(list(row({ unread: true })))), NAMES)!.facts).toMatchObject({ unread: true, inbox: true });
    expect(readRow(one(gmail(list(row()))), NAMES)!.facts.unread).toBe(false);
  });

  it('has a star or not, and which', () => {
    const star = (s: string) => readRow(one(gmail(list(row({ star: s })))), NAMES)!.facts;
    expect(readRow(one(gmail(list(row()))), NAMES)!.facts).toMatchObject({ starred: false, star: null });
    expect(star('<span class="T-KT T-KT-Jp" aria-label="Starred" role="button"></span>')).toMatchObject({ starred: true, star: null });
    expect(star(`<span class="T-KT xg" aria-label='Starred with "red-bang"' role="button"></span>`)).toMatchObject({ starred: true, star: 'red-bang' });
    expect(star('<span class="T-KT xg" data-tooltip=\'Starred with "blue-info"\' role="button"></span>')).toMatchObject({ starred: true, star: 'blue-info' });
  });

  it('carries its labels by their whole path, with their colour, and leaves out Gmail\'s own folders in any language', () => {
    const chips = chip('Inbox', '#ddd') + chip('받은편지함', '#ddd') + chip('Projects/Alpha/Design', '#16a765', 'Projects/…/Design') + chip('Work', 'rgb(73, 134, 231)') + chip('Work', '#000');
    const f = readRow(one(gmail(list(row({ chips })))), NAMES)!.facts;
    expect(f.labels).toEqual(['Projects/Alpha/Design', 'Work']);
    expect(f.labelColors).toEqual({ 'Projects/Alpha/Design': '#16a765', Work: 'rgb(73, 134, 231)' });
  });

  it('names who wrote, each once, by the name Gmail has for them', () => {
    const senders = '<span class="bA4"><span class="zF" email="ann@example.com" name="Ann Lee">Ann</span></span>, <span class="bA4"><span class="yP" email="bo@example.com" name="Bo">Bo</span></span> .. <span class="bA4"><span class="zF" email="ann@example.com" name="Ann Lee">Ann</span></span><span class="bx0">3</span>';
    expect(readRow(one(gmail(list(row({ senders })))), NAMES)!.facts.senders).toEqual(['Ann Lee', 'Bo']);
  });

  it('says whether it is marked important and whether it has an attachment', () => {
    expect(readRow(one(gmail(list(row()))), NAMES)!.facts).toMatchObject({ important: false, attachment: false });
    expect(readRow(one(gmail(list(row({ important: 'Important mainly because of the people in the conversation.', clip: true })))), NAMES)!.facts).toMatchObject({ important: true, attachment: true });
  });

  it('does not say whether it is important where Gmail shows no markers, or has them in words we do not know', () => {
    const bare = one(gmail(list(row())));
    bare.querySelector('.pG')!.remove();
    expect(readRow(bare, NAMES)!.facts.important).toBeNull();
    expect(readRow(one(gmail(list(row({ important: 'Nicht wichtig' })))), NAMES)!.facts.important).toBeNull();
  });

  it('has its subject', () => {
    expect(readRow(one(gmail(list(row({ subject: 'Re: lunch &amp; plans' })))), NAMES)!.facts.subject).toBe('Re: lunch & plans');
  });

  it('is not a conversation when it carries no ids', () => {
    const doc = gmail(list('<tr class="zA yO"><td class="xY"><span class="bog"><span>An ad</span></span></td></tr>'));
    expect(readRow(one(doc), NAMES)).toBeNull();
    expect(readRows(mainView(doc)!, NAMES)).toEqual([]);
  });
});

describe('the rows of a list', () => {
  it('are read top to bottom, a conversation once', () => {
    const rows = row({ id: 'thread-f:3' }) + row({ id: 'thread-f:1', unread: true }) + row({ id: 'thread-f:3' }) + row({ id: 'thread-f:2' });
    const doc = gmail(list(rows));
    expect(rowEls(mainView(doc)!).length).toBe(4);
    expect(readRows(mainView(doc)!, new Set()).map((r) => r.id)).toEqual(['thread-f:3', 'thread-f:1', 'thread-f:2']);
  });

  it('are those of the view asked for, not of a list Gmail keeps hidden', () => {
    const doc = gmail(list(row({ id: 'thread-f:1' }), { main: false }) + list(row({ id: 'thread-f:9' })));
    expect(readRows(mainView(doc)!, new Set()).map((r) => r.id)).toEqual(['thread-f:9']);
  });
});

describe('ticked rows', () => {
  it('are known by their class or by what their box says, and the box is found in the row', () => {
    const [tr] = rowEls(mainView(gmail(list(row())))!);
    expect(isTicked(tr!)).toBe(false);
    tickBox(tr!)!.setAttribute('aria-checked', 'true');
    expect(isTicked(tr!)).toBe(true);
    tickBox(tr!)!.setAttribute('aria-checked', 'false');
    tr!.classList.add('x7');
    expect(isTicked(tr!)).toBe(true);
  });

  it("have their buttons in the list's toolbar, there to be pressed while their group is on show", () => {
    const button = (act: number, style = '') => `<div class="G-Ni J-J5-Ji"${style}><div class="T-I J-J5-Ji" act="${act}" role="button"></div></div>`;
    const view = page(`<div role="main"><div class="G-atb">${button(7)}${button(1, ' style="display: none;"')}${button(2)}${button(2)}</div></div>`).querySelector<HTMLElement>('[role="main"]')!;
    expect(listButton(view, 'archive')?.getAttribute('act')).toBe('7');
    expect(listButton(view, 'read')).toBeNull();
    // Two of a kind: there is no telling which.
    expect(listButton(view, 'unread')).toBeNull();
  });

  it("have only the one of Mark as read and Mark as unread that is not hidden itself: its group is on show either way", () => {
    const button = (act: number, hidden = false) => `<div class="G-Ni J-J5-Ji"><div class="T-I J-J5-Ji" act="${act}" role="button"${hidden ? ' style="display: none;"' : ''}></div></div>`;
    const view = page(`<div role="main"><div class="G-atb">${button(7)}${button(1, true)}${button(2)}</div></div>`).querySelector<HTMLElement>('[role="main"]')!;
    expect([listButton(view, 'archive'), listButton(view, 'read'), listButton(view, 'unread')].map((b) => b?.getAttribute('act') ?? null)).toEqual(['7', null, '2']);
  });
});

describe("Gmail's Delete", () => {
  const button = (act: number) => `<div class="G-Ni J-J5-Ji"><div class="T-I J-J5-Ji" act="${act}" role="button"></div></div>`;
  /** Gmail's page with these buttons over its list and over its reader, and a row in the list. */
  const at = (...acts: number[]) => page(`<div class="aeH"><div class="G-atb"><div gh="mtb">${acts.map(button).join('')}</div></div></div><div role="main"><div class="G-atb">${acts.map(button).join('')}</div><table class="F cf zt"><tbody>${row()}</tbody></table></div>`);

  it('is a button of each row, of the toolbar over a list and of the one over the reader', () => {
    const doc = at(7, 9, 10, 2);
    expect(rowButton(one(doc), 'trash')?.getAttribute('data-tooltip')).toBe('Delete');
    expect(listButton(mainView(doc)!, 'trash')?.getAttribute('act')).toBe('10');
    expect(readerButton(doc, 'trash')?.getAttribute('act')).toBe('10');
  });

  it('has Move to Inbox beside it in the reader where that has it', () => {
    expect(readerButton(at(7, 10, 2, 8), 'inbox')?.getAttribute('act')).toBe('8');
    expect(readerButton(at(7, 10, 2), 'inbox')).toBeNull();
  });

  it('is never the one that deletes for good, which stands in its place in the Trash view', () => {
    const doc = at(7, 17, 2);
    expect([listButton(mainView(doc)!, 'trash'), readerButton(doc, 'trash')]).toEqual([null, null]);
  });
});

describe('the head of an email', () => {
  const chip = (name: string) => `<div class="ahR"><span class="wYeeg"><div><div class="hN" data-name="${name}">${name.split('/').pop()}</div></div></span><span class="wYeeg"><div><div class="hO">x</div></div></span></div>`;
  const head = (chips: string[], more = '') => page(`${more}<div role="main"><div class="ha"><h2 class="hP" data-thread-perm-id="thread-f:1"> Lunch </h2><div>${chips.map(chip).join('')}</div></div></div>`);
  const of = (...chips: string[]) => headOf(mainView(head(chips))!);

  it('says where the conversation is, and its labels by their whole paths', () => {
    expect(of('Inbox', 'A', 'C/x')).toEqual({ inbox: true, trash: false, labels: ['A', 'C/x'] });
    expect(of('Trash', 'A')).toEqual({ inbox: false, trash: true, labels: ['A'] });
    // Archived: no chip says so.
    expect(of('A')).toEqual({ inbox: false, trash: false, labels: ['A'] });
    expect(subjectIn(mainView(head([]))!)).toBe('Lunch');
  });

  it("none of Gmail's own folders or categories is a label, in the page's language neither", () => {
    expect(of('Inbox', 'Sent', 'Starred', 'Updates', 'A')!.labels).toEqual(['A']);
    expect(headOf(mainView(head(['받은편지함', '보낸편지함', 'A'], SIDEBAR))!)).toEqual({ inbox: true, trash: false, labels: ['A'] });
  });

  it('is not there where no email is up', () => {
    expect(headOf(mainView(page('<div role="main"></div>'))!)).toBeNull();
  });
});

describe('the stars in the heads of an email', () => {
  it('are told by their class too: one that is not on says nothing at all there, where a row has a mark for that', () => {
    const stars = headStars(mainView(page('<div role="main"><span class="T-KT"></span><span class="T-KT byM xg"></span><span class="aXw T-KT"></span><span class="T-KT byM T-KT-Jp"></span></div>'))!);
    expect(stars.map(isOn)).toEqual([false, true, false, true]);
  });
});

describe("a row's star", () => {
  const NONE = '<span class="aXw T-KT" aria-label="Not starred" role="button"></span>';
  const YELLOW = '<span class="T-KT T-KT-Jp" aria-label="Starred" role="button"></span>';
  const OTHER = `<span class="T-KT xg" aria-label='Starred with "blue-star"' role="button"></span>`;

  it('is told by its class: none, or one, of whatever kind', () => {
    const rows = rowEls(mainView(gmail(list([NONE, YELLOW, OTHER].map((star) => row({ star })).join(''))))!);
    expect(rows.map((tr) => readRow(tr, new Set())!.facts.starred)).toEqual([false, true, true]);
  });

  it('is part of what a row says in words, by the name it has: that one follows the star itself late', () => {
    const tr = one(gmail(list(row({ star: YELLOW.replace('"Starred"', '"Not starred"') }))));
    const before = wordsOf(tr);
    expect(before).toContain('Quarterly numbers');
    starOf(tr)!.setAttribute('aria-label', 'Starred');
    expect(wordsOf(tr)).not.toBe(before);
    // A row with no star at all has its text.
    starOf(tr)!.remove();
    expect(starOf(tr)).toBeNull();
    expect(wordsOf(tr)).toContain('Quarterly numbers');
  });
});

describe("the row Gmail's cursor is on", () => {
  it('is the one Gmail marks as such, and none where no row is marked, or more than one', () => {
    const view = mainView(gmail(list(row() + row() + row())))!;
    const rows = rowEls(view);
    expect(cursorRow(view)).toBeNull();
    rows[1]!.classList.add('btb');
    expect(cursorRow(view)).toBe(rows[1]);
    rows[2]!.classList.add('btb');
    expect(cursorRow(view)).toBeNull();
  });
});

describe('the rows of a search', () => {
  // (Search rows, live 2026-12-23: each says in a chip of Gmail's own where its conversation is, before its labels.)
  const found = (rows: string, sidebar = '') => readFound(mainView(gmail(list(rows) + sidebar))!);
  const grey = (name: string) => chip(name, '#ddd');

  it('say where their conversation is: in the inbox, in Trash, or in neither', () => {
    const rows = row({ id: 'thread-f:1', chips: grey('Inbox') }) + row({ id: 'thread-f:2' }) + row({ id: 'thread-f:3', chips: grey('Trash') });
    expect(found(rows).map((r) => [r.id, r.facts.inbox, r.facts.trash])).toEqual([
      ['thread-f:1', true, false],
      ['thread-f:2', false, false],
      ['thread-f:3', false, true],
    ]);
  });

  it("say so in the page's language too", () => {
    const bin = '<a class="J-Ke n0" href="https://mail.google.com/mail/u/0/#trash">휴지통</a>';
    const rows = row({ id: 'thread-f:1', chips: grey('받은편지함') }) + row({ id: 'thread-f:2', chips: grey('휴지통') });
    expect(found(rows, bin).map((r) => [r.facts.inbox, r.facts.trash])).toEqual([[true, false], [false, true]]);
  });

  it('carry their labels without those chips, and all else as a row of the inbox does', () => {
    const [r] = found(row({ id: 'thread-f:1', unread: true, clip: true, chips: grey('Inbox') + chip('Work/Inbox', '#16a765') }));
    expect(r!.facts).toMatchObject({ inbox: true, labels: ['Work/Inbox'], labelColors: { 'Work/Inbox': '#16a765' }, unread: true, attachment: true, subject: 'Quarterly numbers' });
  });

  it('are all in the inbox where that alone was searched, and Gmail says so on none of them', () => {
    const view = (rows: string) => mainView(gmail(list(rows)))!;
    const bare = row({ id: 'thread-f:1' }) + row({ id: 'thread-f:2', chips: chip('Work', '#16a765') }) + row({ id: 'thread-f:3', chips: grey('Trash') });
    expect(readFound(view(bare), true).map((r) => [r.facts.inbox, r.facts.trash])).toEqual([[true, false], [true, false], [false, true]]);
    expect(readFound(view(bare)).map((r) => r.facts.inbox)).toEqual([false, false, false]);
    // Where it does say so on one, the others have left it since.
    expect(readFound(view(bare + row({ id: 'thread-f:4', chips: grey('Inbox') })), true).map((r) => r.facts.inbox)).toEqual([false, false, false, true]);
  });

  it("have none of Gmail's categories for a label, in English or as the sidebar names them", () => {
    const social = '<a class="J-Ke n0" href="https://mail.google.com/mail/u/0/#category/social">소셜</a>';
    const rows = row({ id: 'thread-f:1', chips: grey('Inbox') + grey('Updates') }) + row({ id: 'thread-f:2', chips: grey('소셜') + chip('Work/Updates', '#16a765') });
    expect(found(rows, social).map((r) => r.facts.labels)).toEqual([[], ['Work/Updates']]);
  });

  it('leave the reading of the inbox alone: its rows say nothing of where they are', () => {
    const doc = gmail(list(row({ chips: grey('Trash') })));
    const [r] = readRows(mainView(doc)!, systemNames(doc));
    expect(r!.facts.inbox).toBe(true);
    expect('trash' in r!.facts).toBe(false);
  });
});

describe('what is asked of the whole page', () => {
  /** Gmail's row with our list in it, between its menu and its column: a copy of a row, and `ours`. Right under body as well: two menus, a question, Gmail's notice and our copy of it. */
  const withOurs = (ours = '', views = list(row({ id: 'thread-f:2' }))) =>
    page(`<div class="nH"><div class="nH aqk">${SIDEBAR}<div id="${OUR_LIST}"><div class="ae4 UI"><table class="F cf zt"><tbody>${row()}</tbody></table>${ours}</div></div><div class="nH bkK"><div class="aeF"><div class="nH">${views}</div></div></div></div></div>
      <div class="J-M" role="menu" style="display: none;"><div class="J-N" role="menuitem"></div></div><div class="Kj-JD" role="alertdialog"></div><div class="J-M aX2" role="menu"></div>
      <div class="tVu25"><div class="b8 UC bAp" ${OUR_NOTICE}="">ours</div><div class="b8 UC bAp" role="alert">Conversation archived.</div></div>`);
  // (Each names what stands in one piece of the page: happy-dom asks an element only about what is in it, where a browser looks above it too.)
  const ASKED = ['div', 'tr.zA', '[role]', 'div[role="main"], [role="menu"], [role="alertdialog"]', 'body > div', 'html, body, div.nH', 'div.bkK div', 'div[role="main"] td', 'td + td', 'i'];
  /** The places of elements in their page, for a list of them is told by those. */
  const places = (doc: Document): ((els: Iterable<Element>) => (number | undefined)[]) => {
    const at = new Map([...doc.querySelectorAll('*')].map((el, i) => [el, i]));
    return (els) => [...els].map((el) => at.get(el));
  };

  it("is everything that fits, in the page's order, but for what is in our own list", () => {
    const doc = withOurs();
    const at = places(doc);
    for (const what of ASKED) expect(at(outside(doc, what)), what).toEqual(at([...doc.querySelectorAll(what)].filter((el) => !el.closest('#' + OUR_LIST))));
    expect([doc.querySelectorAll('tr.zA').length, outside(doc, 'tr.zA').length, outside(doc, 'i').length]).toEqual([2, 1, 0]);
  });

  it('is the whole page where our list is not in it', () => {
    const doc = gmail(list(row()));
    const at = places(doc);
    for (const what of ASKED) expect(at(outside(doc, what)), what).toEqual(at(doc.querySelectorAll(what)));
  });

  it('has a first, the same one', () => {
    for (const doc of [withOurs(), gmail(list(row()))]) for (const what of ASKED) expect(firstOutside(doc, what) === (outside(doc, what)[0] ?? null), what).toBe(true);
  });

  it("finds Gmail's view, its notice and its menus as without our list", () => {
    const doc = withOurs();
    expect(mainView(doc) === doc.querySelector('div.bGI')).toBe(true);
    expect(notice(doc)?.textContent).toBe('Conversation archived.');
    expect(menusOf(doc).map((m) => m.className)).toEqual(['J-M', 'J-M aX2']);
  });

  it('takes nothing that stands in our list for something of Gmail\'s', () => {
    const doc = withOurs('<div role="main"></div><div class="b8 UC bAp">a row says so</div><div role="dialog"></div>', reader());
    expect(mainView(doc)?.querySelector('h2.hP')?.textContent).toBe('Quarterly numbers');
    expect(notice(doc)?.textContent).toBe('Conversation archived.');
    expect(outside(doc, '[role="dialog"], [role="alertdialog"]').map((el) => el.className)).toEqual(['Kj-JD']);
  });

  it('has for menus those right under body alone, as they stand there', () => {
    const doc = page('<div class="G-atb"><div class="J-M" role="menu" id="in"></div></div><ul role="menu" id="list"></ul><div role="menu" id="a"></div><div id="none"></div><div role="menu" id="b" style="display: none;"></div>');
    expect(menusOf(doc).map((m) => m.id)).toEqual(['a', 'b']);
  });
});

describe("the names of Gmail's own folders", () => {
  it('are the English ones and those the sidebar shows in the page\'s language', () => {
    const names = systemNames(gmail(list(row())));
    for (const n of ['Inbox', 'Starred', 'Sent', 'Trash', '받은편지함', '별표편지함', '보낸편지함']) expect(names.has(n), n).toBe(true);
    expect(names.has('Work')).toBe(false);
  });
});

describe('the account the page is signed in to', () => {
  const titled = (title: string, body = '') => {
    const doc = page(body);
    doc.title = title;
    return doc;
  };

  it("is the address on Gmail's account button, in any language", () => {
    expect(accountOf(page('<header><a aria-label="Google Account: Some One  \n(Some.One@Example.com)" href="#"></a></header>'))).toBe('some.one@example.com');
    expect(accountOf(page('<header><a aria-label="Google 계정: 아무개 (who@example.co.kr)" href="#"></a></header>'))).toBe('who@example.co.kr');
  });

  it("is the last address in the tab's title while the button is not there: a subject can hold others", () => {
    expect(accountOf(titled('Inbox (3) - me@example.com - Gmail'))).toBe('me@example.com');
    expect(accountOf(titled('Re: note to you@other.org - me@example.com - Gmail'))).toBe('me@example.com');
    // The button says it before the title does.
    expect(accountOf(titled('Inbox - old@example.com - Gmail', '<a aria-label="Google Account: A (new@example.com)"></a>'))).toBe('new@example.com');
  });

  it('is not known while neither says', () => {
    expect(accountOf(titled('Gmail'))).toBeNull();
    expect(accountOf(titled('Gmail', '<a aria-label="Google Account"></a>'))).toBeNull();
  });

  it('has a name by its place among the signed-in accounts until then', () => {
    expect(accountSlot('/mail/u/0/')).toBe('u0');
    expect(accountSlot('/mail/u/12/')).toBe('u12');
    expect(accountSlot('/mail/')).toBe('u0');
  });
});

describe("Gmail's menu Move to", () => {
  it('is the one the focus is in, of the several that stand: Gmail keeps one for its list and one for each email', () => {
    const menu = (n: number, more = ''): string => `<div class="J-M aX2" role="menu" id="m${n}"${more}><input class="bqf"></div>`;
    const doc = page(menu(1) + menu(2) + menu(3, ' style="display: none;"'));
    const box = (n: number): HTMLElement => doc.querySelector<HTMLElement>(`#m${n} input`)!;
    expect(moveMenu(doc)?.id).toBe('m1');
    box(2).focus();
    expect(moveMenu(doc)?.id).toBe('m2');
    box(1).focus();
    expect(moveMenu(doc)?.id).toBe('m1');
    for (const m of doc.querySelectorAll<HTMLElement>('.aX2')) m.style.display = 'none';
    expect(moveMenu(doc)).toBeNull();
  });
});
