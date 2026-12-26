/**
 * The chips on a row of ours. The markup here is Gmail's own as it was
 * looked up live (2026-12-23), written out by hand.
 */
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import type { Facts } from '../core/types';
import { copyRow, patchRow } from './copy';
import { readRow, systemNames } from './dom';

const SIDEBAR = `<div class="aeN"><a class="J-Ke n0" href="https://mail.google.com/mail/u/0/#inbox">받은편지함</a><a class="J-Ke n0" href="https://mail.google.com/mail/u/0/#trash">휴지통</a></div>`;
const chip = (title: string, back = '#ddd', text = '#666', shown = title.split('/').pop()!) =>
  `<div class="ar as"><div class="at" title="${title}" style="background-color: ${back}; border-color: ${back};"><div class="au" style="border-color: ${back};"><div class="av" style="color: ${text};">${shown}</div></div></div></div>`;
const row = (id: number, chips = '') => `<tr class="zA yO" id=":${id}">
  <td class="PF xY"></td><td class="oZ-x3 xY"><div class="oZ-jc T-Jo" role="checkbox" aria-checked="false"></div></td>
  <td class="a4W xY"><div class="xS" role="link"><div class="xT">${chips ? `<div class="yi">${chips}</div>` : ''}<div class="y6"><span class="bog" id=":${id}b"><span data-thread-id="#thread-f:${id}" data-legacy-thread-id="${id}">Subject ${id}</span></span></div><span class="y2"> - A first look</span></div></div></td>
</tr>`;

/** Gmail's page with these rows, all of them read. `row(n)`: a copy of ours of the n-th. */
function gmail(rows: string[], sidebar = SIDEBAR) {
  const win = new Window({ url: 'https://mail.google.com/mail/u/0/' });
  win.document.body.innerHTML = `${sidebar}<table class="F cf zt"><tbody>${rows.join('')}</tbody></table>`;
  const doc = win.document as unknown as Document;
  const names = systemNames(doc);
  const own = [...doc.querySelectorAll<HTMLElement>('tr.zA')];
  const read = own.map((tr) => readRow(tr, names)!.facts);
  return {
    doc,
    own,
    /** What the core says of the n-th conversation: what its row says, but for `more`. */
    facts: (n: number, more: Partial<Facts> = {}): Facts => ({ ...read[n]!, ...more }),
    copy: (n: number): HTMLElement => copyRow(own[n]!),
  };
}

const MARKS = { cursor: false, picked: false };
/** The chips of a row as they stand, by their titles and what they say. */
const chips = (el: HTMLElement): string[] => [...el.querySelectorAll('.at')].map((c) => (c.getAttribute('title') === c.textContent ? c.textContent! : `${c.getAttribute('title')} (${c.textContent})`));
/** What stands before the subject, as it is written. */
const before = (el: HTMLElement): string => {
  const line = el.querySelector('.xT')!;
  return line.innerHTML.slice(0, line.innerHTML.indexOf('<div class="y6">'));
};

