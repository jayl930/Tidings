/**
 * A place in a text that is written in the page itself, as a number: so many
 * signs from its start. Gmail can draw a box anew, and then none of the nodes
 * a caret stood in is there any more, but the same text is.
 *
 * The text is counted as it is seen: a line break is one sign, whether it is
 * a <br> or the edge of a block, so an empty line (<div><br></div>) counts as
 * one more. The <br> that only holds a line open counts for nothing, nor does it
 * matter how the lines are put into one another. A picture is one sign too.
 */

/** A point as a selection has it. */
export type Point = readonly [node: Node, offset: number];

/** What a place can be found by again: a run of text, a picture, or the <br> of an empty line, and where it begins. */
interface Piece {
  node: Node;
  from: number;
  size: number;
}
export interface TextRead {
  text: string;
  /** Where each of the points asked for is. Null: not in this text. */
  at: (number | null)[];
  pieces: Piece[];
}

const BLOCK = /^(ADDRESS|BLOCKQUOTE|DD|DIV|DL|DT|H[1-6]|HR|LI|OL|P|PRE|TABLE|TD|TH|TR|UL)$/;
const PICTURE = '\uFFFC';

export function readText(box: Node, points: readonly Point[] = []): TextRead {
  const pieces: Piece[] = [];
  const at: (number | null)[] = points.map(() => null);
  let text = '';
  /** Something stands in the present line, and the next thing is in another one. */
  let begun = false;
  let owed = false;
  /** Points between two lines: they are in the second, if one comes. */
  let between: number[] = [];

  const put = (node: Node, signs: string): void => {
    if (owed) {
      text += '\n';
      for (const i of between) at[i] = text.length;
    }
    owed = false;
    between = [];
    begun = true;
    pieces.push({ node, from: text.length, size: signs.length });
    text += signs;
  };
  const mark = (node: Node, offset: number): void =>
    points.forEach(([n, o], i) => {
      if (n !== node || o !== offset) return;
      at[i] = text.length;
      if (owed) between.push(i);
    });
  const edge = (): void => {
    if (begun) owed = true;
    begun = false;
  };
  const read = (node: Node): void => {
    if (node.nodeType === 3) {
      // (Gmail writes a space at the end of a line as one that does not break, and back.)
      const signs = node.nodeValue!.replace(/\s/g, ' ');
      if (!signs) return mark(node, 0);
      put(node, signs);
      const { from } = pieces.at(-1)!;
      points.forEach(([n, o], i) => void (n === node && (at[i] = from + o)));
    } else if (node.nodeName === 'BR') {
      put(node, '');
      edge();
    } else if (node.nodeName === 'IMG') put(node, PICTURE);
    else if (node.nodeType === 1) {
      const block = node !== box && BLOCK.test(node.nodeName);
      if (block) edge();
      node.childNodes.forEach((child, i) => {
        mark(node, i);
        read(child);
      });
      mark(node, node.childNodes.length);
      if (block) edge();
    }
  };
  read(box);
  return { text, at, pieces };
}

/** The point in this box at which that place is now. */
export function pointAt(box: Node, { pieces }: TextRead, place: number): Point {
  const piece = pieces.find(({ from, size }) => from <= place && place <= from + size);
  if (!piece) return [box, 0];
  const { node, from } = piece;
  if (node.nodeType === 3) return [node, place - from];
  return [node.parentNode!, [...node.parentNode!.childNodes].indexOf(node as ChildNode) + place - from];
}
