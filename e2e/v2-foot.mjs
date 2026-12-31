// The foot of the panel (lib/widgets/foot.ts), in a real browser with the extension loaded: Gmail's own views that the
// user chose, as icons on one line.
// - the line, its icons and the three dots stand inside the panel, and there are no words but the name of the view on
//   show; that one has the mark of the bundle on screen: its colour, its corners, its height;
// - each of the nine names is there whole or not at all, with one to four views, from the least width of the panel to
//   the usual one, and nothing on the line is pushed out; at the usual width every name has room beside three more;
// - the settings page turns them on and off, no more than four, and sets their order: the tab goes along, and the menu
//   has those that are not there (screenshots: foot-new.png, foot-narrow.png and foot-settings.png, in the folder given
//   as the last argument).
import { check, launch, report, stageIs, until } from './lib/v2.mjs';
import { paneling, SETTINGS } from './lib/paneling.mjs';

const [ext, , out = '/tmp'] = process.argv.slice(2);
const b = await launch(ext);
const page = await b.ctx.newPage();
const { open, press } = paneling(b, page);
const NAMES = { starred: 'Starred', snoozed: 'Snoozed', imp: 'Important', sent: 'Sent', scheduled: 'Scheduled', drafts: 'Drafts', all: 'All mail', spam: 'Spam', trash: 'Trash' };

/** The line as it stands. Of the view on show: how much of its name there is to see, px of how many. */
const foot = () =>
  page.evaluate(() => {
    const root = document.getElementById('tidings-panel').shadowRoot;
    const r = (e) => e.getBoundingClientRect();
    const [aside, line, dots] = ['aside', '.foot', '.dots'].map((s) => r(root.querySelector(s)));
    const views = [...root.querySelectorAll('.view')];
    const on = root.querySelector('.view.on');
    const name = on?.querySelector('.nm');
    return {
      views: views.map((v) => v.title + (v === on ? '*' : '')),
      words: root.querySelector('.foot').innerText.trim(),
      sizes: views.filter((v) => v !== on).map((v) => [r(v).width, r(v).height]),
      wide: on && r(on).width,
      name: name && [r(name).width, name.scrollWidth],
      // Every icon in its button's middle or left part, nothing over the next, all left of the dots, and those in the panel.
      inside: [...views.map(r), dots].every((x, i, all) => x.left >= (i ? all[i - 1].right : aside.left) && x.right <= aside.right - 8 + 0.01),
      level: line.bottom === aside.bottom && views.every((v) => r(v).top === line.top),
    };
  });
const go = async (id) => {
  await page.evaluate((want) => [...document.getElementById('tidings-panel').shadowRoot.querySelectorAll('.view')].find((v) => v.title === want).click(), NAMES[id]);
  await until(page, (want) => document.getElementById('tidings-panel').shadowRoot.querySelector('.view.on')?.title === want, NAMES[id]);
};
const shows = (ids) => until(page, (want) => [...document.getElementById('tidings-panel').shadowRoot.querySelectorAll('.view')].map((v) => v.title).join() === want, ids.map((id) => NAMES[id]).join());
const wide = (w) => until(page, (want) => Math.abs(document.getElementById('tidings-panel').getBoundingClientRect().width - want) < 0.2, w);

// ---- as it comes ----
await b.keep(SETTINGS, { pinned: ['Work', 'Alpha'] });
await b.keep('prefs', {});
await open();
await shows(['sent', 'drafts']);
let f = await foot();
check('Sent and Drafts are there where nobody chose, as icons of one size, with no words', [f.views, f.words, f.sizes, f.inside, f.level], [['Sent', 'Drafts'], '', [[30, 34], [30, 34]], true, true]);
const marks = () =>
  page.evaluate(() => {
    const on = document.getElementById('tidings-panel').shadowRoot.querySelector('.bun.on, .view.on');
    const s = getComputedStyle(on);
    const name = getComputedStyle(on.querySelector('.name, .nm'));
    return [on.className, s.backgroundColor, s.borderRadius, s.height, name.color, name.fontSize];
  });
const [, ...bundle] = await marks();
await go('sent');
await stageIs(page, 'native');
const [is, ...mark] = await marks();
check('the view on show is marked as the bundle on screen was, and no bundle is', [is, mark], ['view on', bundle]);
f = await foot();
check('and says its name', [f.views, f.words, f.inside], [['Sent*', 'Drafts'], 'Sent', true]);
await page.mouse.move(700, 500);
await page.screenshot({ path: `${out}/foot-new.png`, clip: { x: 56, y: 480, width: 420, height: 320 } });

