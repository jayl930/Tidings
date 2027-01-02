// The engine's hold on the browser (lib/engine/browser.ts) in real Chromium, run in a world apart
// from the page's, as the extension's content script is. What it must do there:
// - sending Gmail somewhere as a new step makes the tab's history one step longer, and that step is
//   known as ours for as long as it is there (written over, left with Back, come back to with Forward);
// - sending it somewhere over the step it is on leaves the history as long as it was;
// - a step someone else added is not ours;
// - going back past a step of ours, also with one of the page's on top of it, goes by neither address;
// - neither Gmail's open messages ('?compose=…' in the address) nor an attachment on show go along;
// - who had the tab go somewhere is known: us, the user by the browser's own means, or the page;
// - the page's own history.state is never touched;
// - a change of address, a change under an element, each change of one attribute and a change of size are told;
// - a press in a frame of the page is known of outside it.
// The extension itself is not loaded: this is about that one file, by itself.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const here = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(here, '../lib/engine/browser.ts'), 'utf8');
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;

const browser = await chromium.launch({ headless: true, channel: 'chromium' });
const ctx = await browser.newContext();
await ctx.route('https://mail.google.com/**', (r) =>
  r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Inbox</title><body><div id="box"><div id="notice" class="vY nq"></div><p id="text">a</p></div></body>' }),
);
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.goto('https://mail.google.com/mail/u/0/#inbox');

