// Gmail stands on the list the user looks at and loads its mail ahead, in a real browser (lib/engine/ahead.ts). Every
// frame that is painted is looked at (e2e/lib/pane.mjs). Pages of 20 rows, a bundle whose mail is all on the second
// one.
// - Half a second after the click on it Gmail is at the search for it, and stays there. Our list is in front in every frame,
//   Gmail's search box is empty, the tab's name is that of the inbox, and the tab's history is one step longer at most.
// - Enter goes from there to the email, which Gmail has by then, and not by way of the inbox. j goes on from it.
// - The browser's Back from there: the screen of before is there, with Gmail at its inbox. Forward: the bundle again, and
//   Gmail goes back to standing on it by itself, with no step more in the tab's history.
// - The tab is loaded again there: it begins at Gmail's inbox and not at that search, and our list is on show, that of the
//   same bundle. Gmail goes to the search from there.
// - A click on Starred in Gmail's menu shows that, with nothing of ours in the search box.
// - A message is being written in a window at the corner: Gmail stays as long as the caret is in it, and goes there and
//   back once it is made small. The window stays, with its words.
// node e2e/v2-ahead.mjs <extension dir>
import { asReal, film, seen } from './lib/pane.mjs';
import { begun, check, ELSEWHERE, fakeGmail, GMAIL, launch, mail, report, toInbox, until } from './lib/v2.mjs';

