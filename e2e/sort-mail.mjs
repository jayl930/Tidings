// Sort mail: the options page lists the account's Gmail filters (read from a fake
// #settings/filters page in the Gmail tab), runs the chosen ones through edit ->
// Continue -> "Also apply filter" -> Update filter, and shows the counts. Delete
// filters start off. The Gmail tab goes back where it was.
// node e2e/sort-mail.mjs <ext dir> <fake-gmail.html> <out dir>
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const [ext, fx, out = '/tmp'] = process.argv.slice(2);

// A small Filters page, shaped like Gmail's: rows with "Matches:" / "Do this:" and an edit link.
const fakeFilters = `<script>
(() => {
  const F = [
    ['from:(news@weekly-digest.example)', 'Skip Inbox, Apply label "Newsletters"', 1284],
    ['from:(*@acme.example)', 'Apply label "Customers/Acme"', 342],
    ['from:(deals@shop.example)', 'Delete it', 2031],
  ];
  window.fakeApplied = [];
  const view = () => {
    let v = document.getElementById('fake-filters');
    if (location.hash !== '#settings/filters') { v?.remove(); document.querySelectorAll('.fake-dlg').forEach((d) => d.remove()); return; }
    if (v) return;
    v = document.createElement('div'); v.id = 'fake-filters';
    v.innerHTML = '<table>' + F.map((f, i) => '<tr><td><input type=checkbox></td><td>Matches: <b>' + f[0] + '</b><br>Do this: ' + f[1] + '</td><td><span role=link class=ed data-i=' + i + '>edit</span> <span role=link>delete</span></td></tr>').join('') + '</table><span role=link>Create a new filter</span>';
    setTimeout(() => document.querySelector('[role=main]').append(v), 200);
    v.addEventListener('click', (e) => {
      const i = e.target.dataset?.i; if (i == null) return;
      const d = document.createElement('div'); d.className = 'fake-dlg'; d.setAttribute('role', 'dialog'); d.style.cssText = 'position:fixed;top:80px;left:200px;background:#fff;padding:20px;z-index:9';
      d.innerHTML = '<input value="' + F[i][0] + '"><div role=button class=cont>Continue</div>';
      document.body.append(d);
      d.querySelector('.cont').addEventListener('click', () => setTimeout(() => {
        d.innerHTML = '<label><input type=checkbox id=also> Also apply filter to ' + F[i][2].toLocaleString('en-US') + ' matching conversations.</label><div role=button class=up>Update filter</div><div role=button>Cancel</div>';
        d.querySelector('.up').addEventListener('click', () => { window.fakeApplied.push([+i, d.querySelector('#also').checked]); setTimeout(() => d.remove(), 300); });
      }, 150));
    });
  };
  addEventListener('hashchange', view); addEventListener('load', view);
})();
</script>`;
const fixture = fs.readFileSync(fx, 'utf8').replace('</body>', fakeFilters + '</body>');

const ctx = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.waitForTimeout(2500);
const startHash = await page.evaluate(() => location.hash);

const [opt] = await Promise.all([ctx.waitForEvent('page'), page.evaluate(() => (async () => { const r = document.querySelector('gmail-bundles-panel').shadowRoot; r.querySelector('.foot .dots').click(); await new Promise((f) => setTimeout(f, 50)); [...r.querySelectorAll('.menu .mi')].find((b) => b.textContent.trim() === 'Settings').click(); })())]);
await opt.waitForLoadState();
opt.on('pageerror', (e) => errs.push('options: ' + e));
await opt.waitForTimeout(500);
await opt.goto(opt.url().split('#')[0] + '#sort');
await opt.waitForSelector('.fl li', { timeout: 15000 }).catch(() => {});
const rows = await opt.$$eval('.fl li', (ls) => ls.map((l) => ({ m: l.querySelector('.m')?.textContent, on: l.querySelector('.switch')?.checked })));
console.log('filters', JSON.stringify(rows));
if (rows.length !== 3) console.log('FAIL filters listed', rows.length);
if (rows[2]?.on !== false || rows[0]?.on !== true) console.log('FAIL delete filter should start off, others on');
await page.waitForTimeout(500);
const back1 = await page.evaluate(() => location.hash);
console.log('gmail tab back after listing', back1 === startHash, back1);
if (back1 !== startHash) console.log('FAIL gmail tab did not go back after listing');
await opt.screenshot({ path: out + '/sort-idle.png' });

const btn = await opt.textContent('.btn.filled');
console.log('button', btn);
if (btn !== 'Sort with 2 filters') console.log('FAIL button text');
await opt.click('.btn.filled');
await opt.waitForTimeout(800);
await opt.screenshot({ path: out + '/sort-running.png' });
await opt.waitForFunction(() => /^Done\./.test(document.querySelector('.bar .note')?.textContent ?? ''), null, { timeout: 30000 }).catch(() => {});
const st = await opt.$$eval('.fl .st', (s) => s.map((x) => x.textContent));
const note = await opt.textContent('.bar .note');
console.log('statuses', JSON.stringify(st), note);
if (st.join('|') !== '1,284 sorted|342 sorted|Off') console.log('FAIL statuses');
if (note !== 'Done. 1,626 conversations sorted.') console.log('FAIL done note');
const applied = await page.evaluate(() => window.fakeApplied);
console.log('applied in gmail', JSON.stringify(applied));
if (JSON.stringify(applied) !== '[[0,true],[1,true]]') console.log('FAIL gmail saw wrong applies');
await page.waitForTimeout(500);
const back2 = await page.evaluate(() => location.hash);
if (back2 !== startHash) console.log('FAIL gmail tab did not go back after run', back2);
await opt.screenshot({ path: out + '/sort-done.png' });
console.log('errors', errs);
await ctx.close();
