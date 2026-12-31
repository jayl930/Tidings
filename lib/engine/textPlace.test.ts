/** A place in a text that Gmail draws anew (textPlace.ts): by its number, whatever the lines are put into. */
import { Window } from 'happy-dom';
import { afterAll, describe, expect, it } from 'vitest';
import { pointAt, readText, type Point } from './textPlace';

const win = new Window();
afterAll(() => void win.happyDOM.close());
const box = (html: string): HTMLElement => {
  const el = win.document.createElement('div') as unknown as HTMLElement;
  el.innerHTML = html;
  return el;
};

describe('a text as it is counted', () => {
  it.each([
    ['', ''],
    ['one two', 'one two'],
    ['one&nbsp;', 'one '],
    ['a<br>b', 'a\nb'],
    ['a<div>b</div>', 'a\nb'],
    ['<div dir="ltr">a<div>b</div></div>', 'a\nb'],
    ['<div>a<br></div><div>b<br></div>', 'a\nb'],
    ['a<br><div>b</div>', 'a\nb'],
    ['a<div><br></div><div>b</div>', 'a\n\nb'],
    ['a<br><br>b', 'a\n\nb'],
    ['a<br><br>', 'a\n'],
    ['a<div><br></div>', 'a\n'],
    ['<div><br></div><div><br></div>b', '\n\nb'],
    ['a <b>b</b><i>c</i>', 'a bc'],
    ['a<img>b', 'a\uFFFCb'],
    ['<ul><li>a</li><li>b</li></ul>c', 'a\nb\nc'],
  ])('%s', (html, text) => {
    const el = box(html);
    const read = readText(el);
    expect(read.text).toBe(text);
    // Each place in it is found, and is that place when it is read again.
    for (let i = 0; i <= text.length; i++) {
      const at = pointAt(el, read, i);
      expect([i, readText(el, [at]).at]).toEqual([i, [i]]);
    }
  });

  it('a caret is told by the line it is in, with nothing in that yet or at its start', () => {
    const el = box('one<div><br></div><div>two</div>');
    const [one, empty, two] = [...el.childNodes] as Node[] as [Node, Node, Node];
    const points: Point[] = [[one, 3], [empty, 0], [two, 0], [two.firstChild!, 0], [two.firstChild!, 2], [el, 3], [win.document.body as unknown as Node, 0]];
    expect(readText(el, points).at).toEqual([3, 4, 5, 5, 7, 8, null]);
  });
});
