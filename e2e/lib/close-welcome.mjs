// A fresh install opens the welcome page in a tab of its own (entrypoints/background.ts), and every run of a script is a
// fresh install. That tab must be gone before a script begins (e2e/lib/v2.mjs, launch):
// - It comes to the front, and the tab behind it paints about one frame a second from then on, though the page itself
//   says that it is visible. Whatever looks at frames then sees next to none, now in this script and now in that one.
// - It takes about a second to close, and what is told to all tabs of the browser in that time fails
//   ("Target page, context or browser has been closed").
// welcome.mjs checks the page itself.
const SITE = 'https://get-tidings.vercel.app/**';
/** So long an installation may take on a busy machine, ms. */
const COMES_MS = 30_000;

/**
 * Closes the welcome page of a browser that has just been started, and waits until it is gone. Nobody else has opened a
 * tab yet, so it is the one beside the empty tab the browser starts with, whatever its address is at that moment: it may
 * have set off before it could be answered here, and stands at an error then.
 */
export async function closeWelcome(ctx) {
  // (The site is not needed: it is answered here and not over the network.)
  await ctx.route(SITE, (r) => r.fulfill({ contentType: 'text/html', body: '' }));
  const page = ctx.pages()[1] ?? (await ctx.waitForEvent('page', { timeout: COMES_MS }));
  await page.close();
}
