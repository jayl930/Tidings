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
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, normalize, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

const PAGE = ['document', 'window', 'location', 'navigator', 'localStorage', 'sessionStorage', 'MutationObserver', 'chrome', 'browser'];
const TIME = ['setTimeout', 'setInterval', 'requestAnimationFrame', 'requestIdleCallback', 'queueMicrotask', 'Date', 'performance'];
const CHANCE = ['Math.random', 'crypto'];

/** Each new folder: the folders it may import from, and the names that must not appear in its code. */
const LAYERS: Record<string, { may: string[]; without: string[] }> = {
  'lib/core': { may: ['lib/core'], without: [...PAGE, ...TIME, ...CHANCE] },
  'lib/sim': { may: ['lib/core', 'lib/sim'], without: [...PAGE, ...TIME, ...CHANCE] },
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

  it('each folder imports only from the folders it may: never from the old code, a package or the page', () => {
    const wrong: string[] = [];
    for (const f of files) {
      const { may } = LAYERS[layerOf(f)!]!;
      for (const target of imports(f, parsed.get(f)!.text)) {
        if (!may.some((l) => target.startsWith(l + '/'))) wrong.push(`${f} imports ${target}`);
      }
    }
    expect(wrong).toEqual([]);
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

  it('keeps the page, timers, the clock and chance out of the core and its model', () => {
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
  });
});
