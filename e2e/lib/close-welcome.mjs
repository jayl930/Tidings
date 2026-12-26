// A fresh install opens the welcome page in a new tab (entrypoints/background.ts).
// Every e2e run is a fresh install, and that extra tab takes focus from the page
// under test, so scripts close it as soon as it shows up. welcome.mjs checks it.
//
// Every script goes by here with its browser before it opens Gmail, so here is also said which structure its tabs run
// (lib/app/flag.ts): the one before the new one, asked for by name, whatever everybody gets. The scripts of the new one
// (e2e/lib/v2.mjs) say `runs`: null, and switch their tabs themselves.
const isWelcome = (url) => url.startsWith('https://get-tidings.vercel.app/');

export function closeWelcome(ctx, { runs = '0' } = {}) {
  if (runs !== null) {
    // (It runs before anything of the page and of the extension does.)
    ctx.addInitScript((word) => {
      try {
        if (location.hostname === 'mail.google.com' && sessionStorage.getItem('tidings-v2') === null) sessionStorage.setItem('tidings-v2', word);
      } catch {
        /* a page without storage */
      }
    }, runs).catch(() => {});
  }
  const watch = (page) => {
    if (isWelcome(page.url())) return void page.close().catch(() => {});
    const onNav = (frame) => {
      if (frame !== page.mainFrame() || !isWelcome(frame.url())) return;
      page.off('framenavigated', onNav);
      page.close().catch(() => {});
    };
    page.on('framenavigated', onNav);
  };
  // The site is not needed here: answer it locally instead of over the network.
  ctx.route('https://get-tidings.vercel.app/**', (r) => r.fulfill({ contentType: 'text/html', body: '' })).catch(() => {});
  ctx.pages().forEach(watch);
  ctx.on('page', watch);
}
