// The hurried user for the real Gmail (e2e/live/keys.js), on the stand-in: that the tool itself works, before anybody
// takes it to a real mailbox. It is put together by its own script, pasted into a page that is there already, and asked
// what to send, as a person or a tool does it there.
// - A run with rounds of mail brought back with an email open: every kind of what comes behind the z's, nothing wrong is
//   said, and the mailbox is as before but for what was read. The inbox has three pages, so Gmail is not at its first one
//   for much of it: it stands on the page the user is on (lib/engine/ahead.ts), as it will on the real one.
// - That it does notice what is wrong: v2-live-keys-notices.mjs. What it says of z's in the middle of a motion:
//   v2-live-keys-motion.mjs.
// - Something it found by itself (seed 41): an email that was read far down is closed, and the next one opened stands at
//   its start.
// - The picture that stands over an email for the frames in which Gmail builds it anew after its own Undo
//   (lib/engine/rebuilt.ts) is no trip away from an email that has just come up: it goes through with that.
// More of it: LIVE_KEYS="<seed>,<keys>[,<how much of it with mail brought back>]" node e2e/v2-live-keys.mjs <extension dir>. LIVE_SAY=1 says every round, LIVE_OWN=1
// goes by the tool's own limits. LIVE_PAGE=2 gives it the mails of Gmail's second page alone (8 rows each);
// LIVE_PICTURES=1: the mails have pictures that come late, LIVE_SLOW=1: Gmail takes 0.6 to 1.2 s for a mail it has not loaded, LIVE_AWAY=1: Gmail does
// not stand on the list the user looks at. LIVE_ONLY=1: nothing but that one run.
import { ALL, b, begin, drive, KEYS, page, SEED, TRIPS, why, WIDE } from './lib/live-keys.mjs';
import { check, report } from './lib/v2.mjs';

const mailbox = () => page.evaluate(() => [...window.gmail.box].map(([id, f]) => [id, f.inbox, f.starred].join(' ')).join());

await begin();
{
  const was = await mailbox();
  const is = await drive({ seed: SEED, keys: KEYS, trips: TRIPS, limits: process.env.LIVE_OWN ? {} : WIDE });
  check('it goes through to its end', why(is), 'done');
  const says = await page.evaluate(() => window.hammer.report());
  if (process.env.LIVE_SAY) for (const r of says.trips) console.log(`     ${JSON.stringify(r)}`);
  const by = (what) => [...new Set(says.trips.map((r) => r[what]))].sort().join(', ');
  console.log(`     ${says.keys} keys, ${says.trips.length} rounds with mail brought back: from ${by('how')}, and then ${by('then')}; pictures up for ${says.trips.flatMap((r) => r.pictures).join(' ')} ms; Gmail owed something until ${says.trips.map((r) => r.owed).join(' ')} ms`);
  const ups = says.last.filter((x) => /^(open|next|outOpen)$/.test(x.what)).map((x) => `${x.what} ${x.settled}`);
  if (process.env.LIVE_SAY) console.log(`     the last emails that were asked for, up when it looked after so many ms: ${ups.join(', ')}`);
  if (!process.env.LIVE_ONLY) check('with rounds of every way there', [by('how'), says.trips.length >= 5, says.trips.some((r) => r.pictures.length), says.trips.some((r) => r.down > 0)], ['email to email, the list, the list, at once', true, true, true]);
  check(`it knows where Gmail stood behind the list: ${JSON.stringify(says.gmailAt)}`, says.gmailAt["the user's list"] > 0, true);
  check('the list is as at the start, and so is the mailbox', [says.listAsAtTheStart, (await mailbox()) === was], [true, true]);
}

// (Only in a browser: it gives a part that scrolls again its old place back, lib/engine/emailScroll.ts.)
if (!process.env.LIVE_ONLY) {
  await begin();
  const at = () => page.evaluate(() => { const h = document.querySelector('div.nH.bkK div[role="main"] h2.hP'); return [h?.getAttribute('data-thread-perm-id') ?? null, Math.round(h?.closest('div.Tm').scrollTop ?? -1), document.documentElement.getAttribute('data-tidings-stage')]; });
  const rests = async (key, ms = 1500) => (await page.keyboard.press(key), await page.waitForTimeout(ms), at());
  for (const key of ['j', 'j', 'j']) await page.keyboard.press(key);
  const opened = await rests('Enter');
  const down = await rests('Space');
  await rests('u');
  await page.keyboard.press('j');
  const next = await rests('Enter');
  check('an email is read far down and closed: the next one stands at its start', [opened, down[1] > 300, next], [[ALL[3], 0, 'read-split'], true, [ALL[4], 0, 'read-split']]);
}
report(b.errs);
await b.close();
