// The whole window, scene by scene, for e2e/v2-whole-look.mjs: always the same mail on the same page (v2.mjs) in the
// same window, brought to the same place by the same hands, then a picture of it and the parts of it by name: each with
// its box, its colours and letters.
import { barLook } from './bar.mjs';
import { ACCOUNT, clickBundle, ELSEWHERE, fakeGmail, GMAIL, idOf, mail, until } from './v2.mjs';

const COLORS = { Work: '#16a765', Plain: '#e1e3e1', Family: '#ffd6e0', 'Clients/Acme': '#4986e7' };
const LONG = 'A subject with so many words in it that it does not fit on the line of its row, whatever the window, and is cut short at the end of it';
const N = 40;
/** The newest is number 40. Those of Work are read but for every seventh; three without a label; some with a star, files, several senders. */
export const MAILS = Array.from({ length: N }, (_, i) => N - i).map((n) =>
  mail(n, {
    unread: n % 7 === 3,
    starred: n % 10 === 6,
    important: n % 13 === 0,
    attachment: n % 9 === 5,
    labels: n % 12 === 1 ? [] : [n % 3 ? 'Work' : 'Family', ...(n % 5 ? [] : ['Plain']), ...(n % 8 === 4 ? ['Clients/Acme'] : [])],
    labelColors: COLORS,
    ...(n % 6 === 2 ? { subject: LONG } : {}),
    ...(n % 11 === 0 ? { senders: ['First', 'Second'] } : {}),
  }),
);
/** An email of the bundle Work that is read, and one after it. */
const READ = 35;

/** What the stand-in page alone has (e2e/v2-cards.mjs, e2e/lib/home.mjs). */
const OWN = '.T1fcme tr.zA { content-visibility: visible; } tr.zA.btb { outline: 0; } div.ar5 > span.Di { display: flex; height: 20px; }';
/** Gmail's toolbars: over an email they look as over a list. */
const bars = (dark) => barLook(dark) + barLook(dark).split('\n').filter((line) => line.includes('div.aqK')).join('\n').replaceAll('div.aqK', 'div.aeH');
/** Gmail in its dark theme, as far as the stand-in draws it. An email stays dark on white in it (live 2026-12-20: lib/gmail-dom/readTop.ts). */
const DARK = `html, body { background: #111 !important; }
div[role="main"] div.fake-top, div[role="main"] div.bh { background: #fff; color: #1f1f1f; }
header form { background: #2d2e30; } header form input { color: #e3e3e3; } header form input::placeholder { color: #c4c7c5; }
div.bkK > div.nH, div.Tm:has(h2.hP):not(:has(div.S3 h2.hP)), div.a98.iY { background: #1f1f1f; } table.F, div.aeF { color: #e3e3e3; } div.aeN { color: #c4c7c5; }
div.J-M { background: #2d2e30; color: #e3e3e3; }`;

/** The scenes there are, by the tab they are seen in: the one after the other. */
const SCENES = {
  whole: ['home', 'home, the cursor two down', 'bundle', 'bundle, the picker over a row', 'bundle, three ticked', 'bundle, folded panel', 'bundle, view all', 'alone, an email', 'alone, the picker over an email', 'bundle, the notice'],
  split: ['split, nothing open, home', 'split, nothing open, a bundle', 'split, an email', 'split, the picker over an email', 'split, three ticked beside an email', 'split, the notice'],
  pane: ['pane empty, home', 'pane empty, a bundle'],
  first: ['first frame, no list yet'],
};

/**
 * Each scene of `scenes` (all of them when that is empty; those with one of the words in their name otherwise):
 * { file, parts }.
 */
