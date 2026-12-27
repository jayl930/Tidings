// The whole window in the structure in use beside the same window in the new one, scene by scene, at several sizes and in
// both themes: a tool for whoever looks after how the new one looks, not a check. (The parts are held against each other,
// each by itself, in e2e/v2-looks.mjs, v2-parity.mjs, v2-band.mjs, v2-cards.mjs and v2-picker.mjs, and three of the scenes
// as a whole in e2e/v2-whole-look.mjs.)
// Of every scene it keeps one picture (the one in use at the left, the new one in the middle, what differs at the right)
// and says where the two differ: the parts by their boxes and colours, and the picture in patches.
// node e2e/tools/pairs.mjs <extension dir> <not used> <out dir>
// ONLY=1274x911,light  (sizes and themes, those with one of the words)   SCENES=home,split  (the scenes with one of the words)
// PREFS='{"width":208}'  (what the user can set, by the names it is kept under: here the narrowest panel)
import fs from 'node:fs';
import path from 'node:path';
import { decodePng, encodePng } from '../lib/frames.mjs';
import { launch } from '../lib/v2.mjs';
import { apart, whole } from '../lib/whole.mjs';

const out = process.argv[4] ?? '.';
fs.mkdirSync(path.join(out, 'pairs'), { recursive: true });
const words = (s) => (s ?? '').split(',').filter(Boolean);
const [only, scenes] = [words(process.env.ONLY), words(process.env.SCENES)];
const b = await launch(process.argv[2]);
const all = [];
for (const [width, height] of [[1274, 911], [1024, 700], [1600, 1000]])
  for (const theme of ['light', 'dark']) {
    if (only.length && !only.every((w) => w === theme || w === `${width}x${height}` || (/^(light|dark)$/.test(w) ? false : !/^\d+x\d+$/.test(w)))) continue;
    const seen = {};
    for (const mode of ['1', '0']) seen[mode] = await whole(b, { mode, width, height, theme, prefs: JSON.parse(process.env.PREFS ?? '{}'), scenes, like: seen[1] });
    for (const name of Object.keys({ ...seen[0], ...seen[1] })) {
      if (name === 'errors') continue;
      const [was, is] = [seen[0][name], seen[1][name]];
      const what = `${name} ${width}x${height} ${theme}`;
      if (!was || !is) {
        console.log(`${what}: only in the ${was ? 'one in use' : 'new one'}`);
        continue;
      }
      const [p, q] = [was.file, is.file].map(decodePng);
      const { marks, patches } = differ(p, q);
      fs.writeFileSync(path.join(out, 'pairs', what.replace(/[^\w]+/g, '-') + '.png'), encodePng(beside([p, q, marks])));
      const parts = apart(was.parts, is.parts);
      all.push({ what, parts, patches });
      console.log(`\n== ${what}: ${patches.length} patches`);
      for (const line of parts) console.log('  ' + line);
      for (const [x, y, w, h, n, most] of patches.slice(0, 14)) console.log(`  ~ ${w}x${h} at ${x},${y}: ${n} px by up to ${most}`);
    }
  }
fs.writeFileSync(path.join(out, 'pairs.json'), JSON.stringify(all, null, 1));
if (b.errs.length) console.log('errors of the page', b.errs.slice(0, 5));
await b.close();

/** Where two pictures differ: the second one pale with red on it, and the patches that hold together, the largest first. */
function differ(p, q) {
  const { width, height } = p;
  const marks = { width, height, channels: 3, data: Buffer.alloc(width * height * 3) };
  const CELL = 8;
  const cols = Math.ceil(width / CELL);
  const cells = new Map();
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const [i, j, o] = [(y * width + x) * p.channels, (y * width + x) * q.channels, (y * width + x) * 3];
      const d = Math.max(...[0, 1, 2].map((c) => Math.abs(p.data[i + c] - q.data[j + c])));
      const over = d > 3;
      for (let c = 0; c < 3; c++) marks.data[o + c] = over ? (c ? 0 : 255) : 200 + (q.data[j + c] >> 3);
      if (!over) continue;
      const key = Math.floor(y / CELL) * cols + Math.floor(x / CELL);
      const cell = cells.get(key) ?? [0, 0];
      cells.set(key, [cell[0] + 1, Math.max(cell[1], d)]);
    }
  const patches = [];
  while (cells.size) {
    const todo = [cells.keys().next().value];
    let [x0, y0, x1, y1, n, most] = [Infinity, Infinity, -1, -1, 0, 0];
    while (todo.length) {
      const key = todo.pop();
      const cell = cells.get(key);
      if (!cell) continue;
      cells.delete(key);
      const [cx, cy] = [key % cols, Math.floor(key / cols)];
      [x0, y0, x1, y1, n, most] = [Math.min(x0, cx), Math.min(y0, cy), Math.max(x1, cx), Math.max(y1, cy), n + cell[0], Math.max(most, cell[1])];
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (cx + dx >= 0 && cx + dx < cols) todo.push((cy + dy) * cols + cx + dx);
    }
    patches.push([x0 * CELL, y0 * CELL, (x1 - x0 + 1) * CELL, (y1 - y0 + 1) * CELL, n, most]);
  }
  return { marks, patches: patches.sort((a, z) => z[4] - a[4]) };
}
/** Pictures of one height in a row, 8px between them. */
function beside(all) {
  const height = all[0].height;
  const width = all.reduce((sum, p) => sum + p.width + 8, -8);
  const sheet = { width, height, channels: 3, data: Buffer.alloc(width * height * 3, 128) };
  let left = 0;
  for (const p of all) {
    for (let y = 0; y < height; y++) for (let x = 0; x < p.width; x++) for (let c = 0; c < 3; c++) sheet.data[(y * width + left + x) * 3 + c] = p.data[(y * p.width + x) * p.channels + c];
    left += p.width + 8;
  }
  return sheet;
}
