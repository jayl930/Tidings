// Gmail's search box on a load or reload (Jay, 2026-12-16; recorded in Dia on 1.0.181).
// Real Gmail: the raw bundle query showed ~0.8s before the bundle hid it; Gmail's
// placeholder went "Search mail" -> "Ask Gmail" ~3s in; the box shrank 46 -> 20px
// and the hint kept the old height (13px low) and text for up to 700ms.
// Here the fake box does the same, and every frame from the first is recorded:
// no frame may show the query, a stray placeholder, or a hint off the input.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2];
let fixture = fs.readFileSync(process.argv[3], 'utf8');
const Q = '(has:yellow-star) OR (label:invites)';
fixture = fixture.replace('<div class="top" style="display:flex;justify-content:flex-end;',
  `<div class="top" style="display:flex;justify-content:space-between;"><form id="qf" style="display:flex;align-items:center;gap:8px;font-family:sans-serif"><div style="width:420px;height:0px"><div style="position:relative"><input id="qin" name="q" placeholder="Search mail" value="${Q}" style="position:absolute;top:0;left:0;height:46px;font-size:16px;width:420px;border:0;padding:0"></div></div><button type="button" aria-label="Advanced search options">≡</button><button type="button" id="clr" aria-label="Clear search">×</button><button type="button" aria-label="Search mail">⌕</button></form></div><div style="display:flex;justify-content:flex-end;`)
  .replace('</body>', `<script>
setTimeout(() => { document.getElementById("qin").placeholder = "Ask Gmail"; }, 1500);
setTimeout(() => { const q = document.getElementById("qin"); q.style.height = "20px"; q.style.top = "14px"; }, 2500);
</script></body>`);
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1280, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
// Every frame. Text shown is read in rAF; the hint's place is read after layout,
// in a ResizeObserver made after the extension's own (so it runs after it in the frame).
await ctx.addInitScript(() => {
  const log = (window.__hint = []);
  const t0 = performance.now();
  const q = () => document.querySelector('input[name="q"]');
  const text = () => {
    const i = q();
    if (!i) return null;
    const cs = getComputedStyle(i);
    const hidden = cs.webkitTextFillColor === 'rgba(0, 0, 0, 0)' || (cs.webkitTextFillColor === cs.color && cs.color === 'rgba(0, 0, 0, 0)');
    if (hidden) return 'hidden';
    return i.value ? 'QUERY' : 'PLACEHOLDER:' + i.placeholder;
  };
  const geo = () => {
    const i = q();
    if (!i) return null;
    const box = i.parentElement, a = getComputedStyle(box, '::after');
    if (a.content === 'none' || a.content === '') return { hint: null };
    const r = i.getBoundingClientRect(), b = box.getBoundingClientRect();
    return { hint: a.content, top: parseFloat(a.top), h: parseFloat(a.height) || 0, inTop: Math.round(r.top - b.top), inH: i.offsetHeight };
  };
  let probe = null, flip = false;
  const frame = () => {
    const t = Math.round(performance.now() - t0);
    log.push({ t, k: 'text', v: text() });
    if (!probe && document.body && document.documentElement.style.getPropertyValue('--gb-q-hint-h')) {
      probe = document.createElement('div');
      probe.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;pointer-events:none';
      document.body.append(probe);
      new ResizeObserver(() => log.push({ t: Math.round(performance.now() - t0), k: 'geo', v: geo() })).observe(probe);
    }
    if (probe) probe.style.width = (flip = !flip) ? '2px' : '1px';
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
});
const errs = [];
const load = async () => {
  const page = await ctx.newPage();
  page.on('pageerror', e => errs.push(String(e)));
  // The fake routes from #inbox; its box holds the query from the first frame, like a reload of a bundle.
  await page.goto('https://mail.google.com/mail/u/0/#inbox');
  await page.waitForTimeout(4500);
  const log = await page.evaluate(() => window.__hint);
  const last = await page.evaluate(() => ({ inBundle: document.body.classList.contains('gb-in-bundle'), hold: document.documentElement.className }));
  await page.close();
  return { log, last };
};
// First load: Gmail's settled text ("Ask Gmail") is seen once.
await load();
// Reload: the one recorded.
const { log, last } = await load();
console.log('frames', log.filter(e => e.k === 'text').length, 'geo samples', log.filter(e => e.k === 'geo').length, 'end', JSON.stringify(last));
if (!last.inBundle) console.log('FAIL Home should be a bundle view after the load');
const shown = log.filter(e => e.k === 'text' && e.v && e.v !== 'hidden');
if (shown.length) console.log(`FAIL the box showed Gmail's own text in ${shown.length} frames, first ${JSON.stringify(shown[0])}`);
const geos = log.filter(e => e.k === 'geo' && e.v);
const stray = geos.filter(e => e.v.hint && e.v.hint !== '"Ask Gmail"');
if (stray.length) console.log(`FAIL the hint read ${stray[0].v.hint} at ${stray[0].t}ms, not Gmail's settled "Ask Gmail"`);
const off = geos.filter(e => e.v.hint && (e.v.h !== e.v.inH || e.v.top !== e.v.inTop));
if (off.length) console.log(`FAIL the hint sat off the input in ${off.length} frames, first at ${off[0].t}ms: ${JSON.stringify(off[0].v)}`);
const after = geos.filter(e => e.t > 2600 && e.v.hint);
if (!after.length) console.log('FAIL no hint recorded after the box shrank');
const empty = geos.filter(e => !e.v.hint);
if (empty.length) console.log(`FAIL no hint in ${empty.length} frames once measured, first at ${empty[0].t}ms`);
console.log('errors', errs);
await ctx.close();
