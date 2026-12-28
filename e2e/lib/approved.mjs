// The look the owner approved, written down: places, sizes, colours, words and motions of everything the scripts look at,
// in a file for each script (approved/<script>.json). They were measured on version 1.0.476, the last one that held the
// look of the version before beside this one, on a day when every script found the two the same.
//
// A value that hangs on the letters of the machine (how wide a word is, and what stands after it) is no number there but
// '~': nothing is held against it. Which ones those are was found out by measuring with other letters (FONT below). What
// stands around such a word is still told: of every box there are both edges, its middle and the gap to the one before it, and
// where the letters move the one they do not move the other.
//
// When the owner approves another look, the script writes down what it sees, and the change of its file is what is to be
// looked at:
//   APPROVE=new node e2e/<script>.mjs <extension dir>
//   for each of the letters, 'Courier New', Verdana, Georgia, 'Times New Roman', Impact:  APPROVE=letters FONT=Georgia node e2e/<script>.mjs <extension dir>
import fs from 'node:fs';
import path from 'node:path';

const script = path.basename(process.argv[1] ?? '', '.mjs');
const FILE = new URL(`./approved/${script}.json`, import.meta.url);
const how = process.env.APPROVE;
export const LETTERS = '~';
/** So far off may a painted colour be, of 255, in each of its three parts: a machine rounds what is half clear in its own way. (What a tint adds is four times that and more.) */
export const PAINT = 3;
const isMap = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);

/** (A long word that comes more than once, a font or a shadow say, stands in the file once: '=3' is the one at 3 in `words`.) */
const file = JSON.parse(fs.existsSync(FILE) ? fs.readFileSync(FILE, 'utf8') : '{"words":[],"approved":{}}');
const unpack = (v) => (typeof v === 'string' ? (/^=\d+$/.test(v) ? file.words[+v.slice(1)] : v) : Array.isArray(v) ? v.map(unpack) : isMap(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, unpack(x)])) : v);
/** What is approved for this script. */
const mine = unpack(file.approved);

function save() {
  const many = new Map();
  const count = (v) => (typeof v === 'string' ? v.length > 20 && many.set(v, (many.get(v) ?? 0) + 1) : v && typeof v === 'object' && Object.values(v).forEach(count));
  count(mine);
  const words = [...many].filter(([, n]) => n > 1).map(([w]) => w);
  const at = new Map(words.map((w, i) => [w, `=${i}`]));
  const pack = (v) => (typeof v === 'string' ? (at.get(v) ?? v) : Array.isArray(v) ? v.map(pack) : isMap(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, pack(x)])) : v);
  const lines = (v, by) => {
    const short = JSON.stringify(v);
    if (typeof v !== 'object' || v === null || short.length < 160) return short;
    const inner = by + ' ';
    return Array.isArray(v) ? `[\n${v.map((x) => inner + lines(x, inner)).join(',\n')}\n${by}]` : `{\n${Object.entries(v).map(([k, x]) => `${inner}${JSON.stringify(k)}: ${lines(x, inner)}`).join(',\n')}\n${by}}`;
  };
  fs.mkdirSync(new URL('.', FILE), { recursive: true });
  fs.writeFileSync(FILE, lines({ words, approved: pack(mine) }, '') + '\n');
}

/** What tells the two apart, each as "where: is, approved: was". Numbers may be `by` off, and what is `painted` PAINT. */
export function against(was, is, by = 0, at = '') {
  if (was === LETTERS) return [];
  if (Array.isArray(was) && Array.isArray(is) && was.length === is.length) return was.flatMap((x, i) => against(x, is[i], by, `${at}[${i}]`));
  if (isMap(was) && isMap(is)) return [...new Set([...Object.keys(was), ...Object.keys(is)])].flatMap((k) => against(was[k], is[k], k === 'painted' ? PAINT : by, at ? `${at}, ${k}` : k));
  if (typeof was === 'number' && typeof is === 'number' && Math.abs(was - is) <= by + 1e-6) return [];
  return JSON.stringify(was) === JSON.stringify(is) ? [] : [`${at}: ${JSON.stringify(is) ?? 'not there'}, approved: ${JSON.stringify(was) ?? 'nothing there'}`];
}
/** What was approved, with '~' for whatever is another one with these letters. */
function loosened(was, is) {
  if (Array.isArray(was) && Array.isArray(is) && was.length === is.length) return was.map((x, i) => loosened(x, is[i]));
  if (isMap(was) && isMap(is) && Object.keys(was).join('\n') === Object.keys(is).join('\n')) return Object.fromEntries(Object.keys(was).map((k) => [k, loosened(was[k], is[k])]));
  return JSON.stringify(was) === JSON.stringify(is) ? was : LETTERS;
}

/** What is approved under this name of the script. */
export const approved = (name) => mine[name];

