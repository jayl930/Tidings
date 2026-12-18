// Right split: e on the open email shows the next one, unread. Marking that
// one read (Gmail's Shift+I) put Gmail's "Conversation marked as read" toast
// in place of "Conversation archived · Undo", so z undid the read, not the
// archive (QA 2026-12-18, Q19). The archive's Undo must stay on screen.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8');
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.evaluate(() => { localStorage.setItem('fake-split', '1'); localStorage.setItem('fake-split-read', '1'); });
await page.reload();
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Newsletters')).click());
await page.waitForTimeout(3500);
await page.evaluate(() => { const rows = [...document.querySelectorAll('div[role=main]:not(#gb-snap) tr.zA')].filter(r => r.offsetParent); rows.forEach(r => r.classList.remove('btb')); rows[0].classList.add('btb'); rows[0].focus(); });
await page.keyboard.press('ArrowRight');
await page.waitForTimeout(1200);
const shown = () => page.evaluate(() => [...document.querySelectorAll('div[role=main] .Nu.S3')].find(p => p.offsetParent)?.querySelector('h2.hP')?.textContent ?? null);
const toastNow = () => page.evaluate(() => { const a = document.getElementById('fake-toast'); return a && a.style.display !== 'none' ? a.textContent : ''; });
const first = await shown();
console.log('reading', first, 'marks', await page.evaluate(() => window.__marks || 0));
await page.keyboard.press('e');
await page.waitForTimeout(1500);
const next = await shown();
const t = await toastNow();
const nextUnread = await page.evaluate(() => !!document.querySelector('#tb tr.zA.btb.zE'));
console.log('after e: showing', next, '| toast', JSON.stringify(t), '| next still unread', nextUnread);
if (!next || next === first) console.log('FAIL e did not show the next email');
if (!/archived/i.test(t) || !/Undo/.test(t)) console.log('FAIL the archive toast with Undo was replaced');
await page.keyboard.press('z');
await page.waitForTimeout(800);
const back = await page.evaluate(() => (window.__rm || []).length);
console.log('after z, still archived', back);
if (back) console.log('FAIL z did not bring the archived email back');
console.log('errors', JSON.stringify(errs));
await ctx.close(); process.exit(0);
