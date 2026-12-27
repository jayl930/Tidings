import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import { inboxSays, numbersIn } from './numbers';

const line = (at: string, n: string): string => `<div class="TO"><div class="aio"><span class="nU"><a class="J-Ke n0" href="https://mail.google.com/mail/u/0/${at}">x</a></span>${n && `<div class="bsU">${n}</div>`}</div></div>`;
const page = (...lines: string[]): Document => {
  const doc = new Window().document as unknown as Document;
  doc.body.innerHTML = `<div class="aeN">${lines.join('')}</div>`;
  return doc;
};

describe("the numbers in Gmail's menu", () => {
  it('the inbox, and each label by its whole path', () => {
    const { inbox, labels } = numbersIn(page(line('#inbox', '1,204'), line('#label/Work', '3'), line('#label/Projects%2FTo+do', '12'), line('#label/50%25+off', ''), line('#sent', '9')));
    expect([inbox, [...labels]]).toEqual([1204, [['Work', 3], ['Projects/To do', 12], ['50% off', 0]]]);
  });

  it('what has no line is not said, and a line with no number is none unread', () => {
    expect(numbersIn(page(line('#label/Work', '3'))).inbox).toBeNull();
    expect(inboxSays(page())).toBeNull();
    expect([numbersIn(page(line('#inbox', ''))).inbox, inboxSays(page(line('#inbox', ''))), inboxSays(page(line('#inbox', '1,204')))]).toEqual([0, '', '1,204']);
  });

  it('an address that cannot be read is left out', () => {
    expect([...numbersIn(page(line('#label/%E0%A4%A', '3'), line('#label/Work', '1'))).labels]).toEqual([['Work', 1]]);
  });
});
