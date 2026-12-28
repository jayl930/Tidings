/**
 * The line of an email the user reads, and the same line in that email drawn
 * once more: in a still picture of it (emailStill.ts), or built anew by Gmail
 * (emailPlace.ts). Where a message begins says too little about where its lines
 * stand. The pictures in a mail get their height after the text is there, one
 * by one: read 1483px down, the text of an email Gmail had built anew began in
 * its place, and what the user read stood 304px, then 262px too high for 0.4 to
 * 0.5s (live round 26, 1.0.475; that it was the pictures is read from the
 * numbers: 42px were missing in the same email at its top).
 *
 * - The line is the first piece of text at that height, or the picture there
 *   where that comes first: a piece without a line of its own (an empty cell, the
 *   edge below the last paragraph of a box) says nothing.
 * - A picture is a line only once it is as high as it was. Until it is loaded it has
 *   no box at all, or one with no height, and where it stands says nothing about what is
 *   below it: the text under it stood 304px too high for a second with a picture first in sight
 *   (on the stand-in, 2026-12-27). So the lines behind it are known as well, down to the
 *   first text (`linesAt`): that is where the user sees the rest of the email.
 * - It is found again by what it says, and by how many before it say the same:
 *   not by its place among the others, for Gmail puts elements of its own
 *   beside the pictures, and a copy leaves some out.
 */

/** A line, for looking it up in another drawing of the same message. */
export interface Line {
  says: string;
  nth: number;
  /** So high it is, where it is a picture, px. 0: it is text, which is as high as it is from the start. */
  high: number;
}

const isText = (n: Node): n is Text => n.nodeType === 3;
/** What holds nothing to read. */
const EMPTY = /^(BR|STYLE|SCRIPT|TITLE)$/;
/** This much less high is as high, px. */
const NEAR = 1;

/** Where this piece of an email stands. Null: it is not laid out. */
export function boxOf(n: Node): DOMRect | null {
  let box: DOMRect;
  if (isText(n)) {
    const range = n.ownerDocument.createRange();
    range.selectNodeContents(n);
    box = range.getBoundingClientRect();
  } else box = (n as Element).getBoundingClientRect();
  return box.width || box.height ? box : null;
}

/** The first line in `el` that ends below `edge`, px from the top of the window. */
export function lineAt(el: Node, edge: number): Node | null {
  for (const n of el.childNodes) {
    if (isText(n) ? !n.data.trim() : n.nodeType !== 1 || EMPTY.test((n as Element).tagName)) continue;
    if ((boxOf(n)?.bottom ?? -Infinity) <= edge) continue;
    if (isText(n) || (n as Element).tagName === 'IMG') return n;
    const its = lineAt(n, edge);
    if (its) return its;
  }
  return null;
}

/** What begins at that line, down to the first text in it, and no further than `end`: the line, where that is no picture. */
export function linesAt(el: Node, edge: number, end: number): Node[] {
  const first = lineAt(el, edge);
  const lines: Node[] = [];
  for (let n = first; n && (n === first || boxOf(n)!.top < end); n = nextOf(el, n)) {
    lines.push(n);
    if (isText(n)) break;
  }
  return lines;
}

/** The next line behind `n` in `el` that is laid out. */
function nextOf(el: Node, n: Node): Node | null {
  const all = el.ownerDocument!.createTreeWalker(el, 4 | 1);
  all.currentNode = n;
  for (let x = all.nextNode(); x; x = all.nextNode()) if (saysOf(x) && !EMPTY.test(x.parentElement!.tagName) && boxOf(x)) return x;
  return null;
}

const saysOf = (n: Node): string | null => (isText(n) ? n.data.trim() || null : (n as Element).tagName === 'IMG' ? `<${(n as Element).getAttribute('src')}>` : null);

function* piecesOf(text: Element): Generator<Node> {
  // (4 and 1: pieces of text, and elements.)
  const all = text.ownerDocument.createTreeWalker(text, 4 | 1);
  for (let n = all.nextNode(); n; n = all.nextNode()) yield n;
}

/** What the line `n` in this text is known by. */
export function known(text: Element, n: Node): Line {
  const says = saysOf(n)!;
  let nth = 0;
  for (const x of piecesOf(text)) {
    if (x === n) break;
    if (saysOf(x) === says) nth++;
  }
  return { says, nth, high: isText(n) ? 0 : (boxOf(n)?.height ?? 0) };
}

/** That line in another drawing of the same text, laid out or not. Null: it is not in there. */
function lineIn(text: Element, { says, nth }: Line): Node | null {
  let left = nth;
  for (const n of piecesOf(text)) if (saysOf(n) === says && left-- === 0) return n;
  return null;
}

/** The same. Null: it is not in there, or not laid out. */
export function found(text: Element, line: Line): Node | null {
  const n = lineIn(text, line);
  return n && boxOf(n) && n;
}

/** The first of those lines that can be gone by. `late`: a picture before it is still to come. */
export function foundOf<L extends Line>(text: Element, lines: readonly L[]): { line: L | null; at: Node | null; late: boolean } {
  let late = false;
  for (const line of lines) {
    const at = lineIn(text, line);
    const box = at && boxOf(at);
    if (!at || !line.high || (box?.height ?? 0) >= line.high - NEAR) return { line, at: box && at, late };
    late = true;
  }
  return { line: null, at: null, late };
}