describe('the label chips of a row of ours', () => {
  it('a label put on has the chip Gmail gives it on other rows, to the letter, before the subject', () => {
    const g = gmail([row(1), row(2, chip('Work', '#16a765', '#04502e'))]);
    const copy = g.copy(0);
    patchRow(copy, g.facts(0, { labels: ['Work'] }), MARKS);
    expect(before(copy)).toBe(before(g.own[1]!));
    expect(before(copy)).toBe(`<div class="yi">${chip('Work', '#16a765', '#04502e')}</div>`);
    // The row it was taken from is as it was, and so is Gmail's own of this mail.
    expect([chips(g.own[0]!), chips(g.own[1]!)]).toEqual([[], ['Work']]);
    // A second one has a chip of its own.
    const other = g.copy(0);
    patchRow(other, g.facts(0, { labels: ['Work'] }), MARKS);
    expect([chips(copy), chips(other)]).toEqual([['Work'], ['Work']]);
  });

  it('carries nothing of Gmail\'s that it could be found by', () => {
    const g = gmail([row(1), row(2, chip('Work').replace('class="at"', 'class="at" id=":x" jslog="1" data-tooltip="Work"'))]);
    const copy = g.copy(0);
    patchRow(copy, g.facts(0, { labels: ['Work'] }), MARKS);
    expect(copy.querySelector('.at')!.getAttributeNames().sort()).toEqual(['class', 'data-tooltip', 'style', 'title']);
  });

  it('of a label that is on no row yet goes with it again', () => {
    const g = gmail([row(1)]);
    const copy = g.copy(0);
    patchRow(copy, g.facts(0, { labels: ['New'] }), MARKS);
    expect(chips(copy)).toEqual(['New']);
    patchRow(copy, g.facts(0), MARKS);
    expect([chips(copy), copy.querySelector('.yi')]).toEqual([[], null]);
  });

  it('of a label that is on no row yet: the plain one Gmail gives a label without a colour, saying the last part of the path, in the colour the core knows of', () => {
    const g = gmail([row(1)]);
    const copy = g.copy(0);
    patchRow(copy, g.facts(0, { labels: ['Projects/Atlas'] }), MARKS);
    expect(before(copy)).toBe(`<div class="yi">${chip('Projects/Atlas')}</div>`);
    const green = g.copy(0);
    patchRow(green, g.facts(0, { labels: ['Projects/Green'], labelColors: { 'Projects/Green': 'rgb(1, 2, 3)' } }), MARKS);
    expect(before(green)).toContain('background-color: rgb(1, 2, 3); border-color: rgb(1, 2, 3);');
  });

  it('is drawn as Gmail draws it now: a label that got another colour shows in that one', () => {
    const g = gmail([row(1), row(2, chip('Work', '#111111')), row(3, chip('Work', '#222222'))]);
    const copy = g.copy(0);
    patchRow(copy, g.facts(0, { labels: ['Work'] }), MARKS);
    expect(before(copy)).toBe(`<div class="yi">${chip('Work', '#222222')}</div>`);
  });

  it('they stand in the order of their paths, whichever was put on last', () => {
    const g = gmail([row(1, chip('Beta') + chip('Work/Team')), row(2, chip('alpha')), row(3)]);
    const copy = g.copy(0);
    patchRow(copy, g.facts(0, { labels: ['Beta', 'Work/Team', 'Zeta', 'alpha', 'Work'] }), MARKS);
    expect(chips(copy)).toEqual(['alpha', 'Beta', 'Work', 'Work/Team (Team)', 'Zeta']);
    const empty = g.copy(2);
    patchRow(empty, g.facts(2, { labels: ['Zeta', 'alpha', 'Beta'] }), MARKS);
    expect(chips(empty)).toEqual(['alpha', 'Beta', 'Zeta']);
    expect(empty.querySelectorAll('.yi').length).toBe(1);
  });

  it('a label taken off has none, and with the last one gone the row is as one that never had any', () => {
    const g = gmail([row(1, chip('Beta') + chip('Work')), row(2)]);
    const copy = g.copy(0);
    patchRow(copy, g.facts(0, { labels: ['Work'] }), MARKS);
    expect(chips(copy)).toEqual(['Work']);
    patchRow(copy, g.facts(0, { labels: [] }), MARKS);
    expect([chips(copy), copy.querySelector('.yi')]).toEqual([[], null]);
    expect(copy.querySelector('.xT')!.children.length).toBe(g.copy(1).querySelector('.xT')!.children.length);
    // And back again.
    patchRow(copy, g.facts(0, { labels: ['Work', 'Beta'] }), MARKS);
    expect(before(copy)).toBe(before(g.own[0]!));
  });

  it('leaves the ones that are right alone: the very same elements stay', () => {
    const g = gmail([row(1, chip('Beta') + chip('Work'))]);
    const copy = g.copy(0);
    const was = [...copy.querySelectorAll('.at')];
    patchRow(copy, g.facts(0), MARKS);
    patchRow(copy, g.facts(0, { labels: ['Work', 'Beta', 'Alpha'] }), MARKS);
    patchRow(copy, g.facts(0), MARKS);
    expect([...copy.querySelectorAll('.at')]).toEqual(was);
  });
});

