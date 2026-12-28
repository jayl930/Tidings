// The hurried user for the real Gmail (e2e/live/keys.js) on the stand-in, asked again at once: it sends its z's while the
// email is still rising into its place, or right behind a Space. That motion, and the rest of that scroll, are no fault
// (live, 1.0.476: 18 and 44 px). A text that stands 18px off is. The rest of what the tool can do: v2-live-keys.mjs.
import { b, begin, drive, lines, MAILS, page, SEED, why, WIDE } from './lib/live-keys.mjs';
import { check, report } from './lib/v2.mjs';

/** An email comes up some 0.45 s after it was asked for: right when the tool looks. */
const soon = () => page.evaluate(() => {
  Object.assign(window.gmail, { newAfter: [420, 480], onAfter: [20, 60] });
  window.__rose = 0;
  const next = window.hammer.next;
  window.hammer.next = () => {
    const to = next();
    const part = document.querySelector('div.nH.bkK div.Tm:has(h2.hP)')?.firstElementChild;
    if (to.send === 'z z' && part?.getAnimations().length) window.__rose++;
    return to;
  };
});
// (With lines in it: there is something to read further down as well.)
const texts = Object.fromEntries(MAILS.map((m) => [m.id, lines(60)]));
const quick = async (space, breaks = '') => {
  await begin({ texts });
  await soon();
  return drive({ seed: SEED, keys: 24, trips: 1, limits: { ...WIDE, moves: 100 }, only: { how: 'email to email', then: 'nothing', space } }, breaks, { most: 20_000, quick: true });
};
const seen = () => page.evaluate(() => ({ rose: window.__rose, trips: window.hammer.report().trips }));
check('z z while the email still rises: nothing wrong is said', why(await quick(false)), 'done');
const rose = await seen();
check('some of them did come in that motion', [rose.rose > 0, rose.trips.every((t) => t.moved && t.down === 0)], [true, true]);
// (So high a window that the way of a Space, 777 px, takes longer than the 400 ms after which the tool goes on.)
await page.setViewportSize({ width: 1280, height: 937 });
check('z z as soon as may be behind a Space: nothing wrong is said', why(await quick(true)), 'done');
const { trips } = await seen();
check('and each was as far down as a Space goes', [trips.length > 1, new Set(trips.map((t) => t.down)).size, trips.every((t) => t.moved && t.down > 300)], [true, 1, true]);
await page.setViewportSize({ width: 1280, height: 800 });
const off = why(await quick(false, "document.head.appendChild(document.createElement('style')).textContent = 'div.a3s { transform: translateY(18px); }';"));
check('it says so where the text goes 18px down for good', /what is read in the email stood 1[789] px from its place/.test(off) || off, true);
report(b.errs);
await b.close();