export async function whole(b, { width, height, theme, prefs = {}, scenes = [], settings = {} }) {
  const page = await b.ctx.newPage();
  await page.setViewportSize({ width, height });
  const got = {};
  const errors = [];
  const wait = (ms) => page.waitForTimeout(ms);
  const away = async () => {
    await page.mouse.move(2, 2);
    await wait(200);
  };
  const wanted = (name) => !scenes.length || scenes.some((w) => name.includes(w));
  const css = OWN + bars(theme === 'dark') + (theme === 'dark' ? DARK : '');
  await b.keep('settings:' + ACCOUNT, { pinned: ['Work', 'Family'], home: [{ id: 'a', name: 'Starred', query: 'is:starred' }, { id: 'c', name: 'Important', query: 'is:important' }], ...settings });

  /** A tab of its own on Gmail's page. */
  const open = async (setup, prefs2 = {}) => {
    await b.keep('prefs', { hideEmptyPane: true, ...prefs, ...prefs2 });
    b.serve('<!doctype html><title>Gmail</title>');
    await page.goto(ELSEWHERE);
    b.serve((await fakeGmail({ mails: MAILS, quirks: { bySelf: 0 }, account: ACCOUNT, bar: true, ...setup }, css)).replace('<head>', `<head><title>Inbox (${MAILS.filter((f) => f.unread).length}) - ${ACCOUNT} - Gmail</title>`));
    await page.goto(GMAIL + '#inbox');
  };
  /** Home stands with its rows. */
  const home = async () => {
    await until(page, () => document.querySelectorAll('#tidings-list [data-tidings-row]').length > 3 && !document.querySelector('[data-grey]') && window.gmail.searched && window.gmailRests(), null, 40_000);
    await wait(1200);
    await away();
  };
  const bundle = async (key) => {
    await clickBundle(page, key);
    await wait(700);
    await away();
  };
  const rowOf = (n) => `#tidings-list [data-tidings-row="${idOf(n)}"]`;
  const read = async (n) => {
    await page.locator(rowOf(n) + ' .bog >> visible=true').first().click();
    await until(page, (id) => [...document.querySelectorAll('div[role="main"] h2.hP')].some((h) => h.offsetWidth && h.getAttribute('data-thread-perm-id') === id), idOf(n));
    await wait(1000);
    await away();
  };
  const press = async (...keys) => {
    for (const k of keys) await page.keyboard.press(k);
    await wait(700);
  };
  /** The picker is asked for. */
  const label = async () => {
    await press('l');
    await wait(600);
  };
  /** The scene as it stands, under this name. */
  const take = async (name, act = async () => {}) => {
    try {
      await act();
      if (!wanted(name)) return;
      await page.evaluate(() => new Promise((then) => requestAnimationFrame(() => requestAnimationFrame(then))));
      got[name] = { file: await page.screenshot(), parts: await parts(page) };
    } catch (e) {
      errors.push(`${name}: ${String(e).slice(0, 300)}`);
      console.log(`!! ${width}x${height} ${theme}: ${name}: ${String(e).slice(0, 300)}`);
    }
  };
  const tick = async (n) => {
    await page.evaluate(([rows, n]) => {
      for (const r of [...document.querySelectorAll(rows)].filter((r) => r.offsetWidth).slice(1, n + 1)) r.querySelector('.oZ-jc').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    }, ['#tidings-list [data-tidings-row]', n]);
    await wait(400);
  };
  const any = (names) => names.some(wanted);

  if (any(SCENES.whole)) {
    await open({});
    await take('home', home);
    await take('home, the cursor two down', () => press('j', 'j'));
    await take('bundle', () => bundle('label:Work'));
    await take('bundle, the picker over a row', () => label());
    await take('bundle, three ticked', async () => {
      await press('Escape');
      await tick(3);
    });
    await tick(3);
    await take('bundle, folded panel', () => press('\\'));
    await press('\\');
    await take('bundle, view all', async () => {
      await page.evaluate(() => [...document.querySelector('#tidings-list > .tidings-head').shadowRoot.querySelectorAll('.bh-acts > button')].at(-1).click());
      await wait(2000);
      await away();
    });
    await take('alone, an email', async () => {
      await bundle('label:Family');
      await bundle('label:Work');
      await read(READ);
    });
    await take('alone, the picker over an email', () => label());
    await take('bundle, the notice', async () => {
      await press('Escape');
      await press('Escape');
      await press('e');
      await wait(1200);
      await away();
    });
  }
  if (any(SCENES.split)) {
    await open({ split: true });
    await take('split, nothing open, home', home);
    await take('split, nothing open, a bundle', () => bundle('label:Work'));
    await take('split, an email', () => read(READ));
    await take('split, the picker over an email', () => label());
    await take('split, three ticked beside an email', async () => {
      await press('Escape');
      await tick(3);
    });
    await tick(3);
    await take('split, the notice', async () => {
      await press('e');
      await wait(1500);
      await away();
    });
  }
  if (any(SCENES.pane)) {
    await open({ split: true }, { hideEmptyPane: false });
    await take('pane empty, home', home);
    await take('pane empty, a bundle', () => bundle('label:Work'));
  }
  if (any(SCENES.first)) {
    // (A tab begins as the one before it was left.)
    await open({});
    await home();
    await open({ listMs: 9000 });
    await take('first frame, no list yet', async () => {
      await until(page, () => !!document.getElementById('tidings-panel')?.offsetWidth, null, 8000);
      await wait(900);
      await away();
    });
  }
  await page.close();
  if (errors.length) got.errors = errors;
  return got;
}