const cdp = await ctx.newCDPSession(page);
const { frameTree } = await cdp.send('Page.getFrameTree');
const { executionContextId } = await cdp.send('Page.createIsolatedWorld', { frameId: frameTree.frame.id, worldName: 'tidings' });
/** Runs in the world apart, where the engine lives. */
const ours = async (expression) => {
  const r = await cdp.send('Runtime.evaluate', { expression, contextId: executionContextId, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result.value;
};
/** Runs in the page's own world, where Gmail's code and the user's Back button act. */
const theirs = (fn, arg) => page.evaluate(fn, arg);
const settle = () => page.waitForTimeout(150);

await ours(`(() => { const exports = {}; ${js}; globalThis.env = exports.browserEnv(window); })()`);
const state = () => ours('({ hash: env.hash(), mine: env.mine(), length: history.length })');

const checks = [];
const check = (what, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  checks.push({ what, ok });
  if (!ok) console.log(`FAIL ${what}: got ${JSON.stringify(got)}, wanted ${JSON.stringify(want)}`);
};

check('nothing was pressed in the tab yet, and there is no touch screen', await ours('env.hands()'), { touch: false, pressed: false });

// ---- the tab's history ----
const start = await state();
check('at the start the step is not ours', { hash: start.hash, mine: start.mine }, { hash: 'inbox', mine: false });
const L = start.length;

await ours("env.go('inbox')");
check('going where Gmail is does nothing', await state(), { hash: 'inbox', mine: false, length: L });

// The answers are read in the same task as the call: the address and the step are there when `go` returns.
check('a new step', await ours("(env.go('inbox/AAA', true), { hash: env.hash(), mine: env.mine(), length: history.length })"), { hash: 'inbox/AAA', mine: true, length: L + 1 });
check('written over', await ours("(env.go('inbox/BBB'), { hash: env.hash(), mine: env.mine(), length: history.length })"), { hash: 'inbox/BBB', mine: true, length: L + 1 });
check('the list written over it', await ours("(env.go('inbox'), { hash: env.hash(), mine: env.mine(), length: history.length })"), { hash: 'inbox', mine: true, length: L + 1 });

await theirs(() => history.back());
await settle();
check("after the browser's Back the step is Gmail's own", await state(), { hash: 'inbox', mine: false, length: L + 1 });
await theirs(() => history.forward());
await settle();
check("after the browser's Forward it is ours again", await state(), { hash: 'inbox', mine: true, length: L + 1 });

await theirs(() => { location.hash = 'sent'; });
await settle();
check('a step someone else added is not ours', await state(), { hash: 'sent', mine: false, length: L + 2 });
await ours("env.go('inbox')");
check('written over a step of someone else, it stays theirs', await state(), { hash: 'inbox', mine: false, length: L + 2 });

// ---- back past a step of ours ----
// Every address the tab had is noted: going back past a step must not go by it.
await theirs(() => { location.hash = 'starred'; });
await theirs(() => { location.hash = 'inbox'; window.addEventListener('hashchange', () => (window.went ??= []).push(location.hash)); });
await settle();
const index = () => theirs(() => navigation.currentEntry.index);
const from = await index();
check('with no step of ours just below there is nothing to go back past', await ours('env.rewind()'), false);
for (const [what, add] of [['our own step', () => {}], ['our own step and one the page added on it', () => { location.hash = 'all'; }], ['our own step, written over by the page', () => { location.replace('#all'); }], ['our own step and two the page added on it', () => { location.hash = 'all'; location.hash = 'starred'; }]]) {
  await ours("env.go('all/FFF', true)");
  await theirs(add);
  await settle();
  await theirs(() => (window.went = []));
  check(`back past ${what}`, await ours('env.rewind()'), true);
  await settle();
  check(`and past nothing else: ${what}`, [await index(), await theirs(() => window.went), await ours('env.mine()')], [from, ['#inbox'], false]);
}
// (It keeps its key. The stand-in of the unit tests goes by this: lib/fakepage/tab.ts.)
await ours("env.go('all/FFF', true)");
await theirs(() => { location.replace('#starred'); });
await settle();
check('a step of ours that the page has written over is ours still, and the next way is written over it', await ours("[env.mine(), (env.go('all/GGG', !env.mine()), history.length), env.mine()]"), [true, await theirs(() => history.length), true]);
check('and is gone back past as ever', await ours('env.rewind()'), true);
await settle();
check('to where the tab was before it', await index(), from);
// The page's own step has the address of the one below ours: the address says nothing of the way back then.
await ours("env.go('search/x', true)");
check('on our own step nobody has added one', await ours('env.atop()'), false);
await theirs(() => { location.hash = 'inbox'; });
await settle();
await theirs(() => (window.went = []));
check('a step to the inbox that the page added on ours is told, until Gmail is back past both', await ours('[env.atop(), env.rewind(), env.atop(), env.hash()]'), [true, true, true, 'inbox']);
await settle();
check('and then it is not any more, with no change of address on the way', [await ours('env.atop()'), await index(), await theirs(() => window.went)], [false, from, []]);
// The page goes off by a step of its own from where it was sent: back over that, on the step it was on, and at the address it had, which counts at once.
await ours("env.go('all/FFF', true)");
await ours('globalThis.on = env.steps.at()');
await theirs(() => { location.hash = 'all'; });
await settle();
await theirs(() => (window.went = []));
check('a step the page added by itself is taken back', await ours("[env.takeBack('all/FFF', on), env.hash(), env.mine()]"), [true, 'all/FFF', true]);
await settle();
check('and it is where it was, by one change of address', [await index(), await ours('[env.hash(), env.mine(), env.by()]'), await theirs(() => window.went)], [from + 1, ['all/FFF', true, 'us'], ['#all/FFF']]);
await theirs(() => { location.hash = 'all'; });
await settle();
check('sent home meanwhile, it is there on that step', await ours("(env.takeBack('all/FFF', on), env.go('inbox'), env.hash())"), 'inbox');
await settle();
check('and no other', [await index(), await ours('[env.hash(), env.mine()]')], [from + 1, ['inbox', true]]);
check('where it wrote over the step there is nothing to take back', await ours("env.takeBack('inbox', on)"), false);
// It left an email of ours by a step of its own, for its list: the next one is on the step of that.
await ours("env.go('inbox/FFF')");
await theirs(() => { location.hash = 'inbox'; });
await settle();
await theirs(() => (window.went = []));
check('the next email after one the page has left is at its address at once', await ours("(env.go('inbox/GGG', true), [env.hash(), env.mine()])"), ['inbox/GGG', true]);
await settle();
// (Told once, and with the new address: Gmail loads an email as often as it is told to go there, and builds it anew under the user's eyes.)
check('and on the step of that one, by one change of address', [await index(), await ours('[env.hash(), env.mine(), env.by()]'), await theirs(() => window.went)], [from + 1, ['inbox/GGG', true, 'us'], ['#inbox/GGG']]);
// The way to the step changes no address here, and what is written over it is told all the same.
await ours('globalThis.on = env.steps.at()');
await theirs(() => { location.hash = 'inbox/GGG?'; });
await theirs(() => { history.replaceState(null, '', '#inbox/GGG'); });
await settle();
await theirs(() => (window.went = []));
await ours("(env.takeBack('inbox/HHH', on), 0)");
await settle();
check('the same with no change of address on the way to that step', [await index(), await ours('env.hash()'), await theirs(() => window.went)], [from + 1, 'inbox/HHH', ['#inbox/HHH']]);
await ours("env.go('inbox')");
await ours('env.rewind()');
await settle();
await theirs(() => { location.hash = 'sent'; });
await ours("env.go('all/FFF', true)");
await settle();
check('not where the step below is somewhere else', [await ours('env.rewind()'), await ours('env.hash()')], [false, 'all/FFF']);
await ours("env.go('inbox')");
await settle();

// ---- who had the tab go there ----
// (The user's Back, and an address typed in: what a script of the page does is neither.)
const by = async () => (await settle(), await ours('[env.by(), env.hash()]'));
await ours("env.go('all/GGG')");
check('sent there from here, it is us', await by(), ['us', 'all/GGG']);
await ours("globalThis.at = []; globalThis.stopBy = env.onHash(() => at.push(env.by()))");
await theirs(() => { location.hash = 'all'; });
check("the page's own code: the page, and it is known as the address is heard of", [await by(), await ours('[...new Set(at.splice(0))]')], [['page', 'all'], ['page']]);
await theirs(() => { location.replace('#starred'); });
check('the page writes over the step it is on: the page', await by(), ['page', 'starred']);
await page.goto('https://mail.google.com/mail/u/0/#sent');
check('an address typed in: the user', [await by(), await ours('[...new Set(at.splice(0))]')], [['user', 'sent'], ['page', 'user']]);
await page.goBack();
check("the browser's Back: the user", await by(), ['user', 'starred']);
await page.goForward();
check("the browser's Forward: the user", await by(), ['user', 'sent']);
await theirs(() => { document.body.insertAdjacentHTML('beforeend', '<a id="plain" href="#drafts">a</a><a id="own" href="#x">b</a>'); document.getElementById('own').onclick = (e) => { e.preventDefault(); location.hash = 'spam'; }; });
await page.click('#plain');
check('a link the page leaves to the browser: the user', await by(), ['user', 'drafts']);
await page.click('#own');
check("a link the page's own code follows: the page (the hand on it tells)", await by(), ['page', 'spam']);
await theirs(() => { document.getElementById('own').onclick = (e) => { e.preventDefault(); history.back(); }; });
await page.click('#own');
check("the page's own code goes back: the page", await by(), ['page', 'drafts']);
await page.goForward();
await ours("stopBy(); env.go('inbox')");
check('sent back: us', await by(), ['us', 'inbox']);

// ---- drafts in the address ----
await theirs(() => { location.hash = 'inbox?compose=new'; });
await settle();
const D = (await state()).length;
await ours("env.go('inbox')");
check('the same view with a draft open is where Gmail is', await state(), { hash: 'inbox?compose=new', mine: false, length: D });
check('sent to an email, no message is asked for again', await ours("(env.go('inbox/CCC', true), { hash: env.hash(), mine: env.mine(), length: history.length })"), { hash: 'inbox/CCC', mine: true, length: D + 1 });
check('and back to the list', await ours("(env.go('inbox'), { hash: env.hash(), mine: env.mine(), length: history.length })"), { hash: 'inbox', mine: true, length: D + 1 });
await theirs(() => { location.replace('#inbox/CCC?projector=1&messagePartId=0.1&compose=abc%2Cdef'); });
await settle();
check('nor does what is saved, or an attachment on show', await ours("(env.go('inbox'), env.hash())"), 'inbox');
// (Our own step, and a draft that was opened on it: the step below knows nothing of that draft.)
await theirs(() => { location.hash = 'sent'; });
await theirs(() => { location.hash = 'inbox'; });
await settle();
await ours("env.go('all/FFF', true)");
await theirs(() => { location.replace('#all/FFF?compose=new'); });
await settle();
check('past a step of ours is not gone back where a draft was opened since', [await ours('env.rewind()'), await ours('env.hash()')], [false, 'all/FFF?compose=new']);
check("the page's own state object was never touched", await theirs(() => history.state), null);

// ---- a change of address is told ----
await ours('globalThis.heard = 0; globalThis.stopHash = env.onHash(() => heard++)');
await ours("env.go('inbox/DDD', true)");
await settle();
check('our own change of address is told', (await ours('heard')) > 0, true);
await ours('heard = 0');
await theirs(() => { location.hash = 'inbox/EEE'; });
await settle();
check("someone else's is told", (await ours('heard')) > 0, true);
// Two steps with the same address: only the step changes.
await ours("env.go('inbox')");
await theirs(() => { location.hash = 'sent'; });
await theirs(() => { location.hash = 'inbox'; });
await settle();
await ours('heard = 0');
await theirs(() => history.go(-2));
await settle();
check('a step to the same address elsewhere in the history is told', { heard: (await ours('heard')) > 0, hash: await ours('env.hash()') }, { heard: true, hash: 'inbox' });
// The user's Back, on which the screen that comes up gets a step of its own: the page hears of the address all the same.
await theirs(() => { location.hash = 'inbox/p2'; });
await settle();
await theirs(() => { window.told = []; addEventListener('hashchange', () => window.told.push(location.hash)); });
await ours('globalThis.stopWalk = env.steps.onWalk(() => env.steps.hold(true))');
const wasAt = await ours('navigation.currentEntry.index');
await page.goBack();
await settle();
check('the page hears of a Back on which a step was added', [await theirs(() => window.told), await ours('env.hash()'), (await ours('navigation.currentEntry.index')) - wasAt], [['#inbox'], 'inbox', 0]);
await ours('stopWalk()');
await ours('stopHash(); heard = 0');
await theirs(() => { location.hash = 'starred'; });
await settle();
check('nothing is told once stopped', await ours('heard'), 0);

// ---- what changes in the page is told ----
await ours("globalThis.seen = 0; globalThis.stopWatch = env.watch(document.getElementById('box'), () => seen++)");
await theirs(() => {
  const box = document.getElementById('box');
  box.append(document.createElement('div'));
  box.firstElementChild.setAttribute('data-x', '1');
  document.getElementById('text').firstChild.data = 'b';
});
await settle();
check('all that changed together under an element is told once', await ours('seen'), 1);
await theirs(() => document.getElementById('text').remove());
await settle();
check('and the next change again', await ours('seen'), 2);
await ours('stopWatch()');
await theirs(() => document.getElementById('box').append('x'));
await settle();
check('not once stopped', await ours('seen'), 2);

// ---- and what it was, for whoever keeps what they read there ----
await ours(`globalThis.told = []; globalThis.follow = env.follow(document.getElementById('box'), (changes) => told.push(changes.map((c) => [c.target.id || c.target.nodeName, [...c.addedNodes].map((n) => n.nodeName)])))`);
await theirs(() => {
  const box = document.getElementById('box');
  box.append(document.createElement('p'));
  box.setAttribute('data-y', '1');
});
await settle();
check('what changed, and what came, is told', await ours('told'), [[['box', ['P']], ['box', []]]]);
await ours('told.length = 0');
check('what nobody was told of yet is known at once', await ours("document.getElementById('box').setAttribute('data-y', '2'); [follow.latest().length, follow.latest().length, told.length]"), [1, 0, 0]);
await settle();
check('and it is told all the same that something changed', await ours('told'), [[]]);
await ours('told.length = 0; follow.stop()');
await theirs(() => document.getElementById('box').append('x'));
await settle();
check('nothing of it once stopped', await ours('told'), []);

// ---- a size that changes is told, before it is painted, and an element that goes ----
await ours("globalThis.sized = 0; globalThis.stopSizes = env.sizes([document.getElementById('notice')], () => sized++)");
await settle();
await ours('sized = 0');
await theirs(() => (document.getElementById('notice').style.height = '50px'));
await settle();
check('a change of size is told', await ours('sized'), 1);
await theirs(() => {
  window.gone = document.getElementById('notice');
  window.gone.after(window.gone.cloneNode());
  window.gone.remove();
});
await settle();
check('so is an element that goes', await ours('sized'), 2);
await ours('stopSizes()');

await ours("globalThis.was = []; globalThis.stopAttr = env.attr(document.getElementById('notice'), 'class', (v) => was.push(v))");
await theirs(() => {
  const n = document.getElementById('notice');
  // Up and down again within one script: nobody could have looked in between.
  n.className = 'vY';
  n.className = 'vY nq';
  n.setAttribute('style', 'display: none');
});
await settle();
check('each change of the attribute is told with what it was, another attribute is not', await ours('was'), ['vY nq', 'vY']);
await ours('stopAttr()');
await theirs(() => { document.getElementById('notice').className = 'vY'; });
await settle();
check('not once stopped', await ours('was.length'), 2);

await ours("globalThis.ups = 0; globalThis.stopPopups = env.popups([document.getElementById('notice')], () => ups++)");
await theirs(() => void document.body.append(document.createElement('div')));
await settle();
await theirs(() => document.getElementById('notice').setAttribute('data-z', '1'));
await settle();
await theirs(() => document.body.lastElementChild.setAttribute('data-z', '1'));
await settle();
check('what comes right under body is told, and what changes on one that was named, nothing else', await ours('ups'), 2);
await ours('stopPopups()');
await theirs(() => document.body.lastElementChild.remove());
await settle();
check('not once stopped', await ours('ups'), 2);

// ---- time ----
check(
  'a wait runs once its time is up, and not when it was taken back',
  await ours(`new Promise((done) => {
    const t0 = performance.now();
    let ran = null, taken = false;
    env.after(40, () => { ran = performance.now() - t0; });
    env.after(40, () => { taken = true; })();
    setTimeout(() => done({ inTime: ran !== null && ran >= 39, taken }), 200);
  })`),
  { inTime: true, taken: false },
);
check(
  "a frame is told with its time, on the clock the page's animations go by, and not when it was taken back",
  await ours(`new Promise((done) => {
    const t0 = env.now();
    let at = null, taken = false;
    env.frame((t) => { at = t; });
    env.frame(() => { taken = true; })();
    setTimeout(() => done({ close: at !== null && Math.abs(at - t0) < 200 && env.now() >= at && at <= document.timeline.currentTime, taken }), 300);
  })`),
  { close: true, taken: false },
);

// ---- the user's hands ----
await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<iframe id="frame" style="position:fixed;left:0;top:200px;width:200px;height:100px" srcdoc="<p>a frame</p>"></iframe>'));
await settle();
await page.mouse.click(50, 250);
check('a press in a frame is known of outside it', await ours('env.hands()'), { touch: false, pressed: true });

const failed = checks.filter((c) => !c.ok);
console.log(JSON.stringify({ checks: checks.length, failed: failed.map((c) => c.what), errs }));
const ok = !failed.length && !errs.length;
console.log(ok ? 'PASS' : 'FAIL');
await browser.close();
process.exit(ok ? 0 : 1);