describe('the chip "Inbox"', () => {
  const HOME = { ...MARKS, inbox: true };

  it('stands before the labels, in the page\'s language, on a row that is to say so and whose mail is in the inbox', () => {
    const g = gmail([row(1, chip('Alpha')), row(2)]);
    for (const n of [0, 1]) {
      const copy = g.copy(n);
      patchRow(copy, g.facts(n), HOME);
      expect(before(copy)).toBe(`<div class="yi">${chip('받은편지함')}${n ? '' : chip('Alpha')}</div>`);
      // Once, however often the row is gone over, and labels that are put on come after it.
      patchRow(copy, g.facts(n, { labels: ['Alpha', '가'] }), HOME);
      expect(chips(copy)).toEqual(['받은편지함', ...['Alpha', '가'].sort((a, b) => a.localeCompare(b))]);
      // Archived: it is gone, and what else there is stays.
      patchRow(copy, g.facts(n, { inbox: false }), HOME);
      expect(chips(copy)).toEqual(n ? [] : ['Alpha']);
      expect(!!copy.querySelector('.yi')).toBe(!n);
    }
  });

  it('is on no row that is not to say so', () => {
    const g = gmail([row(1, chip('Alpha')), row(2)]);
    const copy = g.copy(0);
    patchRow(copy, g.facts(0), MARKS);
    expect(chips(copy)).toEqual(['Alpha']);
    patchRow(copy, g.facts(0), HOME);
    patchRow(copy, g.facts(0), { ...MARKS, inbox: false });
    expect(chips(copy)).toEqual(['Alpha']);
  });

  it('that a search\'s row has of its own is made to fit as well, and is what the others look like', () => {
    const theirs = chip('받은편지함', '#dddddd', '#666666');
    const g = gmail([row(1, theirs + chip('Alpha')), row(2)]);
    const copy = g.copy(0);
    const was = copy.querySelector('.at');
    patchRow(copy, g.facts(0), HOME);
    expect([copy.querySelector('.at') === was, chips(copy)]).toEqual([true, ['받은편지함', 'Alpha']]);
    patchRow(copy, g.facts(0, { inbox: false }), HOME);
    expect(chips(copy)).toEqual(['Alpha']);
    const again = g.copy(0);
    patchRow(again, g.facts(0), MARKS);
    expect(chips(again)).toEqual(['Alpha']);
    const other = g.copy(1);
    patchRow(other, g.facts(1), HOME);
    expect(before(other)).toBe(`<div class="yi">${theirs}</div>`);
  });

  it('"Trash", on a row that was read while its mail was there, goes once the mail is back', () => {
    const g = gmail([row(1, chip('휴지통') + chip('Work')), row(2, chip('Trash'))]);
    const copy = g.copy(0);
    patchRow(copy, g.facts(0, { inbox: false, trash: true }), HOME);
    expect(chips(copy)).toEqual(['휴지통', 'Work']);
    patchRow(copy, g.facts(0, { inbox: true, trash: false }), HOME);
    expect(chips(copy)).toEqual(['받은편지함', 'Work']);
    const english = g.copy(1);
    patchRow(english, g.facts(1, { trash: false }), MARKS);
    expect(before(english)).toBe('');
  });

  it('is in English where the page has no word for it, and a chip of another folder of Gmail\'s is left alone', () => {
    const g = gmail([row(1, chip('Trash')), row(2, chip('휴지통'))], '');
    const copy = g.copy(0);
    patchRow(copy, g.facts(0), HOME);
    expect(chips(copy)).toEqual(['Inbox', 'Trash']);
    patchRow(copy, g.facts(0), MARKS);
    expect(chips(copy)).toEqual(['Trash']);
    const korean = gmail([row(1, chip('휴지통'))]);
    const theirs = korean.copy(0);
    patchRow(theirs, korean.facts(0), MARKS);
    expect(chips(theirs)).toEqual(['휴지통']);
  });
});
