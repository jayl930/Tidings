/**
 * The line the user reads, and the same one in another drawing of the email.
 * The page has no layout here: where a piece stands is written on the element
 * (or on the one its text is in), top and bottom. In a real browser:
 * e2e/v2-late-pictures.mjs.
 */
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import { boxOf, foundOf, known, lineAt, linesAt } from './line';

function text(html: string): HTMLElement {
  const win = new Window();
  const doc = win.document as unknown as Document;
  const boxed = (el: Element | null): DOMRect => {
    const [top, bottom] = (el?.getAttribute('at') ?? '0 0').split(' ').map(Number) as [number, number];
    return { top, bottom, width: bottom - top, height: bottom - top } as DOMRect;
  };
  (win.HTMLElement.prototype as unknown as HTMLElement).getBoundingClientRect = function (this: HTMLElement) { return boxed(this); };
  doc.createRange = () => {
    let of: Node | null = null;
    return { selectNodeContents: (n: Node) => void (of = n), getBoundingClientRect: () => boxed(of!.parentElement) } as unknown as Range;
  };
  doc.body.innerHTML = `<div class="a3s" at="0 1000">${html}</div>`;
  return doc.querySelector<HTMLElement>('.a3s')!;
}
const says = (n: Node | null): string | null => (n ? (n.textContent || (n as Element).getAttribute('src')) : null);

const MAIL = '<img src="logo" at="0 40"><div at="40 400"> <p at="40 80">Hello.</p><br><p at="80 120">Again.</p><p at="120 160">Again.</p></div><img src="wide" at="400 600"><table at="600 1000"><tbody at="600 1000"><tr at="600 1000"><td at="600 1000"></td><td at="600 1000"><b at="600 640">Below.</b></td></tr></tbody></table>';

describe('the line the user reads', () => {
  it('is the first piece of text, or the picture, that ends below the edge', () => {
    const el = text(MAIL);
    expect([-1, 40, 79, 100, 130, 500, 620].map((edge) => says(lineAt(el, edge)))).toEqual(['logo', 'Hello.', 'Hello.', 'Again.', 'Again.', 'wide', 'Below.']);
  });

  it('is none that nobody can read: an empty cell, the edge below the last paragraph of a box, what is not laid out', () => {
    const el = text(MAIL);
    expect(says(lineAt(el, 300))).toBe('wide');
    expect(lineAt(el, 700)).toBe(null);
    expect(lineAt(text('<p at="0 0">Hidden.</p>'), 0)).toBe(null);
  });

  it('is found again by what it says and how many before it say the same, whatever else is there by then', () => {
    const el = text(MAIL);
    const line = known(el, lineAt(el, 130)!);
    expect(line).toEqual({ says: 'Again.', nth: 1, high: 0 });
    const anew = text(MAIL.replace('<br>', '<div at="70 90"><i at="70 90">Download</i></div>').replace('at="120 160"', 'at="20 60"'));
    expect(boxOf(foundOf(anew, [line]).at!)!.top).toBe(20);
    const wide = known(el, lineAt(el, 500)!);
    expect(boxOf(foundOf(anew, [wide]).at!)!.top).toBe(400);
  });

  it('is not found where the email has it no more, or does not show it', () => {
    const el = text(MAIL);
    const line = known(el, lineAt(el, 130)!);
    expect(foundOf(text('<p at="0 40">Again.</p>'), [line]).at).toBe(null);
    expect(foundOf(text(MAIL.replace('at="120 160"', 'at="0 0"')), [line]).at).toBe(null);
  });

  it('goes on to the first text behind it where it is a picture, but not further than what is in sight', () => {
    const more = '<img src="a" at="0 300"><p at="300 300"></p><img src="b" at="300 500"><i at="500 520">Words.</i><p at="520 560">More.</p>';
    expect(linesAt(text(more), 10, 900).map(says)).toEqual(['a', 'b', 'Words.']);
    expect(linesAt(text(more), 10, 400).map(says)).toEqual(['a', 'b']);
    // (The line itself, however far down it begins.)
    expect(linesAt(text(more), 510, 400).map(says)).toEqual(['Words.']);
    expect(linesAt(text(more), 600, 900)).toEqual([]);
  });

  it('is a picture once that is as high as it was; until then the next line is gone by', () => {
    const was = text('<img src="a" at="0 300"><img src="b" at="300 500"><p at="500 540">Words.</p>');
    const lines = linesAt(was, 10, 900).map((n) => known(was, n));
    const anew = (a: string, b: string, p = 'at="200 240"') => {
      const { line, at, late } = foundOf(text(`<img src="a" at="${a}"><img src="b" at="${b}"><p ${p}>Words.</p>`), lines);
      return [line?.says ?? null, says(at), late];
    };
    expect(anew('0 300', '300 500')).toEqual(['<a>', 'a', false]);
    // (Not loaded: it has no box, or one without a height.)
    expect(anew('0 0', '0 200')).toEqual(['<b>', 'b', true]);
    expect(anew('0 0', '0 20')).toEqual(['Words.', 'Words.', true]);
    // Nothing of what was in sight is there to go by.
    expect(foundOf(text('<img src="a" at="0 0"><img src="b" at="0 0">'), lines.slice(0, 2))).toEqual({ line: null, at: null, late: true });
    // One that is not in the email any more is waited for by nobody.
    expect(foundOf(text('<p at="0 40">Words.</p>'), lines)).toEqual({ line: lines[0], at: null, late: false });
  });
});
