// What is pressed in the first seconds of a tab in the new structure (e2e/lib/first.mjs): lib/screen/earlyKeys.ts,
// lib/engine/keysStay.ts. (A Gmail that is slow or has no list is in e2e/v2-first-slow.mjs.)
// - What is typed before there is a row is not lost, and does nothing to Gmail's list behind ours. Gmail is asked for
//   an email as soon as there are rows; how long it takes to have it up is its own affair (0.3 to 1.6 s in the stand-in).
// - Rows are there, and Gmail is still on its way to the bundle that was clicked (4 s here; 2.3 and 6.5 s live, round 26,
//   where every j was lost until then): j and Enter count at once, also where a frame of Google's or Gmail's search box
//   takes the browser's focus by itself, or a window of Gmail's lies there that nobody sees (lib/engine/keysStay.ts,
//   popups.ts). In a frame the user clicks into they type.
// - And so they do in the search box, by a click or by /, also where the caret comes there once they have pressed a key of
//   our list again; and in a frame that comes up after they have clicked something of Gmail's.
import { b, gmail, known, PLAIN, there } from './lib/first.mjs';
import { check, clickBundle, ELSEWHERE, GMAIL, report, until } from './lib/v2.mjs';

await b.keep('prefs', PLAIN);

// ---- what is pressed before there is a row ----
{
  const page = await known('1');
  const press = async (keys, when, listMs = 1500) => {
    b.serve(await gmail({ listMs }));
    await page.goto(ELSEWHERE);
    await page.goto(GMAIL + '#inbox', { waitUntil: 'commit' });
    await page.waitForFunction(when, null, { polling: 'raf' });
    for (const key of keys) await page.keyboard.press(key);
    const early = await page.evaluate(() => !document.querySelector('#tidings-list [data-tidings-row]'));
    await there(page, '1');
    await page.waitForTimeout(700);
    return { early, ...(await page.evaluate(() => ({ at: [...document.querySelectorAll('#tidings-list [data-tidings-row]')].findIndex((r) => r.classList.contains('btb')), asked: /^#inbox\/./.test(location.hash), up: window.gmail.opened, did: window.gmail.did.length }))) };
  };
  const FIRST = () => !!document.getElementById('tidings-list')?.offsetWidth;
  const SECOND = () => !!document.getElementById('tidings-list')?.offsetWidth && !document.querySelector('[data-tidings-early]');
  for (const [when, name] of [[FIRST, 'as our card comes'], [SECOND, 'with our own keys there']]) {
    check(`keys, ${name}: down, down is the third row once there are rows`, await press(['ArrowDown', 'ArrowDown'], when), { early: true, at: 2, asked: false, up: null, did: 0 });
    check(`keys, ${name}: e changes nothing`, await press(['e', 'Enter'], when), { early: true, at: 0, asked: false, up: null, did: 0 });
  }
  const home = await page.evaluate(() => document.querySelectorAll('#tidings-list [data-tidings-row]')[1].getAttribute('data-tidings-row'));
  const { early, at, asked } = await press(['j', 'Enter'], FIRST);
  check('keys: j and Enter: Gmail is asked for an email as soon as there are rows', [early, at, asked], [true, 1, true]);
  const up = () => page.evaluate(() => [window.gmail.opened, document.documentElement.getAttribute('data-tidings-stage'), document.querySelector('div[role="main"] h2.hP')?.getAttribute('data-thread-perm-id')]);
  await until(page, () => window.gmail.opened !== null && document.documentElement.getAttribute('data-tidings-stage') === 'read', null, 3_000).catch(() => {});
  check('keys: j and Enter open the second row', await up(), [home, 'read', home]);
  // (The inbox is still to be read then: that waits until the email is closed.)
  await page.waitForTimeout(1500);
  check('keys: and it stays up', await up(), [home, 'read', home]);
  await page.close();
}

// ---- what is pressed with rows there, and Gmail still on its way to the bundle ----
{
  const page = await known('1');
  // (As Google has them: another host's page, which says nothing to the one around it.)
  await page.route('https://chat.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><body style="margin:0"><input style="width:80px;height:40px" id="i"><script>addEventListener("message", () => { window.focus(); document.getElementById("i").focus(); });</script>' }));
  const FRAME = '<iframe id="chat" src="https://chat.google.com/x" style="position:fixed;right:0;bottom:0;width:90px;height:60px;z-index:9"></iframe>';
  const put = (html) => page.evaluate((h) => new Promise((done) => { document.body.insertAdjacentHTML('beforeend', h); const f = h.startsWith('<iframe') && document.getElementById('chat'); if (f) f.onload = done; else done(); }), html);
  const start = async () => {
    b.serve(await gmail({ listMs: 600 }));
    await page.goto(ELSEWHERE);
    await page.goto(GMAIL + '#inbox', { waitUntil: 'commit' });
    await page.waitForFunction(() => window.gmail && document.body);
    await page.evaluate(() => void (window.gmail.searchAfter = () => 4_000));
    await put(FRAME);
  };
  const takes = () => page.evaluate(() => document.getElementById('chat').contentWindow.postMessage(1, '*'));
  /** The row the cursor is on, whether Gmail has come to the bundle behind our list, and what has the focus. */
  const how = () => page.evaluate(() => ({ at: [...document.querySelectorAll('#tidings-list [data-tidings-row]')].findIndex((r) => r.classList.contains('btb')), there: window.gmail.onShow === 'other', focus: document.activeElement.tagName }));
  const click = async () => {
    await until(page, () => document.querySelector('#tidings-list [data-tidings-row]') && document.getElementById('tidings-panel').shadowRoot.querySelector('[data-key="label:Bills"]'));
    await clickBundle(page, 'label:Bills');
  };
  for (const [name, does] of [
    ['nothing of Gmail is in the way', () => {}],
    ["a frame of Google's takes the focus", takes],
    ['the search box takes it', () => page.evaluate(() => document.querySelector('input[name="q"]').focus())],
    ['a window lies there that nobody sees', () => put('<div style="opacity:0;pointer-events:none"><div role="dialog" style="position:fixed;left:300px;top:200px;width:600px;height:400px">?</div></div>')],
  ]) {
    await start();
    await click();
    await does();
    await page.waitForTimeout(100);
    await page.keyboard.press('j');
    check(`early, ${name}: j 0.1 s after the click is on the second row, with Gmail not there yet`, await how(), { at: 1, there: false, focus: 'BODY' });
    await page.keyboard.press('j');
    await page.keyboard.press('Enter');
    const third = await page.evaluate(() => document.querySelectorAll('#tidings-list [data-tidings-row]')[2]?.getAttribute('data-tidings-row'));
    await until(page, (id) => window.gmail.opened === id, third, 8_000).catch(() => {});
    check(`early, ${name}: and Enter opens the third one`, await page.evaluate(() => window.gmail.opened), third);
  }
  await start();
  await takes();
  await click();
  const at = await page.evaluate(() => ((r) => [r.left + 30, r.top + 20])(document.getElementById('chat').getBoundingClientRect()));
  await page.mouse.click(...at);
  await page.keyboard.type('jex');
  await page.waitForTimeout(100);
  check('early, a click into the frame: what is typed is typed there', [await page.frames().find((f) => f.url().startsWith('https://chat')).evaluate(() => document.getElementById('i').value), await how()], ['jex', { at: 0, there: false, focus: 'IFRAME' }]);
  // (Loaded anew, with nothing done in the new page: the browser says so, though there was a click and a key in the one before.)
  await page.mouse.move(5, 5);
  b.serve(await gmail({ listMs: 600 }));
  await page.reload({ waitUntil: 'commit' });
  await until(page, () => document.querySelector('#tidings-list [data-tidings-row]'));
  await put(FRAME);
  await takes();
  await page.waitForTimeout(100);
  await page.keyboard.press('j');
  check("early, loaded anew and nothing done: a frame of Google's that takes the focus loses no j", [(await how()).at, (await how()).focus, await page.evaluate(() => navigator.maxTouchPoints)], [1, 'BODY', 0]);
  // ---- the user goes there themselves ----
  const typed = () => page.evaluate(() => ({ box: document.querySelector('input[name="q"]').value, caret: document.activeElement === document.querySelector('input[name="q"]'), did: window.gmail.did.length, at: [...document.querySelectorAll('#tidings-list [data-tidings-row]')].findIndex((r) => r.classList.contains('btb')) }));
  const redraw = () => page.evaluate(() => { const q = document.querySelector('input[name="q"]'); q.blur(); q.focus(); });
  const words = async () => {
    await page.keyboard.type('ej');
    await redraw();
    await page.keyboard.type('od');
    await page.waitForTimeout(300);
  };
  await start();
  await click();
  await page.keyboard.press('j');
  await page.click('input[name="q"]');
  await words();
  check('early, a click into the search box right after a j: what is typed stays, and the caret', await typed(), { box: 'ejod', caret: true, did: 0, at: 1 });
  await start();
  await click();
  await page.keyboard.press('/');
  await page.waitForTimeout(1_100);
  await page.keyboard.press('j');
  await page.evaluate(() => document.querySelector('input[name="q"]').focus());
  await words();
  check('early, /, and Gmail has the caret there only after a j of our list: so it is as well', await typed(), { box: 'ejod', caret: true, did: 0, at: 1 });
  await start();
  await click();
  await page.keyboard.press('/');
  await page.waitForTimeout(1_100);
  await page.keyboard.press('j');
  await takes();
  await page.waitForTimeout(100);
  await page.keyboard.type('ej');
  await page.waitForTimeout(100);
  check("early, a frame of Google's that comes up late after a key of the user's for Gmail: they type there", [await page.frames().find((f) => f.url().startsWith('https://chat')).evaluate(() => document.getElementById('i').value), await how()], ['ej', { at: 1, there: false, focus: 'IFRAME' }]);
  await page.close();
}

report(b.errs);
await b.close();
