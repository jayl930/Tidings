// Right split with an email open, in a bundle (Jay's pick H6, 2026-12-16):
// our header and Gmail's toolbar stay over the list column, the pane goes up
// to the header's top, the list's rows do not move, Gmail's toolbar items
// right of the list dissolve where they were (and fade back on close), and
// the header's icons ride the list's right edge. Before: the header and the
// toolbar spanned list and pane, and the pane started under them.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { closeWelcome } from './lib/close-welcome.mjs';
const ext = process.argv[2], fixture = fs.readFileSync(process.argv[3], 'utf8'), out = process.argv[4] || '/tmp';
const ctx = await chromium.launchPersistentContext('', { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`], viewport: { width: 1600, height: 800 } });
closeWelcome(ctx);
await ctx.route('https://mail.google.com/**', r => r.fulfill({ contentType: 'text/html', body: fixture }));
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');
await page.evaluate(() => localStorage.setItem('fake-split', '1'));
await page.reload();
await page.evaluate(() => {
  window.__errs = [];
  addEventListener('error', (e) => window.__errs.push(e.message));
  // Gmail's toolbar: actions on the left, "Showing most recent" / pager / split toggle on the right (.Cr.aqJ).
  const t = document.createElement('div');
  t.className = 'G-atb';
  // The actions as Gmail draws them with an email open: 20px icons, 12px a side, groups 20px apart (536px).
  // Gmail's act ids (live 2026-12-16): Select | Archive, Spam, Delete | Unread, Snooze, Tasks | Move to, Labels (.mw), Automate | More (.nf).
  const b = (a) => `<div class="T-I ${a.startsWith('.') ? a.slice(1) : ''}"${a && !a.startsWith('.') ? ` act="${a}"` : ''} style="width:20px;height:20px;margin:0 12px;background:#888"></div>`;
  const grp = (acts, gap) => `<div class="G-Ni${gap ? ' G-aE' : ''}" style="display:flex;margin-left:-12px;margin-right:${gap ? 20 : 0}px;padding-right:8px">${acts.map(b).join('')}</div>`;
  // As nested live: .aqK > .Cq > .bzn > .G-tF > groups; Gmail hides Refresh's group while an email is open.
  t.innerHTML = `<div class="nH aqK" style="display:flex"><div class="Cq aqL" style="padding-left:12px"><div class="bzn"><div class="G-tF" style="display:flex">${grp([''])}${grp(['7', '9', '10'], 1)}${grp(['2', '290', '95'], 1)}${grp(['8', '.mw', '358'])}${grp(['20']).replace('display:flex', 'display:none')}${grp(['.nf'])}</div></div></div><div class="Cr aqJ" style="margin-left:auto;width:300px;height:20px;flex:none">1–2 of 2</div></div>`;
  document.querySelector('[role=main]').prepend(t);
});
await page.waitForTimeout(4500);
await page.evaluate(() => [...document.querySelector('gmail-bundles-panel').shadowRoot.querySelectorAll('.bun')].find(b => b.textContent.includes('Work')).click());
await page.waitForTimeout(3800);

const geom = () => page.evaluate(() => {
  const r = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { l: +b.left.toFixed(1), t: +b.top.toFixed(1), w: +b.width.toFixed(1), r: +b.right.toFixed(1) }; };
  const slot = document.querySelector('.gmail-bundles-header-slot');
  const acts = document.querySelector('gmail-bundles-header')?.shadowRoot?.querySelector('.bh-acts');
  const right = document.querySelector('div[role=main] .G-atb .Cr.aqJ');
  const row = [...document.querySelectorAll('div[role=main] tr.zA')].find((x) => x.offsetParent);
  return {
    on: document.body.classList.contains('gb-read-top'),
    slot: r(slot), bar: r(document.querySelector('div[role=main] .G-atb')),
    list: r(document.querySelector('div[role=main] .Nr > .Nu.tf')), pane: r(document.querySelector('div[role=main] .Nu.S3')),
    row: r(row), acts: r(acts), actsIn: acts && slot ? +(acts.getBoundingClientRect().right - slot.getBoundingClientRect().left).toFixed(1) : null,
    right: right ? { vis: getComputedStyle(right).visibility, op: +getComputedStyle(right).opacity, ...r(right) } : null,
    h2: !!document.querySelector('div[role=main] .Nu.S3 h2.hP'),
    // Gmail's actions: how far the last one ends past the toolbar's row (0 = all inside), and the smallest gap.
    actsOver: (() => { const row = document.querySelector('div[role=main] .G-atb .aqK'); const bs = [...document.querySelectorAll('div[role=main] .G-atb .Cq .T-I')].filter((x) => x.offsetWidth > 0 && x.getAttribute('act') !== '20'); return row && bs.length ? Math.round(bs.at(-1).getBoundingClientRect().right - row.getBoundingClientRect().right) : null; })(),
    actsGap: (() => { const bs = [...document.querySelectorAll('div[role=main] .G-atb .Cq .T-I')].filter((x) => x.offsetWidth > 0 && x.getAttribute('act') !== '20').map((x) => x.getBoundingClientRect()); return bs.length > 1 ? Math.round(Math.min(...bs.slice(1).map((x, i) => x.left - bs[i].right))) : null; })(),
  };
});
// Pre-paint frames: the icons' right edge from the header's left edge (moves with their slide), the toolbar's right group.
const sample = (ms) => page.evaluate((ms) => new Promise((done) => {
  const f = [];
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:-9px;top:0;width:1px;height:1px';
  document.documentElement.append(probe);
  const t0 = performance.now();
  const ro = new ResizeObserver(() => {
    const slot = document.querySelector('.gmail-bundles-header-slot');
    const acts = document.querySelector('gmail-bundles-header')?.shadowRoot?.querySelector('.bh-acts');
    const right = document.querySelector('div[role=main] .G-atb .Cr.aqJ');
    const cs = right && getComputedStyle(right);
    f.push({
      t: Math.round(performance.now() - t0),
      on: document.body.classList.contains('gb-read-top'),
      acts: acts && slot ? Math.round(acts.getBoundingClientRect().right - slot.getBoundingClientRect().left) : null,
      slotW: slot ? Math.round(slot.getBoundingClientRect().width) : null,
      off: (() => { const p = document.querySelector('div[role=main] .Nu.S3'), h = p?.querySelector('h2.hP'), a = document.querySelector('div[role=main] .G-atb [act="7"]'); if (!h?.offsetWidth || !a?.offsetWidth) return null; const d = a.getBoundingClientRect().left - h.getBoundingClientRect().left; return a.getBoundingClientRect().left > p.getBoundingClientRect().left ? +d.toFixed(1) : null; })(),
      rv: cs ? cs.visibility[0] : '-', ro: cs ? +(+cs.opacity).toFixed(2) : null,
    });
  });
  ro.observe(probe);
  let n = 0;
  const loop = () => { probe.style.width = (1 + (++n % 2)) + 'px'; if (performance.now() - t0 < ms) requestAnimationFrame(loop); else { ro.disconnect(); probe.remove(); done(f); } };
  requestAnimationFrame(loop);
}), ms);

const before = await geom();
console.log('closed', JSON.stringify(before));
if (before.on) console.log('FAIL nothing is open: the layout should be Gmail’s');
if (!before.slot || !before.acts) console.log('FAIL the bundle header with its icons should be on screen');

await page.locator('tr.zA.btb').focus();
const frames = sample(700);
await page.keyboard.press('ArrowRight');
const fo = await frames;
await page.waitForTimeout(500);
const open = await geom();
console.log('open', JSON.stringify(open));
console.log('open frames', fo.map((x) => `${x.t}:${x.on ? 'T' : '-'}${x.acts}/${x.slotW}${x.rv}${x.ro}`).join(' '));
// The email slides in, its buttons with it: they drifted 16px against it (live 2026-12-22, Q180).
const offs = fo.map((x) => x.off).filter((x) => x !== null);
console.log('buttons from the subject as it opens', JSON.stringify(offs));
if (offs.length < 5 || Math.max(...offs) - Math.min(...offs) > 1) console.log('FAIL the buttons should slide in with the email');
if (!open.h2) console.log('FAIL the email should be open in the pane');
if (!open.on) console.log('FAIL an open email in the split should turn the layout on');
const near = (a, b, d = 1) => a != null && b != null && Math.abs(a - b) <= d;
if (!near(open.pane?.t, open.slot?.t)) console.log(`FAIL the pane should start at the header's top (pane ${open.pane?.t}, header ${open.slot?.t})`);
if (!near(open.slot?.w, open.list?.w) || !near(open.bar?.w, open.list?.w)) console.log(`FAIL header and toolbar should be as wide as the list (${open.slot?.w}, ${open.bar?.w}, list ${open.list?.w})`);
if (!near(open.row?.t, before.row?.t)) console.log(`FAIL the list's rows should stay where they were (${before.row?.t} -> ${open.row?.t})`);
if (!(open.acts?.r <= open.list?.r + 0.5)) console.log('FAIL the icons should sit at the list’s right end');
// Jay's pick B (2026-12-16): with no rows ticked the list's toolbar is as with no email open
// (Select, Refresh), and the email's actions sit over the email on the toolbar's line, ending
// under Gmail's icons above the email; the subject's lines go around them.
const where = () => page.evaluate(() => {
  const r = (el) => { if (!el || !el.offsetWidth) return null; const b = el.getBoundingClientRect(); return { l: Math.round(b.left), t: Math.round(b.top), r: Math.round(b.right), b: Math.round(b.bottom) }; };
  const q = (sel) => document.querySelector(`div[role=main] .G-atb ${sel}`);
  const subj = document.querySelector('div[role=main] .Nu.S3 h2.hP')?.parentElement;
  const grp = q('[act="7"]')?.parentElement;
  return {
    select: r(q('.G-tF > :first-child')), refresh: r(q('[act="20"]')), archive: r(q('[act="7"]')), more: r(q('.T-I.nf')),
    bar: r(document.querySelector('div[role=main] .G-atb')), list: r(document.querySelector('div[role=main] .Nr > .Nu.tf')), pane: r(document.querySelector('div[role=main] .Nu.S3')),
    h2: r(document.querySelector('div[role=main] .Nu.S3 h2.hP')),
    chips: r(document.querySelector('div[role=main] .Nu.S3 h2.hP + .chips')), subj: r(subj),
    clip: grp ? getComputedStyle(grp.closest('.G-tF')).clipPath : null, rowT: grp ? grp.closest('.G-tF').getBoundingClientRect().top : 0,
  };
});
const w0 = await where();
console.log('acts over email', JSON.stringify(w0));
if (!w0.select || !(w0.select.r <= w0.list.r) || !w0.refresh || !(w0.refresh.r <= w0.list.r)) console.log('FAIL Select and Refresh should show in the list’s toolbar while reading');
// Not cut while it fits (Jay 2026-12-16: the Labels button's round backdrop was cut flat).
const cut0 = /inset\((-?[\d.]+)px/.exec(w0.clip || '')?.[1];
if (!(cut0 != null && +cut0 <= -8)) console.log(`FAIL the actions should not be cut above or below before the email scrolls (${w0.clip})`);
if (!w0.archive || !(w0.archive.l >= w0.pane.l) || !(w0.more?.r <= w0.pane.r)) console.log('FAIL the email’s actions should sit over the email');
if (!near(w0.archive?.t, w0.refresh?.t)) console.log(`FAIL the email’s actions should be on the toolbar’s line (${w0.archive?.t} vs ${w0.refresh?.t})`);
// Jay 2026-12-16: ⋮ More ends where Gmail's last icon above the email ends (its icon, 32px in from the pane's edge).
if (!near(w0.more?.r, w0.pane.r - 32, 1)) console.log(`FAIL ⋮ More should end under Gmail's last icon (${w0.more?.r} vs ${w0.pane.r - 32})`);
// As on the approved canvas: the label chips on their own line, centred on the actions' line,
// and the room kept for the actions no taller than their icons (no empty band above the email).
const mid = (x) => x && (x.t + x.b) / 2;
if (!near(mid(w0.chips), mid(w0.archive), 1.5)) console.log(`FAIL the label chips should be on the actions' line (${mid(w0.chips)} vs ${mid(w0.archive)})`);
if (!(w0.h2 && w0.h2.b <= w0.archive.t)) console.log(`FAIL the subject should end above the actions (${w0.h2?.b} vs ${w0.archive?.t})`);
// Jay 2026-12-17 (pick A): a subject long enough to wrap onto the toolbar's line
// keeps its whole width; the chips go under it and the actions come down with
// them, on one line (they stayed on the toolbar's line, between the two).
const h2 = page.locator('div[role=main] .Nu.S3 h2.hP');
const shortSubject = await h2.evaluate((e) => e.textContent);
await h2.evaluate((e) => { e.style.fontSize = '22px'; e.style.lineHeight = '28px'; e.textContent = 'Re: '.concat('a long subject that wraps '.repeat(12)); });
await page.evaluate(() => dispatchEvent(new Event('resize')));
await page.waitForTimeout(300);
const wl = await where();
console.log('long subject', JSON.stringify({ h2: wl.h2, chips: wl.chips, archive: wl.archive, refresh: wl.refresh }));
if (!(wl.h2 && wl.h2.b - wl.h2.t > 40)) console.log('FAIL the test subject should wrap');
if (!(wl.h2 && wl.archive && wl.h2.b <= wl.archive.t)) console.log(`FAIL a long subject should end above the actions (${wl.h2?.b} vs ${wl.archive?.t})`);
if (!near(mid(wl.chips), mid(wl.archive), 1.5)) console.log(`FAIL with a long subject the chips and the actions should share a line (${mid(wl.chips)} vs ${mid(wl.archive)})`);
if (!(wl.chips && wl.h2 && wl.chips.t - wl.h2.b < 24)) console.log(`FAIL with a long subject the chips should sit right under it (${wl.h2?.b} -> ${wl.chips?.t})`);
if (!(wl.h2 && wl.subj && wl.h2.r - wl.subj.r > -40)) console.log('FAIL a long subject should keep its whole width');
if (!near(wl.refresh?.t, w0.refresh.t)) console.log('FAIL the list’s toolbar should not move for a long subject');
await h2.evaluate((e, t) => { e.style.fontSize = ''; e.style.lineHeight = ''; e.textContent = t; }, shortSubject);
await page.evaluate(() => dispatchEvent(new Event('resize')));
await page.waitForTimeout(300);
const wb = await where();
if (!near(wb.archive?.t, w0.archive.t) || !near(mid(wb.chips), mid(wb.archive), 1.5)) console.log(`FAIL back to a short subject the actions and chips should be on the toolbar's line again (${wb.archive?.t} vs ${w0.archive.t})`);
// QA 2026-12-17: a long nested label in a narrow pane went under the actions'
// icons (the chips were held on one line). They wrap before the first icon now,
// and the actions stay on the first chips' line.
const chipsEl = page.locator('div[role=main] .Nu.S3 h2.hP + .chips');
const chipsHtml = await chipsEl.evaluate((c) => c.innerHTML);
const chipsAt = () => chipsEl.evaluate((c) => [...c.querySelectorAll('.hN')].map((x) => { const r = x.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom }; }));
const putChips = async (names) => {
  await chipsEl.evaluate((c, names) => { c.style.height = 'auto'; for (const n of names) { const d = document.createElement('div'); d.className = 'hN'; d.style.cssText = 'padding:0 6px;background:#ddd;margin-left:4px;white-space:nowrap;line-height:24px'; d.textContent = n; c.append(d); } }, names);
  await page.evaluate(() => dispatchEvent(new Event('resize')));
  await page.waitForTimeout(300);
};
const backChips = async () => {
  await chipsEl.evaluate((c, h) => { c.innerHTML = h; c.style.height = '28px'; }, chipsHtml);
  await page.evaluate(() => dispatchEvent(new Event('resize')));
  await page.waitForTimeout(300);
};
// Several short chips that don't all fit left of the icons (Jay 2026-12-20):
// one line of chips right under the actions, not a stack beside them.
await putChips(['Work', 'Receipts', 'Travel', 'Family']);
let wc = await where(), cs = await chipsAt();
console.log('many chips', JSON.stringify({ cs, archive: wc.archive }));
if (!(wc.archive && cs.every((c) => c.t >= wc.archive.b))) console.log(`FAIL chips that don't fit beside the actions should go under them (${JSON.stringify(cs.map((c) => c.t))} vs ${wc.archive?.b})`);
if (!cs.every((c) => near(c.t + (c.b - c.t) / 2, cs[1].t + (cs[1].b - cs[1].t) / 2, 3))) console.log(`FAIL chips under the actions should be on one line (${JSON.stringify(cs.map((c) => [Math.round(c.l), Math.round(c.t)]))})`);
if (!(wc.archive && cs.every((c) => c.t - wc.archive.b < 16))) console.log('FAIL chips put under the actions should sit right under them');
await backChips();
// Gmail changes its buttons after the email loads (live 2026-12-19: a group
// 44px narrower ~100ms in), which moves the actions: the chips are laid out
// again for the new room, as if the button had never been there.
const extra = await page.evaluate(() => { const b = document.querySelector('div[role=main] .G-atb [act="2"]'); const x = b.cloneNode(true); x.setAttribute('act', '999'); x.id = 'fake-late-btn'; b.after(x); return !!x.offsetWidth; });
await putChips(['Work', 'Receipts', 'Travel', 'Family']);
await page.evaluate(() => document.getElementById('fake-late-btn')?.remove());
await page.waitForTimeout(300);
const wg = await where(), cg = await chipsAt();
const at = (l) => JSON.stringify(l.map((c) => [Math.round(c.l), Math.round(c.t)]));
console.log('many chips, Gmail button gone late', extra, at(cg));
if (at(cg) !== at(cs) || !near(wg.archive?.l, wc.archive?.l)) console.log(`FAIL chips should be laid out again when Gmail's buttons change (${at(cg)} vs ${at(cs)}, archive ${wg.archive?.l} vs ${wc.archive?.l})`);
await backChips();
// One chip wider than the room left of the icons: the chips go under the actions.
await putChips(['3.Projects/1. On prem/A long project name/Subfolder']);
wc = await where(); cs = await chipsAt();
console.log('wide chip', JSON.stringify({ cs, archive: wc.archive, h2: wc.h2 }));
if (!(wc.archive && cs.every((c) => c.t >= wc.archive.b || c.r <= wc.archive.l))) console.log(`FAIL a label chip wider than the room should not sit under the email's actions (${JSON.stringify(cs)} vs ${JSON.stringify(wc.archive)})`);
if (!(wc.archive && cs.every((c) => c.t - wc.archive.b < 16))) console.log('FAIL chips put under the actions should sit right under them');
await backChips();
const wd = await where();
if (!near(wd.archive?.t, w0.archive.t) || !near(mid(wd.chips), mid(wd.archive), 1.5)) console.log(`FAIL back to one chip the actions and chips should be on the toolbar's line again (${wd.archive?.t} vs ${w0.archive.t})`);
const pane = page.locator('div[role=main] .Nu.S3');
// Tied to the pane's scroll by the browser, not by a scroll listener: that came a frame or more after the
// email, and the buttons shook against it (Jay 2026-12-22, Q180: up to 47px off, live). With no scroll
// event ever reaching the page, they still go with it.
await page.evaluate(() => { window.__noScroll = (e) => e.stopImmediatePropagation(); addEventListener('scroll', window.__noScroll, true); });
await pane.evaluate((p) => { p.scrollTop = 40; });
await page.waitForTimeout(150);
const w40 = await where();
if (!near(w40.archive?.t, w0.archive.t - 40)) console.log(`FAIL the actions should scroll up with the email (${w0.archive.t} -> ${w40.archive?.t})`);
if (!near(w40.refresh?.t, w0.refresh.t)) console.log('FAIL the list’s toolbar should not move when the email scrolls');
await pane.evaluate((p) => { p.scrollTop = 400; });
await page.waitForTimeout(150);
const w400 = await where();
const cut = parseFloat(/inset\((-?[\d.]+)px/.exec(w400.clip || '')?.[1] || '-999');
if (!(w400.archive && near(w400.rowT + cut, w400.pane.t, 1))) console.log(`FAIL scrolled away, the actions should be cut at the pane’s top (${w400.clip})`);
await pane.evaluate((p) => { p.scrollTop = 0; });
await page.evaluate(() => removeEventListener('scroll', window.__noScroll, true));
await page.waitForTimeout(150);
// Rows ticked: the actions are for them, so they go back over the list (squeezed to fit).
await page.evaluate(() => { const row = [...document.querySelectorAll('div[role=main] .Nu.tf tr.zA')].find((x) => x.offsetParent); row.classList.add('x7'); });
await page.waitForTimeout(300);
const ticked = await geom();
const wt = await where();
console.log('ticked', JSON.stringify(wt));
if (!(wt.archive && wt.archive.r <= wt.list.r)) console.log('FAIL with rows ticked the actions should be over the list');
if (wt.refresh) console.log('FAIL with rows ticked Refresh should be Gmail’s (hidden)');
if (!(ticked.actsOver <= 0)) console.log(`FAIL all of Gmail's email actions should fit the list's width (the last ends ${ticked.actsOver}px past it)`);
if (!(ticked.actsGap >= 8)) console.log(`FAIL Gmail's actions should keep some room between them (${ticked.actsGap}px)`);
if (before.actsGap !== 20) console.log(`FAIL Gmail's actions should keep their own spacing with no email open (${before.actsGap}px)`);
if (open.right?.vis !== 'hidden') console.log('FAIL Gmail’s toolbar items right of the list should be gone while reading');
// Gmail draws that group wider while reading (a Refresh, live 2026-12-22): hidden, it must
// not stick out of the page and give it a sideways scrollbar (QA Q150).
const wide150 = await page.evaluate(() => {
  const right = document.querySelector('div[role=main] .G-atb .Cr.aqJ');
  const extra = right.appendChild(document.createElement('div'));
  extra.style.cssText = 'display:inline-block;width:700px;height:20px';
  const box = right.getBoundingClientRect(), bar = right.closest('.G-atb').getBoundingClientRect();
  extra.remove();
  return { right: Math.round(box.right), bar: Math.round(bar.right) };
});
if (wide150.right > wide150.bar + 1) console.log(`FAIL the hidden toolbar items reach ${wide150.right - wide150.bar}px past the list's toolbar`);
const onAt = fo.findIndex((x) => x.on);
const first = fo[onAt];
if (onAt < 0) console.log('FAIL the layout never turned on in the frames');
else {
  // In the first frame the icons are where they were, then they slide to the list's edge.
  if (!near(first.acts, Math.round(before.actsIn), 2)) console.log(`FAIL the icons should start where they were (${first.acts} vs ${before.actsIn})`);
  if (!fo.slice(onAt).some((x) => x.acts < first.acts - 2 && x.acts > Math.round(open.actsIn) + 2)) console.log('FAIL the icons should slide, not jump');
  if (!(first.rv === 'v' && first.ro > 0.5)) console.log('FAIL the toolbar items should still show in the first frame (they dissolve)');
  if (!fo.slice(onAt).some((x) => x.rv === 'v' && x.ro > 0.05 && x.ro < 0.95)) console.log('FAIL the toolbar items should dissolve');
}
if (out) await page.screenshot({ path: `${out}/read-top.png` });
// Gmail's page never scrolls: content taller than the window (live: 152px while reading) must not let
// a scrollIntoView move the whole page up.
const bodyScroll = await page.evaluate(() => {
  // As in Gmail (live): html hidden, html and body as tall as the window, so the body is its own box.
  document.documentElement.style.cssText += ';overflow:hidden;height:100%';
  document.body.style.height = '100%';
  const tall = document.createElement('div');
  tall.style.cssText = 'height:3000px';
  document.body.append(tall);
  tall.scrollIntoView();
  document.body.scrollTop = 200;
  const y = document.body.scrollTop + document.documentElement.scrollTop;
  tall.remove();
  return y;
});
if (bodyScroll !== 0) console.log(`FAIL the page itself scrolled ${bodyScroll}px`);

// A list too narrow even at the smallest spacing (Jay's pick 2026-12-16): the least used actions are
// left out first (Automate, Add to Tasks, Snooze, ...), More (⋮) always shows; wider again, all come back.
const narrowAt = async (w) => {
  await page.evaluate((w) => { document.querySelector('div[role=main] .Nr > .Nu.tf').style.flex = w ? `0 0 ${w}px` : ''; }, w);
  await page.waitForTimeout(300);
  return page.evaluate(() => new Promise((done) => {
    // Settled: no more class or style changes from us over the next frames (no observer loop).
    let n = 0;
    const mo = new MutationObserver((r) => { n += r.length; });
    mo.observe(document.querySelector('div[role=main] .G-atb'), { subtree: true, attributes: true });
    setTimeout(() => {
      mo.disconnect();
      const row = document.querySelector('div[role=main] .G-atb .aqK').getBoundingClientRect();
      const more = document.querySelector('div[role=main] .G-atb .Cq .T-I.nf').getBoundingClientRect();
      const dropped = [...document.querySelectorAll('div[role=main] .G-atb .Cq .T-I')].filter((x) => x.offsetWidth === 0 && x.getAttribute('act') !== '20').map((x) => x.getAttribute('act') || x.className.split(' ')[1]);
      done({ moreIn: more.width > 0 && more.right <= row.right + 0.5, dropped, changes: n });
    }, 400);
  }));
};
const n340 = await narrowAt(340);
console.log('narrow 340', JSON.stringify(n340));
if (!n340.moreIn) console.log('FAIL More (⋮) should show inside a 340px list');
const order = ['358', '95', '290', '9', '8', 'mw'];
if (!n340.dropped.length || !n340.dropped.every((a) => order.indexOf(a) >= 0 && order.indexOf(a) < n340.dropped.length)) console.log(`FAIL the least used actions should go first (${n340.dropped})`);
if (n340.dropped.some((a) => ['7', '10', '2', 'nf'].includes(a))) console.log(`FAIL archive, delete, unread and More should stay (${n340.dropped})`);
if (n340.changes) console.log(`FAIL the toolbar kept changing (${n340.changes} changes in 400ms)`);
const n420 = await narrowAt(420);
console.log('narrow 420', JSON.stringify(n420));
if (!n420.moreIn || n420.dropped.length >= n340.dropped.length) console.log(`FAIL wider, actions should come back (${n420.dropped})`);
if (n420.changes) console.log(`FAIL the toolbar kept changing (${n420.changes} changes in 400ms)`);
const nFull = await narrowAt(700);
if (nFull.dropped.length || !nFull.moreIn) console.log(`FAIL at 700px every action should show (${nFull.dropped})`);
await narrowAt(null);
await page.evaluate(() => document.querySelector('div[role=main] .Nu.tf tr.zA.x7')?.classList.remove('x7'));
await page.waitForTimeout(300);
const back = await where();
if (!(back.archive?.l >= back.pane.l) || !back.refresh) console.log('FAIL unticked, the actions should go back over the email');
// A pane too narrow for them (divider dragged right): they stay over the list; wider again, over the email.
await page.evaluate(() => { document.querySelector('div[role=main] .Nr > .Nu.tf').style.flex = '0 0 1150px'; });
await page.waitForTimeout(400);
const thin = await where();
console.log('thin pane', JSON.stringify(thin));
if (!(thin.archive && thin.archive.r <= thin.list.r)) console.log('FAIL with a pane too narrow the actions should stay over the list');
await page.evaluate(() => { document.querySelector('div[role=main] .Nr > .Nu.tf').style.flex = ''; });
await page.waitForTimeout(400);
const wide = await where();
if (!(wide.archive?.l >= wide.pane.l)) console.log('FAIL wider again, the actions should go back over the email');

// ↓ to the next email: the actions over it move with it (Jay 2026-12-16: they stood still).
await page.keyboard.press('ArrowDown');
await page.waitForTimeout(40);
const moving = await page.evaluate(() => {
  const g = document.querySelector('div[role=main] .G-atb [act="7"]')?.parentElement;
  const sel = document.querySelector('div[role=main] .G-atb .G-tF > :first-child');
  return { acts: g ? g.getAnimations().length : -1, select: sel ? sel.getAnimations().length : -1 };
});
if (!(moving.acts > 0)) console.log(`FAIL on ↓ the actions over the email should move with it (${JSON.stringify(moving)})`);
if (moving.select !== 0) console.log('FAIL on ↓ the list’s Select should stay still');
await page.waitForTimeout(700);
const after = await where();
if (!(after.archive?.l >= after.pane.l) || !near(after.archive?.t, w0.archive.t)) console.log(`FAIL after ↓ the actions should be back on the toolbar line over the email (${JSON.stringify(after.archive)})`);

// Gmail's dark themes: its icons are white (for its dark toolbar) but the email stays white
// (live 2026-12-20: the actions over the email vanished). Over the email they go dark; Select stays.
const dark = await page.evaluate(() => {
  document.body.classList.add('gb-dark');
  const f = (el) => (el ? getComputedStyle(el).filter : null);
  const r = { acts: f(document.querySelector('div[role=main] .G-atb [act="7"]')?.parentElement), select: f(document.querySelector('div[role=main] .G-atb .G-tF > :first-child')) };
  document.body.classList.remove('gb-dark');
  r.light = f(document.querySelector('div[role=main] .G-atb [act="7"]')?.parentElement);
  return r;
});
console.log('dark', JSON.stringify(dark));
if (!/brightness\(0\)/.test(dark.acts || '')) console.log('FAIL in a dark theme the actions over the email should be drawn dark');
if (dark.select !== 'none' || dark.light !== 'none') console.log('FAIL Select (over the dark list) and the light theme should keep Gmail’s icons');

// Close: Gmail's layout again, the toolbar items fade back.
const frames2 = sample(700);
await page.keyboard.press('ArrowLeft');
const fc = await frames2;
await page.waitForTimeout(500);
const closed = await geom();
console.log('closed again', JSON.stringify(closed));
console.log('close frames', fc.map((x) => `${x.t}:${x.on ? 'T' : '-'}${x.acts}/${x.slotW}${x.rv}${x.ro}`).join(' '));
if (closed.h2 || closed.on) console.log('FAIL closing should turn the layout off');
if (!near(closed.slot?.w, before.slot?.w) || !near(closed.actsIn, before.actsIn)) console.log('FAIL the header should be back to full width with its icons at the end');
if (closed.actsGap !== 20) console.log(`FAIL Gmail's actions should get their own spacing back (${closed.actsGap}px)`);
if (closed.right?.vis !== 'visible' || closed.right?.op !== 1) console.log('FAIL the toolbar items should be back');
const offAt = fc.findIndex((x) => !x.on);
if (offAt < 0 || !fc.slice(offAt).some((x) => x.ro > 0.05 && x.ro < 0.95)) console.log('FAIL the toolbar items should fade back in');
if (offAt >= 0 && !fc.slice(offAt).some((x) => x.acts > Math.round(open.actsIn) + 2 && x.acts < Math.round(before.actsIn) - 2)) console.log('FAIL the icons should slide back');

const pageErrs = await page.evaluate(() => window.__errs);
if (pageErrs.length) console.log('FAIL page errors', JSON.stringify(pageErrs));
console.log('errors', JSON.stringify(errs));
await ctx.close();
