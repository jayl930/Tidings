// A browser without the extension, in which Gmail's page (the stand-in: v2.mjs) starts the app of the new structure
// itself (e2e/v2/search.ts), with the browser as its world as in Gmail's tab. For what the engine can do and nobody on
// the screen asks it for yet: the extension's own world is out of a test's reach.
import { chromium } from 'playwright';
import { taken, watched } from './failing.mjs';
import { check, fakeGmail, GMAIL, GREY, stageIs, toInbox, until } from './v2.mjs';

// (Gmail's own "Loading…" at the top of its page is no part of this. It shows while Gmail loads anything, the
// further pages of the inbox too, and on this page it stands over the middle of the search box.)
const QUIET = 'div.vY { visibility: hidden; }';

/** `mails`: what is in Gmail when a tab is opened with nothing said about it. */
export async function byPage(mails) {
  const browser = await chromium.launch({ headless: true, channel: 'chromium', args: [GREY] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  watched(page);
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  let body = '';
  await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body }));
  return {
    page,
    errs,
    async close() {
      await taken();
      await browser.close();
    },
    /** Gmail's page with the app in it, the whole inbox in our list. (A tab starts on Home, and asks Gmail for what is on it: that search is over too.) */
    async open(setup = {}) {
      body = await fakeGmail({ mails, quirks: { bySelf: 0 }, ...setup }, QUIET, 'search.ts');
      await page.goto('about:blank');
      await page.goto(GMAIL + '#inbox');
      await toInbox(page);
      const all = (setup.mails ?? mails).filter((m) => m.inbox).length;
      await until(page, (n) => document.querySelectorAll('#tidings-list [data-tidings-row]').length === n, all);
      await stageIs(page, 'list');
      await until(page, () => window.tidings.app.runner.idle());
    },
    address: () => page.evaluate(() => location.hash.replace(/^#/, '')),
    isBack: () => until(page, () => window.gmail.onShow === 'home' && location.hash === '#inbox'),
    press: (key) => page.keyboard.press(key),
  };
}

/** One of the scenes: one that comes to nothing does not keep the others from being looked at. */
export async function scene(what, run) {
  try {
    await run();
  } catch (e) {
    check(what, String(e).slice(0, 400), 'it came to its end');
  }
}
