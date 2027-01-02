/**
 * The shape of the code, checked on every run so that it cannot erode:
 * which folder may use which, no import cycles, what the core must stay
 * free of, and that nothing lies about that nobody uses. A folder joins
 * LAYERS when it is added.
 *
 * - lib/core: what Tidings knows and what it asked of Gmail. Plain
 *   TypeScript: no page, no timers, no clock, no chance. "Later" is always
 *   an event that comes in.
 * - lib/sim: the model of Gmail the core is tested against. Its time and
 *   its chance are its own (lib/sim/sched.ts), so a run repeats exactly.
 * - lib/engine: the only code that reads Gmail's page and makes Gmail do
 *   something. The page, time and the browser's word when something
 *   changed all come to it through one door (lib/engine/env.ts): no file
 *   of it reaches for the browser by itself, and browser.ts, which is that
 *   door in Gmail's tab, is handed its window. Only press.ts makes Gmail
 *   believe the user did something.
 * - lib/widgets: what we draw ourselves, from nothing of Gmail's: the
 *   panel of bundles, the header of the bundle on screen, the label
 *   picker. Each is handed the element it draws in and the state to draw,
 *   and says what was clicked: it knows the core's words and nothing else,
 *   not the engine, not the page. Its classes are its own, inside its own
 *   shadow root.
 * - lib/screen: our own list, what is on show, the keys. It draws from the
 *   core and asks the engine for what is Gmail's (its rows to copy, where
 *   our list stands): Gmail's markup stays in lib/engine. No timers of
 *   its own: the screen is one computation, made again after anything
 *   changed. Only three things go by time, which they are handed: the
 *   motion of the rows (motion.ts, through the engine's door), the steps
 *   from one email to the next (reading.ts: Gmail is asked for the one the
 *   keys rest on) and the notice, which goes by itself (notice.ts). Nothing
 *   else waits for any of them.
 * - lib/app: the layers put together, and the switch for bundles, which
 *   decides whether they run. Time and the page come to it through the
 *   engine's door too, and what it hears of the tab it is handed the tab's
 *   window for. What the user set comes to it through a door of its own
 *   (stored.ts): the browser's storage stays with the script that starts
 *   everything.
 * - lib/fakepage: Gmail's page for tests, drawn the way Gmail draws its
 *   own. Its document, its tab and its clock are handed to it: the model's
 *   in a unit test (testPage.ts), the browser's own in a browser test.
 *
 * Three folders work in a page of their own, and reach for it by themselves:
 * - lib/sort: "Sort existing mail". It works in Gmail's own Filters
 *   settings, where nothing of ours is on screen but the panel, and has its
 *   own hands for Gmail's dialogs there. It talks with the options page
 *   through the browser's storage, and knows nothing of the rest: the script
 *   that starts everything hands it to lib/app/sorting.ts, which has the way
 *   there and back, and its "apply my label rules" to lib/app/oldMail.ts.
 * - lib/labels: the user's labels, listed and changed for the options page as
 *   lib/sort does it with the filters: in Gmail's own Labels settings, and for
 *   a colour in Gmail's menu at the left.
 * - lib/options: what stands behind the options page (ui/options): the
 *   settings and the label log as they are kept. The page is an ordinary one
 *   of ours, not Gmail's.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, normalize, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

const PAGE = ['document', 'window', 'location', 'navigator', 'localStorage', 'sessionStorage', 'MutationObserver', 'chrome', 'browser'];
const TIME = ['setTimeout', 'setInterval', 'requestAnimationFrame', 'requestIdleCallback', 'queueMicrotask', 'Date', 'performance'];
const CHANCE = ['Math.random', 'crypto'];

/** What makes a page believe the user did something. */
const ACTS = ['dispatchEvent', 'MouseEvent', 'KeyboardEvent', 'PointerEvent', 'InputEvent', 'click', 'focus'];
/** The one file that may. */
const HANDS = 'lib/engine/press.ts';
/** The one that knows where Gmail is to be: whoever sends it anywhere does so through its door. */
const COURSE = 'lib/engine/course.ts';
/** Who else holds the means to send Gmail somewhere without a word to that one, and why. */
const PAST_THE_DOOR: Record<string, string> = {
  'lib/engine/env.ts': 'says what it is',
  'lib/engine/browser.ts': 'makes it',
  'lib/engine/strays.ts': 'hands it on',
  'lib/engine/gmailPort.ts': 'hands it on',
  'lib/app/app.ts': 'hands it on',
  'lib/app/onOff.ts': 'hands it on',
  'lib/app/sorting.ts': 'sends Gmail to its filters and back, also where bundles are off and there is no engine',
};
/** And the user's own hands, on the page made for tests: in random use of it, and as it is taken somewhere. */
const USER = ['lib/fakepage/onScreen.ts', 'lib/fakepage/userHand.ts'];
/** The one thing we draw that is typed into: its own box has the browser's focus while it is up, and whoever had it before gets it back. */
const BOX = 'lib/widgets/picker.ts';
/** Gmail's own menus with a filter box, its questions and its window for a new message take the focus when they open, and so do those on the page made for tests. That page moves it about as Gmail does, too. */
const MENUS = ['lib/fakepage/message.ts', 'lib/fakepage/windows.ts', 'lib/fakepage/page.ts', 'lib/fakepage/labelMenu.ts', 'lib/fakepage/moveMenu.ts', 'lib/fakepage/rowMenu.ts', 'lib/fakepage/hands.ts'];
/** The box of a reply on the page made for tests: as on Gmail's, the caret goes into it by itself, and it tells of input that nobody typed. */
const REPLY = 'lib/fakepage/replyBox.ts';

