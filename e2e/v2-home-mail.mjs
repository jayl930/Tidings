// Mail opened from Home, and other ways out of Home and back, in the new structure, on Gmail's page as it was seen live
// (e2e/lib/v2.mjs), read off the page as in e2e/v2-home.mjs, which has the rest of Home.
// - Mail that is not in the inbox is opened, by a click and by Enter, and closed, by Esc and by the browser's Back: Home is
//   as it was, the cursor on the row of that email, Gmail back where it is to be, and the history one step longer at most.
//   e on an email that is up alone goes back to Home, and its row stays.
// - Gmail's own Inbox link shows the whole inbox, and Home in the panel has Home back: as in the structure in use, on the
//   same mail in the same window.
// - e on the email beside the list: the row stays, without its Inbox chip, and the email stays up, in every frame. (More
//   of it, and what the browser painted meanwhile: e2e/v2-home-archive.mjs.)
// - Gmail set to show no importance markers: Home is the same to the pixel, by what its search finds, and new important
//   mail comes to its place in its card in one step.
// With SHOW=1 everything that was seen is printed.
// node e2e/v2-home-mail.mjs <extension dir> <the old stand-in page> <out dir>
import { bare, homes, NAMES } from './lib/home.mjs';
import { check, idOf, mail, report, resting, until } from './lib/v2.mjs';

const { b, page, see, press, film, cut, calm, open, isIn, both, toHome } = await homes(process.argv[2]);
const show = (what, of) => process.env.SHOW && console.log(`     ${what}: ${JSON.stringify(of)}`);
/** One of the scenes below: one that comes to nothing does not keep the others from being looked at. */
async function scene(what, run) {
  try {
    await run();
  } catch (e) {
    check(what, String(e).slice(0, 600), 'it came to its end');
  }
}
const address = () => page.evaluate(() => decodeURIComponent(location.hash.slice(1)));
const steps = () => page.evaluate(() => history.length);
const upIs = (n) => until(page, (want) => window.see().email === want, n);
const isBack = () => until(page, () => window.see().email === null && window.see().rows.length > 0);
/** A click on the subject of a row. */
const click = (n) => page.locator(`#tidings-list [data-tidings-row="${idOf(n)}"] .bog`).click();

// (Not beside the structure in use: Home is a search of Gmail's there, and an email opened from one has no address on
// this page and is closed by a key of Gmail's that the page does not take.)
await scene('mail that is not in the inbox', async () => {
  await open('1');
  await isIn();
  await calm();
  const before = await see();
  const [home, from] = [await address(), await steps()];
  check('Home is there with the mail that is not in the inbox, the cursor on the first row', [before.rows.map(([n, , says]) => [n, says]).slice(0, 2), home], [[[22, 'unread star Inbox cursor'], [14, 'star']], 'inbox']);
  const on14 = { ...before, rows: bare(before).rows.map(([n, top, says]) => [n, top, n === 14 ? `${says} cursor` : says]) };
  const WAYS = [
    ['a click and Esc', () => click(14), () => press('Escape')],
    ["Enter and the browser's Back", () => press('Enter'), () => page.goBack()],
    ['Enter and Esc', () => press('Enter'), () => press('Escape')],
  ];
  for (const [what, up, down] of WAYS) {
    await up();
    await page.mouse.move(2, 2);
    await upIs(14);
    await calm();
    show(`the address with the email up, ${what}`, await address());
    check(`${what}: the address is another one while the email is up`, (await address()) !== home, true);
    await cut();
    await down();
    await isBack();
    await calm(1200);
    check(`${what}: Home is as it was, the cursor on the row of that email`, await see(), on14);
    // (Which is its inbox, or the search for Home that it stands on behind our list: lib/engine/ahead.ts.)
    check(`${what}: Gmail is back where it is to be, and the history is one step longer at most`, [await resting(page).then(() => true), (await steps()) - from <= 1], [true, true]);
    check(`${what}: all rows are there from the first frame without the email`, (await film()).filter(([, s]) => s.email === null && s.rows.length !== on14.rows.length).length, 0);
  }
  // e on it while it is up alone: back to Home, where its row stays.
  await press('k');
  await press('Enter');
  await upIs(22);
  await calm();
  await press('e');
  await isBack();
  await calm(1200);
  check('e on the email that is up: back on Home its row stays, without its Inbox chip, the cursor on it', await see(), { ...before, rows: before.rows.map(([n, top, says]) => [n, top, n === 22 ? 'star cursor' : says]) });
});

