import { begun, ELSEWHERE, fakeGmail, GMAIL, idOf, launch, mail, stageIs, switchTab, toInbox } from './lib/v2.mjs';
const b = await launch(process.argv[2]);
const MAILS = [8, 7, 6, 5, 4, 3, 2, 1].map((n) => mail(n));
const short = (n) => (1000 + n).toString(16).padStart(16, '0');
await b.ctx.addInitScript(() => {
  const seen = (window.seen = []);
  const t0 = performance.now();
  const look = () => {
    const list = [...document.querySelectorAll('#tidings-list [data-tidings-row]')].map((r) => r.getAttribute('data-tidings-row').slice(-1)).join('');
    const owed = Object.keys(localStorage).filter((k) => k.startsWith('tidings-owed')).map((k) => k.slice(12) + JSON.parse(localStorage.getItem(k)).map((o) => ' ' + o.id.slice(-1) + (o.op?.type ?? 'archive')).join()).join(' + ');
    const now = `${document.documentElement?.getAttribute('data-tidings-stage')} [${list}] owed{${owed}} did ${window.gmail?.did.map((d) => d.op.type).join() ?? ''}`;
    if (now !== seen.at(-1)?.[1]) seen.push([Math.round(performance.now() - t0), now]);
    setTimeout(look, 15);
  };
  look();
});
const page = await b.ctx.newPage();
const ways = (process.env.WAYS ?? 'reload,goto,away').split(',');
for (const split of (process.env.LAY ?? 'alone,split').split(',').map((s) => s === 'split'))
  for (const way of ways)
    for (const ms of (process.env.TIMES ?? '0,30,400').split(',').map(Number)) {
      const setup = { mails: MAILS, quirks: { bySelf: 0 }, split, page: 3 };
      b.serve('<!doctype html><title>Gmail</title>');
      await page.goto(ELSEWHERE);
      await switchTab(page, '1');
      b.serve(await fakeGmail(setup));
      await page.goto(GMAIL + '#inbox');
      await toInbox(page);
      await begun(page);
      await page.waitForTimeout(1500);
      await page.keyboard.press('j');
      await page.keyboard.press('Enter');
      await stageIs(page, split ? 'read-split' : 'read');
      await page.waitForTimeout(700);
      const html = await fakeGmail(setup);
      b.serve(html, { same: true });
      await page.keyboard.press('e');
      if (ms) await page.waitForTimeout(ms);
      const at = await page.evaluate(() => location.hash);
      if (way === 'reload') await page.reload();
      else if (way === 'goto') { await page.goto('about:blank'); await page.goto(GMAIL + '#inbox/' + short(7)); }
      else { await page.goto(ELSEWHERE); await page.goto(GMAIL + '#inbox/' + short(7)); }
      await page.waitForTimeout(5000);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(15000);
      const r = await page.evaluate((id) => [window.seen, window.gmail.box.get(id).inbox], idOf(7));
      console.log(`== ${split ? 'split' : 'alone'} ${way} ${ms} at ${at} : in the inbox still: ${r[1]}`);
      for (const [t, s] of r[0]) console.log('  ', t, s);
    }
await b.close();