// ---- every name, whole or not at all ----
{
  const wrong = [];
  const cut = {};
  const ids = Object.keys(NAMES);
  for (const id of ids) {
    const others = ids.filter((x) => x !== id);
    await b.keep('prefs', { views: [id] });
    await shows([id]);
    await go(id);
    for (const many of [1, 2, 3, 4]) {
      const views = [id, ...others.slice(0, many - 1)];
      await b.keep('prefs', { views });
      await shows(views);
      // (The width alone, by hand: that is all the panel's edge does under the mouse.)
      const seen = await page.evaluate(() => {
        const root = document.getElementById('tidings-panel').shadowRoot;
        const [aside, line, name, on, dots] = ['aside', '.foot', '.nm', '.view.on', '.dots'].map((s) => root.querySelector(s));
        const r = (e) => e.getBoundingClientRect();
        const got = [];
        for (let w = 208; w <= 264; w += 2) {
          line.style.width = `${w}px`;
          const text = r(name.firstChild).width + 7;
          got.push([w, Math.round((r(name).width / text) * 100) / 100, r(on).width, r(dots).right <= r(line).left + w - 8 + 0.01 && r(root.querySelector('.view:nth-last-child(2)')).right <= r(dots).left]);
        }
        line.style.width = '';
        return got;
      });
      for (const [w, part, size, fits] of seen) if (!fits || !(part === 1 || (part === 0 && size === 30))) wrong.push([id, many, w, part, size, fits]);
      const from = seen.find(([, part]) => part === 1)?.[0];
      if (many === 4) cut[id] = from ?? null;
      if (seen.at(-1)[1] !== 1) wrong.push([id, many, 'no name at 264']);
    }
  }
  console.log('     from this width on the name is there beside three more:', JSON.stringify(cut));
  check('each name is there whole or not at all, and nothing is pushed out of the line', wrong, []);
}

// ---- a narrow panel ----
await b.keep('prefs', { width: 208, views: ['sent', 'drafts', 'starred', 'scheduled'] });
await shows(['sent', 'drafts', 'starred', 'scheduled']);
await wide(208);
await go('scheduled');
f = await foot();
check('in the narrowest panel, with four, the open one is an icon in its mark', [f.wide, f.name[0], f.inside], [30, 0, true]);
await page.screenshot({ path: `${out}/foot-narrow.png`, clip: { x: 56, y: 480, width: 420, height: 320 } });
await press('ArrowLeft');
await until(page, () => !document.getElementById('tidings-panel').shadowRoot.querySelector('.view.on'));
check('with the keys in the panel the bundle they are on is marked, and that alone', (await marks())[0].startsWith('bun'), true);

// ---- the settings page ----
await b.keep('prefs', {});
await open();
const menu = async () => {
  await page.evaluate(() => document.getElementById('tidings-panel').shadowRoot.querySelector('.dots').click());
  const names = await page.evaluate(() => [...document.getElementById('tidings-panel').shadowRoot.querySelectorAll('.menu .mi')].map((x) => x.textContent));
  await page.evaluate(() => document.getElementById('tidings-panel').shadowRoot.querySelector('.dots').click());
  return names;
};
check('the menu has the others, in the order Gmail has them in', await menu(), ['Starred', 'Snoozed', 'Important', 'Scheduled', 'All mail', 'Spam', 'Trash', 'Manage labels', 'Keyboard shortcuts', 'Settings']);
await page.evaluate(() => document.getElementById('tidings-panel').shadowRoot.querySelector('.dots').click());
const [options] = await Promise.all([b.ctx.waitForEvent('page'), page.locator('#tidings-panel').locator('.menu .mi', { hasText: 'Settings' }).click()]);
await options.waitForSelector('.card section');
await options.evaluate(() => void (location.hash = 'sidebar'));
await options.waitForSelector('.items.views');
const lists = () => options.evaluate(() => [...document.querySelectorAll('.items')].map((ul) => [...ul.children].map((li) => li.querySelector('.grow').textContent.trim())));
const flip = (name) => options.getByRole('switch', { name }).click();
check('the page has those of the sidebar, then the others', [await lists(), await options.locator('h3 .note').textContent()], [[['Sent', 'Drafts'], ['Starred', 'Snoozed', 'Important', 'Scheduled', 'All mail', 'Spam', 'Trash']], '2 of 4']);
await flip('Starred');
await flip('Trash');
await shows(['sent', 'drafts', 'starred', 'trash']);
check('two more, and it is full: no other can be turned on', [await options.locator('h3 .note').textContent(), await options.locator('.items.views .switch:enabled').count(), await options.evaluate(() => document.activeElement.getAttribute('aria-label'))], ['4 of 4', 0, 'Trash']);
await options.screenshot({ path: `${out}/foot-settings.png` });
await options.getByRole('button', { name: 'Move Trash up' }).click();
await shows(['sent', 'drafts', 'trash', 'starred']);
await flip('Sent');
await shows(['drafts', 'trash', 'starred']);
await page.bringToFront();
check('one that is turned off is in the menu again', (await menu()).slice(0, 4), ['Snoozed', 'Important', 'Sent', 'Scheduled']);
await options.bringToFront();
for (const name of ['Drafts', 'Trash', 'Starred']) await flip(name);
await shows([]);
check('with none there the line has the three dots alone', [(await foot()).inside, await options.locator('.note.top').first().textContent()], [true, 'None. Turn one on below.']);

report(b.errs);
await b.close();
