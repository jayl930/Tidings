// @vitest-environment happy-dom
/** The card that archives old mail (oldCard.ts): what of it stands while the numbers in it change. */
import { beforeEach, expect, it } from 'vitest';
import { OldCard, type OldState } from './oldCard';

let card: OldCard;
const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
beforeEach(() => {
  document.body.innerHTML = '<div><footer></footer></div>';
  card = new OldCard($('footer'), { age() {}, rules() {}, start() {}, stop() {}, undo() {}, close() {} });
});

it.each<[string, string, OldState, object, string]>([
  ['Stop', '.row button', { is: 'moving', back: false, n: 50, of: 900, rests: false }, { n: 300 }, '300 of about 900. You can keep working.'],
  ['Stop', '.row button', { is: 'moving', back: false, n: 50, of: 900, rests: false }, { rests: true }, '50 of about 900. Goes on when no email is open.'],
  ['how old it is', 'select', { is: 'offer', age: '90d', of: undefined, rules: true, failed: false }, { of: 900 }, 'About 900 emails. They stay in All Mail and in search. Starred ones stay here.'],
])('leaves %s as it is under the mouse and with the focus while the numbers change', (_what, sel, was, now, says) => {
  card.render(was);
  const it = $(sel);
  it.focus();
  card.render({ ...was, ...now } as OldState);
  expect([$(sel) === it, document.activeElement === it, [...document.querySelectorAll('.old > span')].at(-1)!.textContent]).toEqual([true, true, says]);
});

it('shows how far it is, where that is known', () => {
  const far = (n: number, of: number | null) => (card.render({ is: 'moving', back: false, n, of, rests: false }), [$('.far').hidden, $('.far i').style.width]);
  expect([far(300, 900), far(1000, 900), far(300, null)[0]]).toEqual([[false, '33%'], [false, '100%'], true]);
});
