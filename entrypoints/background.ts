/**
 * Opens the welcome page once, on first install.
 *
 * Dev helper: lets the in-page probe card reload the extension after a new
 * build. Also opens the options page for the panel: Chrome's own
 * openOptionsPage reuses an open options tab, and the account and section to
 * show travel through storage (no tabs permission needed).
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
    const m = msg as { type?: string; account?: string; section?: string };
    if (m?.type === 'gb:reload') browser.runtime.reload();
    if (m?.type === 'gb:options') {
      void browser.storage.local
        .set({ optionsIntent: { account: m.account ?? null, section: m.section ?? null, at: Date.now() } })
        .then(() => browser.runtime.openOptionsPage());
    }
  });
});
