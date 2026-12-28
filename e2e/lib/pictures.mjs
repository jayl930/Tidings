// Pictures of the page (lib/frames.mjs) held against each other: a part of one cut out, what tells two apart, and one
// kept as a file, to be looked at.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { encodePng } from './frames.mjs';

/** The part of a picture that begins `left` px in and `top` px down. */
export function cutOut(png, left, top, width, height) {
  const cut = { left, top, width, height, channels: 3, data: Buffer.alloc(width * height * 3) };
  let o = 0;
  for (let y = top; y < top + height; y++) for (let x = left; x < left + width; x++) for (let c = 0; c < 3; c++) cut.data[o++] = png.data[(y * png.width + x) * png.channels + c];
  return cut;
}

/**
 * What tells two cuts apart: '' when nothing does. (The browser smooths the edges of letters and corners a shade
 * differently from one time to the next.) `but`: parts that are not looked at, each [left, top, right, bottom].
 */
export function apart(p, q, but = []) {
  if (p.width !== q.width || p.height !== q.height) return `${p.width}x${p.height}, not ${q.width}x${q.height}`;
  let [many, most, x0, y0, x1, y1] = [0, 0, Infinity, Infinity, -1, -1];
  for (let i = 0; i < p.data.length; i += 3) {
    const d = Math.max(Math.abs(p.data[i] - q.data[i]), Math.abs(p.data[i + 1] - q.data[i + 1]), Math.abs(p.data[i + 2] - q.data[i + 2]));
    if (d <= 16) continue;
    const [x, y] = [(i / 3) % p.width, Math.floor(i / 3 / p.width)];
    if (but.some(([l, t, r, b]) => x >= l && x < r && y >= t && y < b)) continue;
    [many, most, x0, y0, x1, y1] = [many + 1, Math.max(most, d), Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
  }
  // (Up to four pixels a shade off: a round corner on another one.)
  return many > 4 || most > 40 ? `${many} px differ, by up to ${most}, in ${x1 - x0 + 1}x${y1 - y0 + 1} at ${x0},${y0}` : '';
}

/** What is painted at a place of a picture: [red, green, blue]. */
export const colourAt = (png, x, y) => [0, 1, 2].map((c) => png.data[(Math.round(y) * png.width + Math.round(x)) * png.channels + c]);
/**
 * What is painted where no letters are, in a box that goes from edge to edge (a row, a card, a button; `at` in approved.mjs):
 * 2px in from each side of it, near its top, in its middle and near its foot. So a tint, a border, a round corner or the
 * ground under it is seen as it is painted, whatever the letters of the machine.
 */
export const edgesOf = (png, [left, top, width, height]) => [left + 2, left + width - 3].flatMap((x) => [top + 2, top + height / 2, top + height - 3].map((y) => colourAt(png, x, y)));

/** What keeps cuts in the folder `dir`, each under a name made of a few words. */
export function keeper(dir) {
  mkdirSync(dir, { recursive: true });
  return (name, cut) => writeFileSync(path.join(dir, name.replace(/[^\w]+/g, '-') + '.png'), encodePng(cut));
}
