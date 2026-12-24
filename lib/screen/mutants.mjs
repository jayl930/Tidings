/**
 * Do the screen's tests bite? This breaks the screen on purpose, one way
 * at a time (our list, what is on show, the keys, the copies of Gmail's
 * rows, what the engine tells the screen, the app's own decisions, the
 * switch), runs the tests against each breakage (the scenes in lib/screen,
 * lib/app and lib/engine first, then random use against the page in
 * lib/fakepage) and says which ones went unnoticed. Every way listed here
 * is a mistake a first draft made, one the old structure had, or one that
 * would put Gmail's own list or the wrong email in front of the user.
 *
 *   node lib/screen/mutants.mjs          all of them (several minutes)
 *   node lib/screen/mutants.mjs 3 12     only numbers 3 and 12
 *   TIDINGS_BOTH=1 node lib/screen/mutants.mjs   each against all, to see what random use alone finds
 *
 * The mechanics, and what to mind, are in lib/sim/mutate.mjs.
 */
import { mutate } from '../sim/mutate.mjs';

const SEEDS = process.env.TIDINGS_PAGE_SEEDS ?? '60';

/** [what goes wrong, file, [text, its replacement]...] */
const MUTANTS = [
  // ---- what is on show ----
  [
    "Gmail's column comes on show the moment an email is asked for, with whatever Gmail has in it",
    'lib/screen/stage.ts',
    ['    const reading = up !== null && this.trail.has(up);', '    const reading = this.core.view.open !== null;'],
  ],
  [
    "Gmail's column comes on show with whichever email Gmail's reader has, also one the user never went to",
    'lib/screen/stage.ts',
    ['    const reading = up !== null && this.trail.has(up);', '    const reading = up !== null && this.core.view.open !== null;'],
  ],
  [
    'from one email to the next our list flashes up: the email that was up is not left on show',
    'lib/screen/stage.ts',
    ['    const reading = up !== null && this.trail.has(up);', '    const reading = up !== null && up === this.core.view.open;'],
  ],
  [
    'an email read some time before counts as one the user went to on the way',
    'lib/screen/stage.ts',
    ['    if (open === null) this.trail.clear();\n    else this.trail.add(open);', '    if (open !== null) this.trail.add(open);'],
  ],
  [
    'an email that is being left counts as on show: asked for again, it is shown and gone the next moment',
    'lib/engine/gmailPort.ts',
    ["    if (this.job?.type === 'close') return null;\n", ''],
  ],
  [
    'Gmail counts as at rest while it is on its way back to its list',
    'lib/engine/gmailPort.ts',
    ["    return this.job?.type === 'open' || this.job?.type === 'close';", "    return this.job?.type === 'open';"],
  ],
  [
    "what Gmail's reader shows is taken from what was last said of it, not from the page",
    'lib/engine/gmailPort.ts',
    ["    return w.at === 'reader' ? w.id : null;", '    return this.shown;'],
  ],
  [
    'our list stays in front of whatever else Gmail shows: Sent, a search, the settings',
    'lib/screen/stage.ts',
    ["    if (g.broken || !g.atHome()) return 'native';", "    if (g.broken) return 'native';"],
  ],
  [
    "our list stays up while Gmail's page is not as the engine knows it",
    'lib/screen/stage.ts',
    ["    if (g.broken || !g.atHome()) return 'native';", "    if (!g.atHome()) return 'native';"],
  ],
  [
    'an inbox that was emptied shows as an empty card of ours',
    'lib/screen/stage.ts',
    ["    if (!this.frame || !this.core.rows(INBOX).length) return 'native';", "    if (!this.frame) return 'native';"],
  ],
  [
    "Gmail's split layout is not followed: our list takes the whole width, and an email shows without it",
    'lib/screen/stage.ts',
    ["    if (this.split) return reading ? 'read-split' : 'list-split';\n", ''],
  ],
  [
    "our list keeps its first frame when Gmail's layout changes",
    'lib/screen/stage.ts',
    ['    if (this.frame && this.split === isSplit(home)) {', '    if (this.frame) {'],
  ],
  [
    'our list is not put back when Gmail builds its row anew',
    'lib/screen/stage.ts',
    ['      if (this.frame.root.parentNode !== host) host.append(this.frame.root);\n', ''],
  ],
  [
    "Gmail's column is taken out of the page instead of narrowed to nothing: it comes back with wrong heights",
    'lib/engine/column.ts',
    ['{ flex: 0 0 0px !important; width: 0 !important; min-width: 0 !important; max-width: 0 !important;', '{ display: none !important;'],
  ],
  [
    'our list stays beside an email that is read alone',
    'lib/engine/column.ts',
    ["${each(['list', 'list-split', 'read-split'], '#' + HOST_ID)} { display: flex;", "${each(['list', 'list-split', 'read', 'read-split'], '#' + HOST_ID)} { display: flex;"],
  ],
  [
    "Gmail's column never comes into sight by itself when our code does not get going",
    'lib/engine/column.ts',
    ['visibility: hidden; animation: tidings-boot 0s linear 6s forwards;', 'visibility: hidden;'],
  ],
  [
    'our places are not put back in front of Gmail\'s column once Gmail moved them',
    'lib/engine/column.ts',
    ['  if (host.nextElementSibling !== pane || pane.nextElementSibling !== column) {', '  if (!host.parentNode) {'],
  ],
  // ---- our list ----
  [
    'a row Gmail drew anew or worded another way keeps its old copy',
    'lib/screen/list.ts',
    ['      if (!e || e.rev !== rev) {', '      if (!e) {'],
  ],
  [
    "rows stay where they were first put: the list is not in the bundle's order",
    'lib/screen/list.ts',
    ['      body.insertBefore(el, here[at] ?? null);', '      if (!el.parentNode) body.insertBefore(el, here[at] ?? null);'],
  ],
  [
    'rows of conversations that left the bundle stay in the list',
    'lib/screen/list.ts',
    ['    for (const el of here.slice(at)) el.remove();\n', ''],
    ['      e.el.remove();\n      this.entries.delete(id);', '      this.entries.delete(id);'],
  ],
  [
    'the cursor is drawn where it was: a row is only made to say something else when it is read or ticked',
    'lib/screen/list.ts',
    ['      const say = `${f.unread}|${cursor}|${picked}`;', '      const say = `${f.unread}|${picked}`;'],
  ],
  [
    'an email that was read still shows as unread until Gmail draws its own row anew',
    'lib/screen/list.ts',
    ['      const say = `${f.unread}|${cursor}|${picked}`;', '      const say = `${cursor}|${picked}`;'],
  ],
  [
    'a click on the box of a row opens its email',
    'lib/screen/list.ts',
    ["      if (part === 'tick') this.core.pick(id);", "      if (part === 'tick') this.core.open(id);"],
  ],
  [
    'a click on the star or on a button over a row opens its email',
    'lib/screen/list.ts',
    ["      else if (part === 'row') this.core.open(id);", '      else this.core.open(id);'],
  ],
  // ---- the copies ----
  [
    "a copy keeps the conversation's id: Gmail finds two rows for it",
    'lib/engine/copy.ts',
    ["name === 'aria-label' || name === 'aria-checked';", "name === 'aria-label' || name === 'aria-checked' || name === 'data-thread-id';"],
  ],
  [
    "a copy keeps Gmail's ids and its action attributes: a click on it is a click on Gmail's own",
    'lib/engine/copy.ts',
    ["name === 'aria-label' || name === 'aria-checked';", "name === 'aria-label' || name === 'aria-checked' || name === 'id' || name.startsWith('js');"],
  ],
  [
    "the frame takes the sizes Gmail's script wrote on its own list",
    'lib/engine/copy.ts',
    ["      copy.style.cssText = 'flex:1 1 auto;min-height:0;min-width:0;height:auto;overflow-y:auto;';", "      copy.style.cssText = el.style.cssText;"],
  ],
  [
    "the frame is not made after Gmail's split list",
    'lib/engine/copy.ts',
    ['    copy.className = el.className;', "    copy.className = el.className.replace('Nm', 'S2').replace('Zs', 'UI');"],
  ],
  [
    'a row that was read keeps its unread look next to the read one',
    'lib/engine/copy.ts',
    ["  row.toggle('zE', f.unread);", "  if (f.unread) row.add('zE');"],
  ],
  [
    'the cursor leaves its mark on every row it was on',
    'lib/engine/copy.ts',
    ["  row.toggle('btb', m.cursor);", "  if (m.cursor) row.add('btb');"],
  ],
  [
    'a tick is drawn on the row and not in its box',
    'lib/engine/copy.ts',
    ["  box?.classList.toggle('T-Jo-Jp', m.picked);\n  box?.setAttribute('aria-checked', String(m.picked));\n", ''],
  ],
  [
    'a click anywhere in a row counts as a click on its box',
    'lib/engine/copy.ts',
    ["  if (target.closest('td.oZ-x3')) return 'tick';", "  if (target.closest('td')) return 'tick';"],
  ],
  // ---- the keys ----
  [
    "keys Gmail's own list acts on reach it while it is out of sight (e, #, x)",
    'lib/screen/keys.ts',
    ["      if (key === 'Enter' || key === 'o' || key === 'ArrowRight') core.open();\n      return forList(key);", "      if (key === 'Enter' || key === 'o' || key === 'ArrowRight') return core.open(), true;\n      return false;"],
  ],
  [
    'while an email is coming up, Gmail gets the keys: they act on whatever it has on show',
    'lib/screen/keys.ts',
    ['    return !reading && forList(key);', '    return false;'],
  ],
  [
    "with the email up, the keys that are Gmail's for it are swallowed",
    'lib/screen/keys.ts',
    ['    return !reading && forList(key);', '    return forList(key);'],
  ],
  [
    'the arrows go to the next email while one is read alone: the email cannot be scrolled',
    'lib/screen/keys.ts',
    ["    const arrows = m !== 'reading' && m !== 'changing';", '    const arrows = true;'],
  ],
  [
    'on the way from one email to the next the arrows move the cursor of a list that is not on show',
    'lib/screen/keys.ts',
    ["    const arrows = m !== 'reading' && m !== 'changing';", "    const arrows = m !== 'reading';"],
  ],
  [
    'with our list beside the email the arrows stop moving while the next email is coming up',
    'lib/app/app.ts',
    ["return s === 'read' ? 'changing' : 'coming';", "return 'changing';"],
  ],
  [
    "Gmail's keys get through while Gmail is on its way to another email: they would act on one or the other",
    'lib/app/app.ts',
    ['    if (engine.moving || engine.showing() !== core.view.open) return', '    if (engine.showing() !== core.view.open) return'],
  ],
  [
    "Gmail's keys get through while its reader has another email in it than the one being read",
    'lib/app/app.ts',
    ['    if (engine.moving || engine.showing() !== core.view.open) return', '    if (engine.moving) return'],
  ],
  [
    'keys are taken while something is being typed',
    'lib/screen/keys.ts',
    ['e.isComposing || elsewhere(doc, e)) return;', 'e.isComposing) return;'],
  ],
  [
    'keys held with Ctrl are taken',
    'lib/screen/keys.ts',
    ["    if (m === 'off' || e.ctrlKey || e.metaKey", "    if (m === 'off' || e.metaKey"],
  ],
  [
    "keys are taken while Gmail's own view is on show",
    'lib/screen/keys.ts',
    ["    if (m === 'off' || e.ctrlKey", '    if (e.ctrlKey'],
  ],
  [
    'a key is not known by its place while another language is typed',
    'lib/screen/keys.ts',
    ["  return letter && !/[!-~]/.test(e.key) ? letter[1]!.toLowerCase() : e.key;", '  return e.key;'],
  ],
  [
    'search, compose and help cannot be reached from our list',
    'lib/screen/keys.ts',
    ["const KEEP = new Set(['/', 'c', '?', ' ']);", 'const KEEP = new Set<string>();'],
  ],
  [
    'keys that have nothing to do with a list (Tab, F5) are swallowed',
    'lib/screen/keys.ts',
    ['const forList = (key: string): boolean => (key.length === 1 ? !KEEP.has(key) : NAMED.has(key));', 'const forList = (key: string): boolean => !KEEP.has(key);'],
  ],
  [
    "a key that was taken going down reaches Gmail going up",
    'lib/screen/keys.ts',
    ['    if (!held.has(e.code)) return;', "    if (!held.has(e.code) || e.type === 'keyup') return;"],
  ],
  [
    'u, Esc and the left arrow do not close the email',
    'lib/screen/keys.ts',
    ["    if (key === 'Escape' || key === 'u' || key === 'ArrowLeft') return core.close(), true;", "    if (key === 'Escape' || key === 'u' || key === 'ArrowLeft') return true;"],
  ],
  // ---- the wiring ----
  [
    "the screen does not go by Gmail's address: coming back to the inbox, our list waits for Gmail's own",
    'lib/app/app.ts',
    ['  const stops = [core.watch(redraw), installKeys(doc, core, keyMode), env.onHash(update)];', '  const stops = [core.watch(redraw), installKeys(doc, core, keyMode)];'],
  ],
  [
    'the screen is not drawn again when the core changed',
    'lib/app/app.ts',
    ['  const stops = [core.watch(redraw), installKeys(doc, core, keyMode), env.onHash(update)];', '  const stops = [installKeys(doc, core, keyMode), env.onHash(update)];'],
  ],
  [
    "the screen is not told what Gmail's page became when the engine had nothing to say of it",
    'lib/app/app.ts',
    ['  engine.onLook = redraw;\n', ''],
  ],
  [
    'our list is only drawn again when the core changed: a row Gmail worded another way keeps its old copy',
    'lib/app/app.ts',
    ['  engine.onLook = redraw;\n', '  engine.onLook = update;\n'],
  ],
  [
    'our list is not drawn into the frame that was made anew',
    'lib/app/app.ts',
    ['      list.into(frame.body);\n      stale = true;', '      list.into(frame.body);'],
  ],
  [
    'the screen is never drawn again once a word of the engine failed whoever heard it',
    'lib/app/app.ts',
    ['      try {\n        fn();\n      } finally {\n        if (!--held && owed) {\n          owed = false;\n          update();\n        }\n      }', '      fn();\n      if (!--held && owed) {\n        owed = false;\n        update();\n      }'],
  ],
  [
    'what a word of the engine changed is not drawn',
    'lib/app/app.ts',
    ['        if (!--held && owed) {\n          owed = false;\n          update();\n        }', '        held--;\n        owed = false;'],
  ],
  [
    'the keys go by what was on show when the screen was last drawn',
    'lib/app/app.ts',
    ["    if (s === 'list' || s === 'list-split') return core.view.open === null ? 'list' : 'coming';", "    if (s === 'list' || s === 'list-split') return 'list';"],
  ],
  [
    'the whole inbox is not read at the start: only what Gmail has on its first page is in our list',
    'lib/app/app.ts',
    ['  runner.refresh();\n', ''],
  ],
  [
    "Gmail's Refresh is pressed for every sign, however soon after the last time",
    'lib/app/app.ts',
    ['    if (cool) {\n      wanted = true;\n      return;\n    }\n', ''],
  ],
  [
    'a sign that came too soon after the last time is forgotten',
    'lib/app/app.ts',
    ['      if (!wanted) return;\n      wanted = false;\n      freshen();', '      wanted = false;'],
  ],
  [
    "the number of unread mail in the tab's title is not watched",
    'lib/app/app.ts',
    ['  const stops = [outside.onWake(woken), ...(title ? [env.watch(title, retitled)] : [])];', '  const stops = [outside.onWake(woken)];'],
  ],
  [
    'every change of the title counts as a sign, not only its number',
    'lib/app/app.ts',
    ['    if (now === unread) return;\n', ''],
  ],
  [
    'the inbox is brought up to date while nobody looks at the tab',
    'lib/app/app.ts',
    ['      if (outside.visible()) woken();', '      woken();'],
  ],
  [
    'the inbox is brought up to date once after a while, and then never again',
    'lib/app/app.ts',
    ['      if (outside.visible()) woken();\n      every();', '      if (outside.visible()) woken();'],
  ],
  [
    'the number of unread mail is read from any brackets in the title',
    'lib/app/app.ts',
    ['/\\(([\\d.,\\s]+)\\)/.exec(title)', '/\\(([^)]+)\\)/.exec(title)'],
  ],
  // ---- what the engine tells the screen ----
  [
    'a row that only words itself another way (its preview, its date) keeps its number: the copy goes stale',
    'lib/engine/gmailPort.ts',
    [' || this.words.get(r.id) !== words) this.revs.set', ') this.revs.set'],
  ],
  [
    "a row that is another row of Gmail's keeps its number",
    'lib/engine/gmailPort.ts',
    ['      if (!old || old.el !== r.el || !same(old.facts, r.facts)', '      if (!old || !same(old.facts, r.facts)'],
  ],
  [
    "our screen gives way the moment Gmail's address changes, with Gmail's own list of the inbox still on show",
    'lib/engine/gmailPort.ts',
    ["    return !!view && isList(view) && pageOf(this.born.get(view) ?? '') !== null;", '    return false;'],
  ],
  [
    'any list Gmail has on show counts as the inbox: our list stays in front of Sent',
    'lib/engine/gmailPort.ts',
    ["    return !!view && isList(view) && pageOf(this.born.get(view) ?? '') !== null;", '    return !!view && isList(view);'],
  ],
  [
    'an email on show counts as the inbox on the way out: our list flashes up between the email and the next view',
    'lib/engine/gmailPort.ts',
    ["    return !!view && isList(view) && pageOf(this.born.get(view) ?? '') !== null;", '    return !!view && this.born.get(view)?.startsWith(\'inbox\') === true;'],
  ],
  [
    'the screen is not told when Gmail has another view on show',
    'lib/engine/gmailPort.ts',
    ['    if (view !== this.front || sight !== this.sight) {', '    if (sight !== this.sight) {'],
  ],
  [
    "the screen is not told when Gmail's reader comes to show another email in the view it had up",
    'lib/engine/gmailPort.ts',
    ['    if (view !== this.front || sight !== this.sight) {', '    if (view !== this.front) {'],
  ],
  [
    "the screen is not told when Gmail's list was read anew",
    'lib/engine/gmailPort.ts',
    ['    this.dirty = false;\n    this.looked = true;', '    this.dirty = false;'],
  ],
  [
    'the screen is told before the core was: it draws what the core does not know yet',
    'lib/engine/gmailPort.ts',
    ['        while (this.on && this.out.length) this.emit(this.out.shift()!);\n        if (this.looked && this.on) {\n          this.looked = false;\n          this.onLook?.();\n        }', '        if (this.looked && this.on) {\n          this.looked = false;\n          this.onLook?.();\n        }\n        while (this.on && this.out.length) this.emit(this.out.shift()!);'],
  ],
  // ---- the switch ----
  [
    'a tab that was switched off runs the new structure when the browser is switched on',
    'lib/app/flag.ts',
    ["  if (here === '0') return false;\n", ''],
  ],
  [
    'the new structure is on unless it was switched off',
    'lib/app/flag.ts',
    ["  return read(local) === '1';", "  return read(local) !== '0';"],
  ],
  [
    'a storage that cannot be reached stops everything',
    'lib/app/flag.ts',
    ['  try {\n    return store()?.getItem(V2_KEY) ?? null;\n  } catch {\n    // Storage is blocked in this tab.\n    return null;\n  }', '  return store()?.getItem(V2_KEY) ?? null;'],
  ],
  // ---- in Gmail's tab ----
  [
    "the first moment of a switched tab leaves Gmail's column in sight: Gmail's own list shows before ours",
    'lib/app/boot.ts',
    ["  setStage(doc, 'boot');\n", ''],
  ],
  [
    'the first moment of a switched tab brings no style sheet: nothing goes by the stage until the app is up',
    'lib/app/boot.ts',
    ['  installStage(doc);\n', ''],
  ],
  [
    'the tab going out of sight wakes the app, as its coming back does',
    'lib/app/outside.ts',
    ['        if (visible()) fn();', '        fn();'],
  ],
  [
    'the tab being turned to does not wake the app',
    'lib/app/outside.ts',
    ["      win.addEventListener('focus', heard);\n", ''],
  ],
  [
    'the network coming back does not wake the app',
    'lib/app/outside.ts',
    ["      win.addEventListener('online', heard);\n", ''],
  ],
  [
    'the app goes on being woken after it was stopped',
    'lib/app/outside.ts',
    ["        doc.removeEventListener('visibilitychange', turned);\n", ''],
  ],
  [
    'the tab is always taken to be on show: Gmail is asked for news in a tab nobody looks at',
    'lib/app/outside.ts',
    ["  const visible = (): boolean => doc.visibilityState === 'visible';", '  const visible = (): boolean => true;'],
  ],
];

mutate(
  MUTANTS,
  [
    ['lib/screen', {}],
    ['lib/app', {}],
    ['lib/engine', {}],
    ['lib/fakepage', { TIDINGS_PAGE_SEEDS: SEEDS }],
  ],
  !!process.env.TIDINGS_BOTH,
);