/** The folders with a page of their own to work in. */
const OWN_PAGE = ['lib/sort', 'lib/labels', 'lib/options'];

/**
 * Each folder: the folders it may import from, the packages it may
 * (none when left out), and the names that must not appear in its code.
 */
const LAYERS: Record<string, { may: string[]; packages?: string[]; without: string[] }> = {
  'lib/core': { may: ['lib/core'], without: [...PAGE, ...TIME, ...CHANCE] },
  // The rules of the random run are written with the test runner's `expect`.
  'lib/sim': { may: ['lib/core', 'lib/sim'], packages: ['vitest'], without: [...PAGE, ...TIME, ...CHANCE] },
  'lib/engine': { may: ['lib/core', 'lib/engine'], without: [...PAGE, ...TIME, ...CHANCE] },
  'lib/widgets': { may: ['lib/core', 'lib/widgets'], without: [...PAGE, ...TIME, ...CHANCE] },
  'lib/screen': { may: ['lib/core', 'lib/engine', 'lib/widgets', 'lib/screen'], without: [...PAGE, ...TIME, ...CHANCE] },
  'lib/app': { may: ['lib/core', 'lib/engine', 'lib/widgets', 'lib/screen', 'lib/app'], without: [...PAGE, ...TIME, ...CHANCE] },
  'lib/fakepage': { may: ['lib/core', 'lib/sim', 'lib/engine', 'lib/widgets', 'lib/screen', 'lib/app', 'lib/fakepage'], packages: ['happy-dom'], without: [...PAGE, ...TIME, ...CHANCE] },
  'lib/sort': { may: ['lib/sort'], packages: ['wxt/utils/storage'], without: [] },
  'lib/labels': { may: ['lib/sort', 'lib/labels'], packages: ['wxt/utils/storage'], without: [] },
  'lib/options': { may: ['lib/core', 'lib/app', 'lib/sort', 'lib/labels', 'lib/options'], packages: ['wxt/utils/storage', '@preact/signals'], without: [] },
};
/** What only tests use, and may. */
const FOR_TESTS = ['lib/sim', 'lib/fakepage'];

/** The source files of a folder (tests left out), as paths from the repo root. `kind`: which files count as such. */
function sources(dir: string, kind = /\.tsx?$/): string[] {
  const out: string[] = [];
  for (const name of readdirSync(join(ROOT, dir))) {
    const path = join(dir, name);
    if (statSync(join(ROOT, path)).isDirectory()) out.push(...sources(path, kind));
    else if (kind.test(name) && !/\.test\.tsx?$/.test(name)) out.push(path);
  }
  return out;
}

/** The folders that draw our own screen: Gmail's markup is not theirs to know. */
const OURS = ['lib/screen', 'lib/app'];

/**
 * A class of the page named in a string: '.zA', 'td.xY', 'div.nH.bkK'. What
 * a template fills in (`${f.unread}`) is not part of the string.
 */
const namesClass = (str: string): boolean => /(^|[\s>+~,(\]])[a-z0-9]*\.[A-Za-z_][\w-]*/.test(str.replace(/\$\{[^}]*\}/g, ''));

/**
 * A file's text without its comments (`text`), and without its strings as
 * well (`code`): what is left is what runs. `strings`: what was between
 * the quotes.
 */