const b = await launch(process.argv[2]);
const page = await b.ctx.newPage();
await page.setViewportSize({ width: 1274, height: 911 });
const MAILS = Array.from({ length: 50 }, (_, i) => 50 - i).map((n) => mail(n, { unread: false, labels: n > 15 && n <= 25 ? ['Far'] : ['Near'] }));
const FAR = '#search/in%3Ainbox+label%3Afar';
const rest = (ms) => page.waitForTimeout(ms);
const at = () => page.evaluate(() => location.hash);
/** `box`: what is to be seen in Gmail's search box (while Gmail is somewhere for us its own words stand there out of sight: lib/engine/searchBox.ts). */
const state = () => page.evaluate(() => ({ stage: document.documentElement.getAttribute('data-tidings-stage'), box: document.documentElement.getAttribute('data-tidings-search') === 'empty' ? '' : document.querySelector('input[name="q"]').value, name: document.querySelector('#tidings-list > .tidings-head')?.shadowRoot?.querySelector('h1')?.textContent, steps: history.length }));
const pick = async (key) => {
  const r = await page.evaluate((k) => { const r = document.getElementById('tidings-panel').shadowRoot.querySelector(`[data-key="${k}"]`).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, key);
  await page.mouse.click(...r);
};

b.serve('<!doctype html><title>Gmail</title>');
await page.goto(ELSEWHERE);
const html = await fakeGmail({ mails: MAILS, quirks: { bySelf: 0 }, split: true, page: 20, labels: ['Far', 'Near'], ahead: true });
b.serve(html);
await page.goto(GMAIL + '#inbox');
await toInbox(page);
await asReal(page, { loadsAhead: true });
await begun(page);
await rest(2000);
check('at the top of the whole inbox Gmail is at its inbox', await at(), '#inbox');

const { steps, name: before } = await state();
await film(page);
await pick('label:Far');
await until(page, (to) => location.hash === to, FAR);
await rest(5000);
let all = await seen(page);
const went = all.find((l) => l.address.startsWith('search'));
const drawnFirst = all[all.indexOf(went) - 1];
check('Gmail is sent there with the click, and not before our list of it was painted', [drawnFirst.address, drawnFirst.cursor === went.cursor, went.at < 400 ? 'yes' : went.at], ['inbox', true, 'yes']);
check('and stays', all.slice(all.indexOf(went)).filter((l) => !l.address.startsWith('search')), []);
check('our list is what is on show in every frame', [...new Set(all.map((l) => l.stage))], ['list']);
check("with an empty search box, the bundle's name over it", await state().then(({ steps: n, ...s }) => s), { stage: 'list', box: '', name: 'Far' });
check("and the tab's history is a step longer at most", (await state()).steps <= steps + 1, true);

await film(page);
await page.keyboard.press('Enter');
await until(page, () => window.gmail.opened === 'thread-f:1025');
await rest(1000);
all = await seen(page);
const up = all.find((l) => l.pane === 'email 25');
check('Enter: the email is up within half a second', up && up.at < 500 ? 'yes' : up?.at, 'yes');
check('and Gmail was not at its inbox before that', all.filter((l) => l.address === 'inbox'), []);
await page.keyboard.press('j');
await until(page, () => window.gmail.opened === 'thread-f:1024');
await rest(1000);
await page.keyboard.press('Escape');
await until(page, (to) => location.hash === to, FAR);
await rest(1000);

await page.goBack({ waitUntil: 'commit' });
await rest(3000);
check("the browser's Back: the screen the bundle was clicked from, and Gmail is at its inbox", [await at(), (await state()).stage, (await state()).name], ['#inbox', 'list', before]);
const long = (await state()).steps;
await page.goForward({ waitUntil: 'commit' });
await rest(300);
check('Forward: the bundle', [(await state()).stage, (await state()).name], ['list', 'Far']);
await until(page, (to) => location.hash === to, FAR);
await rest(500);
check('and Gmail stands on it again, with no key pressed and no step more', [await at(), (await state()).steps, (await state()).name], [FAR, long, 'Far']);

// (Every address the new page has, once Gmail is there.)
await page.addInitScript(() => {
  const went = (window.__went = []);
  const look = () => {
    if (window.gmail && location.hash !== went.at(-1)) went.push(location.hash);
    requestAnimationFrame(look);
  };
  look();
});
b.serve(html, { same: true });
await page.reload({ waitUntil: 'commit' });
await until(page, () => document.documentElement.getAttribute('data-tidings-stage') === 'list');
// (On the bundle it was on: lib/app/lastView.ts.)
check('F5: our list is on show, that of the bundle, and Gmail began at its inbox, not at that search', [await page.evaluate(() => window.__went[0]), (await state()).name], ['#inbox', 'Far']);
await begun(page);
await asReal(page, { loadsAhead: true });
await pick('label:Far');
await until(page, (to) => location.hash === to, FAR);
await rest(1000);

await page.evaluate(() => window.gmail.visit('starred'));
await until(page, () => document.documentElement.getAttribute('data-tidings-stage') === 'native');
await rest(3000);
check("a list of Gmail's own: it is there and stays, with nothing of ours in the search box", [await at(), (await state()).box], ['#starred', '']);

// A message is being written in a window at the corner (lib/fakepage/message.ts: a second one comes if its part of the address is written along).
await page.evaluate(() => window.gmail.visit('inbox'));
await toInbox(page);
await begun(page);
await page.evaluate(() => window.gmail.message.open());
await page.keyboard.type('half a mess');
const written = () => page.evaluate(() => { const { text, twice } = window.gmail.message; return [text?.textContent ?? null, document.activeElement === text, twice.length]; });
// (The caret is in it again right after the click: Gmail leaves as soon as our list is painted.)
await page.evaluate(() => addEventListener('click', () => setTimeout(() => window.gmail.message.text.focus()), { once: true, capture: true }));
await pick('label:Far');
await rest(2000);
await page.keyboard.press('End'); // (Given the focus by a script the caret is at the start.)
await page.keyboard.type('age');
await rest(3000);
check('the caret is in a message at the corner: Gmail is not sent anywhere', [await at(), await written()], ['#inbox?compose=new', ['half a message', true, 0]]);
await page.evaluate(() => window.gmail.message.small(true));
await until(page, (to) => location.hash === to, FAR + '?compose=new');
await rest(1500);
check('made small: Gmail stands at the search, and the message is as it was', [await written(), (await state()).stage], [['half a message', false, 0], 'list']);
await page.keyboard.press('Enter');
await until(page, () => window.gmail.opened === 'thread-f:1025');
await rest(1000);
await page.keyboard.press('Escape');
await until(page, (to) => location.hash === to, FAR + '?compose=new');
await page.click('.AD .aYF');
await page.evaluate(() => window.gmail.message.small(false));
await page.keyboard.type('!');
await rest(1500);
check('an email from there and back, and it is in front again: the next letter goes into it', [await at(), (await written()).slice(1)], [FAR + '?compose=new', [true, 0]]);

report(b.errs);
await b.close();
