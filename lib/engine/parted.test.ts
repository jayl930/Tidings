/** The rows of an inbox in sections as one list (parted.ts). The rest of it: sweep.test.ts, lib/app/parted.test.ts, lib/screen/startParted.test.ts. */
import { describe, expect, it } from 'vitest';
import { Window } from 'happy-dom';
import { asOne } from './parted';

/** Sections, each with the numbers of its rows' last messages from the top ('-': a row that says none). */
function rows(...sections: string[][]): { el: HTMLElement; name: string }[] {
  const doc = new Window().document as unknown as Document;
  doc.body.innerHTML = sections
    .map((all) => `<div class="ae4"><table><tbody>${all.map((n) => `<tr class="zA"><td>${n === '-' ? '' : `<span data-legacy-last-message-id="${n}"></span>`}</td></tr>`).join('')}</tbody></table></div>`)
    .join('');
  const names = sections.flat();
  return [...doc.querySelectorAll<HTMLElement>('tr')].map((el, i) => ({ el, name: names[i]! }));
}
const one = (...sections: string[][]): string => asOne(rows(...sections)).map((r) => r.name).join(' ');

describe('the rows of all sections as one list', () => {
  it('go by the number of their last message, newest first', () => {
    expect(one(['19c5', '19c2'], ['19c4', '19c3', '19c1'])).toBe('19c5 19c4 19c3 19c2 19c1');
    // (A number of another length is another number, not another word.)
    expect(one(['fff', '2'], ['1000'])).toBe('1000 fff 2');
  });

  it('keep the order they have in their section, whatever their number: a mail that was snoozed is on top with its old one', () => {
    expect(one(['1111', '19c4', '19c2'], ['19c5', '19c3'])).toBe('19c5 1111 19c4 19c3 19c2');
  });

  it('stay with the one below them where they say no number', () => {
    expect(one(['-', '19c4'], ['19c5', '19c3', '-'])).toBe('19c5 - 19c4 19c3 -');
    expect(one(['-'], ['-', '-']).length).toBe(5);
  });

  it('are as they were where there is one section', () => {
    expect(one(['5', '3', '1'])).toBe('5 3 1');
    expect(asOne([])).toEqual([]);
  });
});
