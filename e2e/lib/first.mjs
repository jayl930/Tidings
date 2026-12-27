// What the scripts share that look at the first seconds of a tab in the new structure: e2e/v2-first-frame.mjs (Home),
// e2e/v2-first-email.mjs (a tab opened on an email, and one with bundles off) and e2e/v2-first-slow.mjs (what is pressed
// before there is a row, and a Gmail that is slow or has no list). How the page stands is read in every frame that is
// painted, in either structure, and with FILM=1 it is printed.
import { ELSEWHERE, fakeGmail, GMAIL, launch, mail, switchTab, until } from './v2.mjs';

export const b = await launch(process.argv[2]);
const LABELS = ['Work', 'Travel', 'Bills', 'News'];
const MAILS = Array.from({ length: 24 }, (_, i) => mail(24 - i, { unread: i % 2 === 0, starred: i % 5 === 0, labels: i % 3 ? [LABELS[i % 4]] : [] }));

/**
 * From before anything of the page ran: how it stands in every frame that is painted, read after it was laid out. Each
 * way it stood once, with the time (ms from the start of the page) and for how many frames.
 */
await b.ctx.addInitScript(() => {
  if (!/^\/mail\//.test(location.pathname)) return;
  const film = (window.__film = []);
  const px = (r) => [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 10) / 10);
  const box = (el) => {
    const r = el?.getBoundingClientRect();
    return r && r.width && r.height ? px(r) : null;
  };
  const seen = (el) => !!el && el.checkVisibility({ visibilityProperty: true, opacityProperty: true });
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:-9px;top:0;width:1px;height:1px';
  const read = () => {
    const column = document.querySelector('div.nH.bkK');
    if (!column) return;
    const root = document.documentElement;
    const ours = document.getElementById('tidings-panel');
    const slot = document.querySelector('.gmail-bundles-slot');
    const panel = ours ?? slot;
    const inPanel = ours?.shadowRoot ?? slot?.querySelector('gmail-bundles-panel')?.shadowRoot;
    const host = document.getElementById('tidings-list');
    const head = host?.querySelector(':scope > .tidings-head')?.shadowRoot?.querySelector('h1') ?? document.querySelector('gmail-bundles-header')?.shadowRoot?.querySelector('h1');
    const grey = host?.querySelector('[data-grey]')?.shadowRoot;
    const skel = document.querySelector('.gb-skel');
    const cards = grey ? [...grey.querySelectorAll('.card')] : [...(skel?.querySelectorAll('.s-card') ?? [])];
    const main = [...document.querySelectorAll('div[role="main"]')].find((m) => m.id !== 'gb-snap');
    const row = host ? host.querySelector('[data-tidings-row]') : root.hasAttribute('data-gb-ready') && document.body.classList.contains('gb-in-bundle') ? main?.querySelector('tr.zA') : null;
    const now = {
      stage: root.getAttribute('data-tidings-stage'),
      panel: panel?.offsetWidth ? box(panel) : null,
      title: box(inPanel?.querySelector('.title')),
      names: [...(inPanel?.querySelectorAll('.name') ?? [])].map((x) => x.textContent).join(' '),
      first: box(inPanel?.querySelector('.bun')),
      header: seen(head) ? `${head.textContent} ${box(head)?.slice(0, 2)}` : skel ? `${skel.querySelector('.s-h')?.textContent} ${box(skel.querySelector('.s-h span'))?.slice(0, 2)}` : null,
      // (Out of sight with the rest of our list they have no box.)
      cards: cards.map(box).filter((x) => x),
      grey: cards.length ? box((grey ?? skel).querySelector('.row, .s-row')) : null,
      row: seen(row) ? box(row) : null,
      column: box(column)?.slice(0, 1) ?? null,
      // Something of Gmail's own list, or of an email of its, can be seen.
      // (A still picture of the email stands for it while Gmail is at its list: lib/engine/firstEmail.ts.)
      theirs: seen(document.querySelector('#tidings-email-still h2.hP')) ? 'email' : seen(main) && column.offsetWidth > 0 ? (main.querySelector('h2.hP') ? 'email' : main.querySelector('tr.zA') && !document.body.classList.contains('gb-in-bundle') ? 'list' : null) : null,
      // Where the subject of the email stands, and whether that is the still picture.
      subject: box(document.querySelector('#tidings-email-still h2.hP') ?? (main?.checkVisibility({ visibilityProperty: true }) ? main.querySelector('h2.hP') : null)),
      picture: !!document.getElementById('tidings-email-still'),
      // And where its text starts.
      text: box(document.querySelector('#tidings-email-still .a3s') ?? (main?.checkVisibility({ visibilityProperty: true }) ? main.querySelector('.a3s') : null))?.slice(0, 2) ?? null,
      // The card the email stands on.
      card: box(document.querySelector('#tidings-email-still') ?? (main?.checkVisibility({ visibilityProperty: true }) && main.querySelector('h2.hP') ? main.closest('div.nH.bkK > div.nH') : null)),
      hint: document.querySelector('input[name="q"]')?.placeholder ?? null,
    };
    const said = JSON.stringify(now);
    const last = film.at(-1);
    if (last?.said === said) last.frames++;
    else film.push({ t: Math.round(performance.now()), frames: 1, said, now });
  };
  const watch = new ResizeObserver(read);
  let n = 0;
  const loop = () => {
    if (!probe.isConnected && document.documentElement) {
      document.documentElement.append(probe);
      watch.observe(probe);
    }
    probe.style.width = 1 + (++n % 2) + 'px';
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
});

/** An email's number in Gmail's address. */
export const short = (n) => (1000 + n).toString(16).padStart(16, '0');
const film = (page) => page.evaluate(() => window.__film.map(({ t, frames, now }) => ({ t, frames, ...now })));
/** A page of Gmail's, and its start: as the real one its row comes a little after the document, its top bar with it. */
export const gmail = (o = {}) => fakeGmail({ mails: MAILS, quirks: { bySelf: 0 }, lateMs: 150, listMs: 900, bar: true, title: 'Inbox (12) - someone@example.com - Gmail', hint: ['Ask Gmail', 1200], ...o });
export const there = (page, mode) => until(page, (mode) => (mode === '1' ? !!document.querySelector('#tidings-list [data-tidings-row]')?.offsetHeight && !document.querySelector('[data-grey]') : document.body.classList.contains('gb-in-bundle') && !document.querySelector('.gb-skel') && !!document.querySelector('div[role="main"] tr.zA')?.offsetHeight), mode, 30_000);

/** A tab in one structure that was up for a while, so that it is known how it stood. */
export async function known(mode, o = {}, hash = '#inbox') {
  const page = await b.ctx.newPage();
  b.serve('<!doctype html><title>Gmail</title>');
  await page.goto(ELSEWHERE);
  await switchTab(page, mode);
  b.serve(await gmail(o));
  await page.goto(GMAIL + hash);
  await there(page, mode);
  await page.waitForTimeout(1500);
  return page;
}
/** It is loaded again: every way it stood until `then` holds and half a second more. */
export async function load(page, o, then, { hash = '#inbox', html } = {}) {
  b.serve(html ?? (await gmail(o)));
  await page.goto(ELSEWHERE);
  await page.goto(GMAIL + hash);
  await then(page);
  await page.waitForTimeout(500);
  return film(page);
}
export const uniq = (all, of) => [...new Set(all.map((f) => JSON.stringify(of(f))))].map((x) => JSON.parse(x));
export const times = {};
/** When a part first stood there, ms from the frame that has Gmail's row, and how it moved from then on. */
export const since = (frames, of) => {
  const at = frames.find((f) => of(f) !== null && of(f) !== undefined && (!Array.isArray(of(f)) || of(f).length));
  return at ? at.t - frames[0].t : null;
};

/** What the user has set where a scene does not say otherwise. */
export const PLAIN = { width: 264, collapsed: false, autoCollapse: true, autoAdvance: true, hideEmptyPane: true };
/** For whoever wants to see all of it: every way the page stood. */
export const print = (name, frames) => {
  if (process.env.FILM) for (const f of frames) console.log(name, f.t - frames[0].t, f.frames, JSON.stringify({ ...f, t: undefined, frames: undefined }));
};
/** The times of both structures side by side, for whoever reads along: no check goes by them. */
export function sideBySide() {
  console.log("\nms from the frame that has Gmail's row to the first frame that has each part: the structure in use / the new one");
  for (const name of new Set(Object.keys(times).map((k) => k.slice(0, -2)))) {
    const [was, is] = ['0', '1'].map((m) => times[`${name} ${m}`]);
    console.log(`${name}: ${Object.keys(was).map((k) => `${k} ${was[k]} / ${is?.[k]}`).join(', ')}`);
  }
}