function strip(src: string): { text: string; code: string; strings: string[] } {
  let text = '';
  let code = '';
  const strings: string[] = [];
  let i = 0;
  while (i < src.length) {
    const two = src.slice(i, i + 2);
    if (two === '//') {
      while (i < src.length && src[i] !== '\n') i++;
    } else if (two === '/*') {
      i = src.indexOf('*/', i + 2);
      i = i < 0 ? src.length : i + 2;
    } else if (src[i] === '/' && /(?:^|[(,=:[!&|?{};]|=>|\breturn)\s*$/.test(code.slice(-40))) {
      // A pattern: a quote in it begins no string.
      let j = i + 1;
      for (let set = false; j < src.length && (set || src[j] !== '/'); j++) {
        if (src[j] === '\\') j++;
        else if (src[j] === '[') set = true;
        else if (src[j] === ']') set = false;
      }
      text += src.slice(i, j + 1);
      code += src.slice(i, j + 1);
      i = j + 1;
    } else if (src[i] === "'" || src[i] === '"' || src[i] === '`') {
      const quote = src[i]!;
      let j = i + 1;
      while (j < src.length && src[j] !== quote) j += src[j] === '\\' ? 2 : 1;
      text += src.slice(i, j + 1);
      strings.push(src.slice(i + 1, j));
      code += quote + quote;
      i = j + 1;
    } else {
      text += src[i];
      code += src[i];
      i++;
    }
  }
  return { text, code, strings };
}

/** What a file imports, as paths from the repo root without extension; a package or an alias as it is written. */
function imports(file: string, text: string): string[] {
  const out: string[] = [];
  // (The word in a list of words, 'from', 'subject', is no import.)
  const re = /(?<!['"])\bfrom\s*['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]|\bimport\s*['"]([^'"]+)['"]/g;
  for (const m of text.matchAll(re)) {
    const spec = (m[1] ?? m[2] ?? m[3])!;
    out.push(spec.startsWith('.') ? normalize(join(dirname(file), spec)).replace(/\\/g, '/') : spec);
  }
  return out;
}

const files = Object.keys(LAYERS).flatMap((dir) => sources(dir));
const parsed = new Map(files.map((f) => [f, strip(readFileSync(join(ROOT, f), 'utf8'))]));
const layerOf = (path: string) => Object.keys(LAYERS).find((l) => path.startsWith(l + '/'));

/**
 * What the browser is given: the scripts and pages of the extension, with all
 * they import, and what that imports. A page names its scripts as `src`.
 */
function reached(all: readonly string[]): Set<string> {
  const there = new Set(all);
  const out = new Set<string>();
  const go = (file: string): void => {
    if (out.has(file)) return;
    out.add(file);
    const src = readFileSync(join(ROOT, file), 'utf8');
    const named = file.endsWith('.html') ? [...src.matchAll(/\bsrc="(\.[^"]+)"/g)].map((m) => normalize(join(dirname(file), m[1]!))) : file.endsWith('.css') ? [] : imports(file, strip(src).text);
    for (const target of named) for (const path of [target, target + '.ts', target + '.tsx', target + '/index.ts']) if (there.has(path)) go(path);
  };
  // (As WXT finds them: a file in entrypoints, or the index of a folder there.)
  for (const file of all) if (/^entrypoints\/([^/]+|[^/]+\/index)\.(tsx?|html)$/.test(file)) go(file);
  return out;
}

describe('the structure', () => {
  it('has the folders it is made of, and no other', () => {
    for (const layer of Object.keys(LAYERS)) expect(sources(layer).length, layer).toBeGreaterThan(0);
    expect(readdirSync(join(ROOT, 'lib')).filter((name) => statSync(join(ROOT, 'lib', name)).isDirectory()).map((name) => 'lib/' + name).sort()).toEqual(Object.keys(LAYERS).sort());
  });

  it('has no file that nobody uses: each is reached from the scripts and pages of the extension, or is there for the tests', () => {
    const all = ['lib', 'ui', 'entrypoints'].flatMap((dir) => sources(dir, /\.(tsx?|css|html)$/));
    const used = reached(all);
    expect(all.filter((f) => !used.has(f) && !FOR_TESTS.includes(layerOf(f) ?? ''))).toEqual([]);
    // And what is there for the tests is not given to the browser.
    expect([...used].filter((f) => FOR_TESTS.includes(layerOf(f) ?? ''))).toEqual([]);
    expect(used.size).toBeGreaterThan(100);
  });

  it('each folder imports only from the folders it may, and no package but the ones named for it', () => {
    const wrong: string[] = [];
    for (const f of files) {
      const { may, packages = [] } = LAYERS[layerOf(f)!]!;
      for (const target of imports(f, parsed.get(f)!.text)) {
        if (!may.some((l) => target.startsWith(l + '/')) && !packages.includes(target)) wrong.push(`${f} imports ${target}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('keeps the core free of the engine and of everything made for tests', () => {
    expect(LAYERS['lib/core']!.may).toEqual(['lib/core']);
    expect(LAYERS['lib/engine']!.may).toEqual(['lib/core', 'lib/engine']);
    expect(LAYERS['lib/core']!.packages ?? []).toEqual([]);
    expect(LAYERS['lib/engine']!.packages ?? []).toEqual([]);
    // What we draw ourselves knows the core's words alone.
    expect(LAYERS['lib/widgets']!.may).toEqual(['lib/core', 'lib/widgets']);
    expect(LAYERS['lib/widgets']!.packages ?? []).toEqual([]);
  });

  it('has no import cycles', () => {
    const graph = new Map(files.map((f) => [f.replace(/\.tsx?$/, ''), imports(f, parsed.get(f)!.text)]));
    const state = new Map<string, 'open' | 'done'>();
    const cycles: string[] = [];
    const visit = (node: string, trail: string[]): void => {
      if (state.get(node) === 'done' || !graph.has(node)) return;
      if (state.get(node) === 'open') {
        cycles.push([...trail.slice(trail.indexOf(node)), node].map((n) => relative('lib', n)).join(' > '));
        return;
      }
      state.set(node, 'open');
      for (const next of graph.get(node)!) visit(next, [...trail, node]);
      state.set(node, 'done');
    };
    for (const node of graph.keys()) visit(node, []);
    expect(cycles).toEqual([]);
  });

  it('keeps the page, timers, the clock and chance out of every folder but the two with a page of their own: the engine is handed them', () => {
    expect(Object.keys(LAYERS).filter((l) => !LAYERS[l]!.without.length)).toEqual(OWN_PAGE);
    const wrong: string[] = [];
    for (const f of files) {
      const { code } = parsed.get(f)!;
      for (const name of LAYERS[layerOf(f)!]!.without) {
        const re = new RegExp(`(?<![\\w$.])${name.replace('.', '\\.')}(?![\\w$])`);
        const line = code.split('\n').findIndex((l) => re.test(l));
        if (line >= 0) wrong.push(`${f}:${line + 1} uses ${name}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('lets one file alone make Gmail believe the user did something', () => {
    const wrong: string[] = [];
    for (const f of files) {
      if (f === HANDS || USER.includes(f) || OWN_PAGE.includes(layerOf(f)!)) continue;
      const { code } = parsed.get(f)!;
      for (const name of ACTS) {
        if ((f === BOX || MENUS.includes(f)) && name === 'focus') continue;
        if (f === REPLY && (name === 'focus' || name === 'dispatchEvent')) continue;
        // Sent, made or called: `x.dispatchEvent(`, `new MouseEvent(`, `row.click()`.
        const re = new RegExp(`(?<![\\w$])${name}\\s*\\(`);
        const line = code.split('\n').findIndex((l) => re.test(l));
        if (line >= 0) wrong.push(`${f}:${line + 1} uses ${name}`);
      }
    }
    expect(wrong).toEqual([]);
    expect(parsed.get(HANDS)!.code).toMatch(/dispatchEvent\(/);
  });

  it('sends Gmail anywhere through one door, which says by whose word, and has one file write down where it is to be', () => {
    const wrong: string[] = [];
    for (const f of files) {
      if (f === COURSE || FOR_TESTS.includes(layerOf(f)!)) continue;
      const { code } = parsed.get(f)!;
      if (/(?<![\w$])Wheel(?![\w$])/.test(code) && !PAST_THE_DOOR[f]) wrong.push(`${f} holds the means to send Gmail anywhere`);
      if (PAST_THE_DOOR[f] === 'hands it on' && /(?<![\w$.])(env|wheel)\s*\.\s*(go|rewind)\s*\(/.test(code)) wrong.push(`${f} sends Gmail somewhere past the door`);
      if (/\.takeBack\s*\(/.test(code)) wrong.push(`${f} takes Gmail back by itself`);
      if (/course\s*\.\s*(at|to|by|since)\s*=(?!=)/.test(code)) wrong.push(`${f} writes down where Gmail is to be`);
    }
    expect(wrong).toEqual([]);
    expect(Object.keys(PAST_THE_DOOR).filter((f) => !/(?<![\w$])Wheel(?![\w$])/.test(parsed.get(f)?.code ?? ''))).toEqual([]);
  });

  it("keeps Gmail's markup in the engine: the screen and the app name no class of the page, and read or set none", () => {
    const wrong: string[] = [];
    for (const f of files) {
      if (!OURS.includes(layerOf(f)!)) continue;
      const { code, strings } = parsed.get(f)!;
      for (const name of ['classList', 'className']) {
        const line = code.split('\n').findIndex((l) => new RegExp(`(?<![\\w$])${name}(?![\\w$])`).test(l));
        if (line >= 0) wrong.push(`${f}:${line + 1} uses ${name}`);
      }
      for (const str of strings) if (namesClass(str)) wrong.push(`${f} names a class of the page in '${str}'`);
    }
    expect(wrong).toEqual([]);
    // The engine does: that is where the markup is known.
    expect(parsed.get('lib/engine/copy.ts')!.strings.some(namesClass)).toBe(true);
  });
});

describe('the checks themselves', () => {
  it('see through comments and strings', () => {
    const { text, code } = strip("const a = 'window'; // document\n/* setTimeout */ const b = `x`;\nimport { c } from './c';");
    expect(code).not.toMatch(/window|document|setTimeout/);
    expect(text).toContain("'./c'");
    expect(imports('lib/core/a.ts', text)).toEqual(['lib/core/c']);
    expect(imports('lib/core/a.ts', "const head = ['from', 'subject'];")).toEqual([]);
    // A quote in a pattern begins no string, and a division is no pattern.
    const odd = strip("const q = (s: string) => (/[\",/\\n]/.test(s) ? s.replace(/'/g, 'window') : s.length / 2); document.title; const h = 1 / 2;");
    expect(odd.code).toContain('document.title');
    expect(odd.strings).toEqual(['window']);
  });

  it('would catch a timer, a page object and a clock', () => {
    const find = (src: string, name: string) => new RegExp(`(?<![\\w$.])${name.replace('.', '\\.')}(?![\\w$])`).test(strip(src).code);
    expect(find('setTimeout(() => {}, 5);', 'setTimeout')).toBe(true);
    expect(find('const t = Date.now();', 'Date')).toBe(true);
    expect(find('x = Math.random();', 'Math.random')).toBe(true);
    expect(find('document.body', 'document')).toBe(true);
    // A field of our own with such a name is not the page.
    expect(find('this.view.location = 1; const windowed = 2;', 'location')).toBe(false);
    expect(find('const windowed = 2;', 'window')).toBe(false);
    // What a file is handed is not reached for.
    expect(find('win.setTimeout(fn, 5); new win.MutationObserver(fn);', 'setTimeout')).toBe(false);
    expect(find('win.setTimeout(fn, 5); new win.MutationObserver(fn);', 'MutationObserver')).toBe(false);
  });

  it('would catch a class of the page named in a string', () => {
    expect(namesClass('.zA')).toBe(true);
    expect(namesClass('td.oZ-x3')).toBe(true);
    expect(namesClass('div.nH.bkK')).toBe(true);
    expect(namesClass('table.F.zt tr.zA')).toBe(true);
    expect(namesClass('.bog > span')).toBe(true);
    expect(namesClass('[role="main"] .Dj')).toBe(true);
    // Our own marks, roles, tags, paths and what a template fills in are none.
    expect(namesClass('[data-tidings-row]')).toBe(false);
    expect(namesClass('input, textarea, [contenteditable="true"], [role="dialog"]')).toBe(false);
    expect(namesClass('../core/core')).toBe(false);
    expect(namesClass('./keys')).toBe(false);
    expect(namesClass('${f.unread}|${cursor}|${picked}')).toBe(false);
    expect(namesClass('[${ROW}]')).toBe(false);
    expect(strip("const a = 'x'; const b = `y ${c}`; // 'z'").strings).toEqual(['x', 'y ${c}']);
  });

  it('would catch an event sent to the page', () => {
    const find = (src: string, name: string) => new RegExp(`(?<![\\w$])${name}\\s*\\(`).test(strip(src).code);
    expect(find("el.dispatchEvent(new view.MouseEvent('mousedown'))", 'dispatchEvent')).toBe(true);
    expect(find("el.dispatchEvent(new view.MouseEvent('mousedown'))", 'MouseEvent')).toBe(true);
    expect(find('row.click();', 'click')).toBe(true);
    expect(find("button.addEventListener('click', fn); const clicked = 1; onclick(x);", 'click')).toBe(false);
  });
});