await scene("Gmail's own Inbox link", async () => {
  const got = await both(async (mode) => {
    await open(mode);
    await isIn();
    await calm();
    const at = await page.locator('div.aeN a[href$="#inbox"]').boundingBox();
    await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
    await page.mouse.move(2, 2);
    await page.evaluate(() => document.activeElement?.blur());
    await until(page, () => window.see().rows.length > 8 && !window.see().heads.length, null, 20_000);
    await calm();
    const all = { inbox: await see() };
    await cut();
    await toHome(mode);
    await until(page, () => window.see().title === 'Home' && window.see().rows.length > 0 && window.see().heads.length > 0, null, 20_000);
    await calm(1500);
    all.home = await see();
    for (const f of await film()) show(`back to Home, ${NAMES[mode]}`, f);
    return all;
  });
  // (The structure in use has no header of its own over the whole inbox: its rows begin where Gmail's do.)
  const rows = (of) => bare(of).rows.map(([n, top, says], i, all) => [n, top - all[0][1], says]);
  check("Gmail's own Inbox link: the whole inbox is on screen, as in the structure in use", [rows(got[1].inbox), got[1].inbox.count], [rows(got[0].inbox), got[0].inbox.count]);
  check('Home by the panel: as in the structure in use', bare(got[1].home), bare(got[0].home));
  check('and the cursor is on the first row', got[1].home.rows.filter(([, , says]) => /cursor/.test(says)).map(([n]) => n), [22]);
});

// (The structure in use leaves this e to Gmail, for Home is a search there: the archived email stays up, and so does its
// row. It cannot be asked on this page: the stand-in takes no keys on a search.)
await scene('e on the email beside the list', async () => {
  await open('1', { split: true });
  await isIn();
  await press('Enter');
  await upIs(22);
  await calm(1200);
  const before = await see();
  await cut();
  await press('e');
  await calm(2500);
  const shots = await film();
  for (const f of shots) show('e on the email beside the list', f);
  check('e on the email beside the list: the row stays, without its Inbox chip, and the email stays up', await see(), { ...before, rows: before.rows.map(([n, top, says]) => [n, top, n === 22 ? says.replace(' Inbox', '') : says]) });
  check('and no frame is without the email', shots.filter(([, s]) => s.email !== 22).length, 0);
  check('or has the rows anywhere else', new Set(shots.map(([, s]) => JSON.stringify(s.rows.map(([n, top]) => [n, top])))).size, 1);
});

await scene('no importance markers', async () => {
  const seen = {};
  for (const unmarked of [false, true]) {
    await open('1', { unmarked, first: true });
    await isIn();
    await calm();
    seen[unmarked] = await see();
  }
  check('no row says what is important', await page.evaluate(() => document.querySelectorAll('.pG').length), 0);
  check('without importance markers Home has the same cards, rows and number as with them', seen[true], seen[false]);
  check('and one of its cards is "Important"', seen[true].heads.map(([name, n]) => [name, n]), [['Starred', '4'], ['Important', '4']]);
  await cut();
  await page.evaluate((f) => {
    window.gmail.arrive(f);
    window.gmail.retitle('Inbox (99) - Gmail');
  }, mail(30, { important: true, labels: [] }));
  await until(page, (n) => window.see().rows.some(([x]) => x === n), 30, 30_000);
  await calm(1200);
  const is = await see();
  check('new important mail is the first one of its card', is.rows.map(([n]) => n), [22, 14, 9, 3, 30, 24, 18, 12, 6]);
  check('and is counted', [is.count, is.heads[1].slice(0, 2)], [String(Number(seen[true].count) + 1), ['Important', '5']]);
  const places = [...new Set((await film()).map(([, s]) => JSON.stringify(s.rows.filter(([n]) => n === 30).map(([, top]) => top))))];
  show('where the new row was', places);
  check('it is there in one step', places.length <= 2, true);
});

report(b.errs);
await b.close();
