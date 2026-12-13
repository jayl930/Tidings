// A fresh install opens the welcome page in a new tab (entrypoints/background.ts).
// Every e2e run is a fresh install, and that extra tab takes focus from the page
// under test, so scripts close it as soon as it shows up. welcome.mjs checks it.
const isWelcome = (url) => url.startsWith('https://get-tidings.vercel.app/');

export function closeWelcome(ctx) {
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
