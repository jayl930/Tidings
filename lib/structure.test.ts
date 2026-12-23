/**
 * The shape of the new structure, checked on every run so that it cannot
 * erode: which folder may use which, no import cycles, and what the core
 * must stay free of. A folder joins LAYERS when it is added.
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
 * - lib/fakepage: Gmail's page for tests, drawn the way Gmail draws its
 *   own, on the model's clock and chance.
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

/**
 * Each new folder: the folders it may import from, the packages it may
 * (none when left out), and the names that must not appear in its code.
 */
const LAYERS: Record<string, { may: string[]; packages?: string[]; without: string[] }> = {
  'lib/core': { may: ['lib/core'], without: [...PAGE, ...TIME, ...CHANCE] },
  // The rules of the random run are written with the test runner's `expect`.
  'lib/sim': { may: ['lib/core', 'lib/sim'], packages: ['vitest'], without: [...PAGE, ...TIME, ...CHANCE] },
  'lib/engine': { may: ['lib/core', 'lib/engine'], without: [...PAGE, ...TIME, ...CHANCE] },
  'lib/fakepage': { may: ['lib/core', 'lib/sim', 'lib/engine', 'lib/fakepage'], packages: ['happy-dom'], without: [...PAGE, ...TIME, ...CHANCE] },
};

/** The source files of a folder (tests left out), as paths from the repo root. */
function sources(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(join(ROOT, dir))) {
    const path = join(dir, name);
    if (statSync(join(ROOT, path)).isDirectory()) out.push(...sources(path));
    else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(path);
  }
  return out;
}

/**
 * A file's text without its comments (`text`), and without its strings as
 * well (`code`): what is left is what runs.
 */
function strip(src: string): { text: string; code: string } {
  let text = '';
  let code = '';
  let i = 0;
  while (i < src.length) {
    const two = src.slice(i, i + 2);
    if (two === '//') {
      while (i < src.length && src[i] !== '\n') i++;
    } else if (two === '/*') {
      i = src.indexOf('*/', i + 2);
      i = i < 0 ? src.length : i + 2;
    } else if (src[i] === "'" || src[i] === '"' || src[i] === '`') {
      const quote = src[i]!;
      let j = i + 1;
      while (j < src.length && src[j] !== quote) j += src[j] === '\\' ? 2 : 1;
      text += src.slice(i, j + 1);
      code += quote + quote;
      i = j + 1;
    } else {
      text += src[i];
      code += src[i];
      i++;
    }
  }
  return { text, code };
}

/** What a file imports, as paths from the repo root without extension; a package or an alias as it is written. */
function imports(file: string, text: string): string[] {
  const out: string[] = [];
  const re = /\bfrom\s*['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]|\bimport\s*['"]([^'"]+)['"]/g;
  for (const m of text.matchAll(re)) {
    const spec = (m[1] ?? m[2] ?? m[3])!;
    out.push(spec.startsWith('.') ? normalize(join(dirname(file), spec)).replace(/\\/g, '/') : spec);
  }
  return out;
}

const files = Object.keys(LAYERS).flatMap(sources);
const parsed = new Map(files.map((f) => [f, strip(readFileSync(join(ROOT, f), 'utf8'))]));
const layerOf = (path: string) => Object.keys(LAYERS).find((l) => path.startsWith(l + '/'));

describe('the new structure', () => {
  it('has the folders it is made of', () => {
    for (const layer of Object.keys(LAYERS)) expect(sources(layer).length, layer).toBeGreaterThan(0);
  });

  it('each folder imports only from the folders it may: never from the old code, and no package but the ones named for it', () => {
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

  it('keeps the page, timers, the clock and chance out of every folder: the engine is handed them', () => {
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
      if (f === HANDS) continue;
      const { code } = parsed.get(f)!;
      for (const name of ACTS) {
        // Sent, made or called: `x.dispatchEvent(`, `new MouseEvent(`, `row.click()`.
        const re = new RegExp(`(?<![\\w$])${name}\\s*\\(`);
        const line = code.split('\n').findIndex((l) => re.test(l));
        if (line >= 0) wrong.push(`${f}:${line + 1} uses ${name}`);
      }
    }
    expect(wrong).toEqual([]);
    expect(parsed.get(HANDS)!.code).toMatch(/dispatchEvent\(/);
  });
});

describe('the checks themselves', () => {
  it('see through comments and strings', () => {
    const { text, code } = strip("const a = 'window'; // document\n/* setTimeout */ const b = `x`;\nimport { c } from './c';");
    expect(code).not.toMatch(/window|document|setTimeout/);
    expect(text).toContain("'./c'");
    expect(imports('lib/core/a.ts', text)).toEqual(['lib/core/c']);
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

  it('would catch an event sent to the page', () => {
    const find = (src: string, name: string) => new RegExp(`(?<![\\w$])${name}\\s*\\(`).test(strip(src).code);
    expect(find("el.dispatchEvent(new view.MouseEvent('mousedown'))", 'dispatchEvent')).toBe(true);
    expect(find("el.dispatchEvent(new view.MouseEvent('mousedown'))", 'MouseEvent')).toBe(true);
    expect(find('row.click();', 'click')).toBe(true);
    expect(find("button.addEventListener('click', fn); const clicked = 1; onclick(x);", 'click')).toBe(false);
  });
});