/** The parts of the window that is on screen, by name: { box (`at` in approved.mjs), and what it looks like }. */
const parts = (page) =>
  page.evaluate(() => {
    const out = {};
    const on = (e) => !!e && e.getBoundingClientRect().width > 0 && e.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    const all = (s, root = document) => [...(root?.querySelectorAll(s) ?? [])].filter(on);
    const add = (name, e, look = ['color', 'backgroundColor', 'fontSize', 'fontWeight', 'fontFamily', 'opacity', 'borderRadius', 'boxShadow'], words = false) => {
      if (!on(e)) return;
      const s = getComputedStyle(e);
      out[name] = { box: window.at(e), ...(look.length ? { look: look.map((k) => `${k}: ${s[k]}`).join('; ') } : {}), ...(words ? { words: e.textContent.trim().replace(/\s+/g, ' ') } : {}) };
    };
    const PLACE = [];
    const panel = document.querySelector('#tidings-panel');
    add('panel', panel, PLACE);
    const p = panel?.shadowRoot;
    for (const s of ['.head', '.title', '.list', '.foot', '.sum']) add('panel ' + s, all(s, p)[0], undefined, /sum|title/.test(s));
    all('.head button, .foot button', p).forEach((e, i) => add(`panel button ${i}`, e, ['color', 'backgroundColor', 'opacity']));
    all('.bun', p).forEach((e, i) => {
      const name = e.querySelector('.name')?.textContent ?? i;
      add(`panel row ${i} ${name}`, e);
      for (const s of ['.name', '.c', '.new', '.sq', '.home-ic', '.mark']) add(`panel row ${i} ${name} ${s}`, all(s, e)[0], undefined, s === '.c');
    });
    all('.sep', p).forEach((e, i) => add(`panel line ${i}`, e));
    const head = document.querySelector('#tidings-list > .tidings-head');
    add('header', head, PLACE);
    for (const s of ['h1', '.bh-dot', '.bh-home', '.bh-new']) add('header ' + s, all(s, head?.shadowRoot)[0], undefined, true);
    all('.bh-acts > button', head?.shadowRoot).forEach((e, i) => add(`header button ${e.getAttribute('aria-label')}`, e, ['color', 'backgroundColor', 'opacity']));
    // (The one over an email in place of the list is Gmail's own.)
    const reading = all('div[role="main"] h2.hP')[0];
    const bar = all('#tidings-list .tidings-bar div.G-atb')[0];
    for (const e of bar ? all('.T-I, a.d-Na-JX-I, .Dj', bar) : []) add('toolbar ' + (e.getAttribute('data-tooltip') || e.title || e.className.split(' ')[0]), e, ['color', 'opacity'], e.matches('.Dj'));
    const list = document.querySelector('#tidings-list .tf');
    const rows = all('tr.zA', list ?? null);
    const TEXT = ['color', 'fontSize', 'fontWeight', 'fontFamily', 'opacity'];
    const top = (r) => r.getBoundingClientRect().top;
    rows.filter((r) => top(r) < innerHeight).sort((p, q) => top(p) - top(q)).forEach((r, i) => {
      const id = r.getAttribute('data-tidings-row').split(':')[1] - 1000;
      add(`row ${i} ${id}`, r, PLACE);
      out[`row ${i} ${id}`].mark = ['btb', 'x7', 'zE'].filter((c) => r.classList.contains(c)).join(' ');
      for (const [name, s] of Object.entries({ sender: '.yW', words: '.bog > span', snippet: '.y2', star: '.T-KT', tick: '.oZ-jc', date: '.xW span', clip: 'td.yf img' })) add(`row ${i} ${id} ${name}`, all(s, r)[0], TEXT);
      all('.ar.as', r).forEach((e, j) => add(`row ${i} ${id} chip ${j}`, e, PLACE, true));
    });
    all('.tidings-card').forEach((h, i) => (out[`card ${i}`] = { words: [...h.querySelectorAll('.tidings-card-name, .tidings-card-count')].map((e) => e.textContent).join(' ') }));
    add('divider', all('#tidings-divide')[0], ['backgroundColor']);
    if (reading) {
      add('subject', reading, TEXT);
      add('text', all('div[role="main"] .a3s')[0], TEXT);
      all('div[role="main"] .ahR').forEach((e, i) => add(`email chip ${i}`, e, PLACE, true));
      const rest = ['', 'Select', 'Refresh', 'Toggle split pane mode', 'Input tools', 'Select input tool'];
      for (const e of all('div.aeH .T-I')) if (!rest.includes(e.title)) add('email button ' + e.title, e, ['opacity', 'filter']);
    }
    const boxes = [...document.querySelectorAll('*')].filter((e) => e.shadowRoot?.querySelector('.lp'));
    const lp = boxes[0]?.shadowRoot ?? null;
    for (const s of ['.lp', '.lp-scrim', '.lp-ctx', '.lp-f', 'input']) add('picker ' + s, all(s, lp)[0], undefined, /ctx|-f/.test(s));
    all('.lp-i', lp).slice(0, 8).forEach((e, i) => {
      add(`picker row ${i}`, e, undefined, true);
      add(`picker row ${i} square`, all('.lp-sq', e)[0]);
    });
    add('notice', all('div.b8.bAp div.vh, [data-tidings-notice] div.vh')[0], undefined, true);
    add('on and off', all('[aria-pressed]', document.querySelector('header'))[0] ?? [...document.querySelectorAll('header *')].find((e) => e.shadowRoot));
    return out;
  });