/** What tells this from what was approved under this name: nothing, it should be. (Of much that differs, the first ten.) */
export function unlike(name, is, by = 0) {
  const seen = JSON.parse(JSON.stringify(is));
  if (how) {
    mine[name] = how === 'new' ? seen : loosened(approved(name), seen);
    save();
  }
  const was = approved(name);
  if (was === undefined) return [`nothing is approved under ${script}, ${name}`];
  if (process.env.SEEN) console.log(`     ${name}: ${JSON.stringify(seen)}`);
  const off = against(was, seen, by);
  return off.length > 10 ? [...off.slice(0, 10), `and ${off.length - 10} more`] : off;
}

/**
 * Put into every page before anything of it runs: how the scripts read a box and a look. `at(el, from)`: the left and the
 * top edge, the width and the height, the right edge, the middle across, and the gap to the element before it, px from
 * the corner of `from` (an element, or none: the window).
 */
export function reading() {
  if (window.top !== window) return;
  const r1 = (v) => Math.round(v * 10) / 10 + 0;
  const edges = (r, o, w) => [r.left - o.left, r.top - o.top, r.width, r.height, w - (r.right - o.left), (r.left + r.right) / 2 - o.left];
  window.at = (el, from = null) => {
    const r = el?.getBoundingClientRect();
    if (!r || !(r.width || r.height)) return null;
    const o = from ? from.getBoundingClientRect() : { left: 0, top: 0, width: innerWidth };
    let before = el.previousElementSibling;
    while (before && !before.getBoundingClientRect().width) before = before.previousElementSibling;
    const p = before?.getBoundingClientRect();
    return [...edges(r, o, o.width), p ? r.left - p.right : 0, p ? r.top - p.bottom : 0].map(r1);
  };
  const LOOKS = ['color', 'background-color', 'background-image', 'opacity', 'visibility', 'font-family', 'font-size', 'font-weight', 'line-height', 'letter-spacing', 'text-align', 'text-overflow', 'padding', 'margin', 'border', 'border-radius', 'box-shadow', 'outline', 'cursor', 'overflow', 'fill', 'stroke', 'stroke-width', 'z-index', 'pointer-events', 'transition', 'animation', 'transform'];
  /** (Only what an element has of its own: not what every element has that nobody styles, and what it has from the one around it.) */
  const PLAIN = { 'background-color': /^rgba\(0, 0, 0, 0\)$/, 'background-image': /^none$/, opacity: /^1$/, visibility: /^visible$/, 'letter-spacing': /^normal$/, 'text-align': /^(start|-webkit-auto)$/, 'text-overflow': /^clip$/, padding: /^0px$/, margin: /^0px$/, border: /^0px none/, 'border-radius': /^0px$/, 'box-shadow': /^none$/, outline: / none /, cursor: /^auto$/, overflow: /^visible$/, stroke: /^none$/, fill: /^rgb\(0, 0, 0\)$/, 'stroke-width': /^1px$/, 'z-index': /^auto$/, 'pointer-events': /^auto$/, transition: /^all( 0s ease 0s)?$/, animation: /^(none|auto|normal|none 0s ease 0s 1 normal none running)$/, transform: /^none$/ };
  window.lookOf = (el, pseudo = null) => {
    const s = getComputedStyle(el, pseudo);
    return LOOKS.map((k) => [k, s.getPropertyValue(k)]).filter(([k, v]) => v && !PLAIN[k]?.test(v)).map(([k, v]) => `${k}: ${v}`).join('; ');
  };
  /** Every element in `root` (of `which` kind) that has a place, from the top: what it is, what it says itself, its box and its look, and what is drawn before and after it. */
  window.drawn = (root, from = null, which = '*') =>
    [...root.querySelectorAll(which)].filter((el) => !/^(style|script)$/i.test(el.localName)).flatMap((el) => {
      const box = window.at(el, from);
      if (!box) return [];
      const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join('').trim();
      const says = ['role', 'title', 'aria-label', 'aria-checked', 'aria-selected', 'aria-pressed', 'placeholder', 'd'].map((a) => el.hasAttribute(a) && `${a}=${el.getAttribute(a)}`).filter(Boolean).join(' ');
      const out = { is: [el.localName, ...el.classList].join('.'), box, look: window.lookOf(el) };
      if (own) out.own = own;
      if (says) out.says = says;
      if (el.value) out.value = el.value;
      for (const p of ['::before', '::after']) {
        const s = getComputedStyle(el, p);
        if (!/^(none|normal)$/.test(s.content)) out[p] = [s.content, s.left, s.top, s.width, s.height, window.lookOf(el, p)];
      }
      return [out];
    });
}

/** FONT=Verdana: everything is written in this, as on a machine that has other letters. (It has to be one of the machine's own.) */
export const letters = (html) => {
  const font = process.env.FONT;
  if (!font) return html;
  const faces = ['Google Sans', 'Google Sans Text', 'Roboto', 'RobotoDraft', 'Helvetica', 'Arial'].map((f) => `@font-face { font-family: "${f}"; src: local("${font}"); }`).join('\n');
  return html.replace('<head>', `<head><style>${faces}</style>`);
};
/** The same for what is only said to be without serifs. Told to each page before it goes anywhere. */
export async function plainLetters(page) {
  const font = process.env.FONT;
  if (font) await (await page.context().newCDPSession(page)).send('Page.setFontFamilies', { fontFamilies: { standard: font, sansSerif: font } });
}
