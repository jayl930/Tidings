/**
 * Opens the welcome page once, on first install.
 *
 * Opens the options page for the panel: Chrome's own
 * openOptionsPage reuses an open options tab, and the account to
 * show travels through storage (no tabs permission needed).
 */
/** The welcome page, served from site/welcome by Vercel. */
const WELCOME_URL = 'https://get-tidings.vercel.app/welcome';

export default defineBackground(() => {
  // First install only (not updates): open the welcome page on the Tidings
  // site (site/welcome in this repo), which says how to start and links to
  // Gmail. tabs.create needs no extra permission.
  browser.runtime.onInstalled.addListener(({ reason }) => {
    if (reason === 'install') void browser.tabs.create({ url: WELCOME_URL });
  });
  browser.runtime.onMessage.addListener((msg: unknown) => {
    const m = msg as { type?: string; account?: string; page?: string };
    if (m?.type === 'gb:options') {
      void browser.storage.local
        .set({ optionsIntent: { account: m.account ?? null, page: m.page ?? null, at: Date.now() } })
        .then(() => browser.runtime.openOptionsPage());
    }
  });
});
