/**
 * Do the screen's tests bite? This breaks the screen on purpose, one way
 * at a time (our list, what is on show, the keys, the copies of Gmail's
 * rows, what the engine tells the screen, the app's own decisions, the
 * switch, the panel of bundles and the header), runs the tests against
 * each breakage (the widgets' own tests and the scenes in lib/screen,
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
    ["    if (!this.frame || !some) return 'native';", "    if (!this.frame) return 'native';"],
  ],
  [
    "Gmail's split layout is not followed: our list takes the whole width, and an email shows without it",
    'lib/screen/stage.ts',
    ["    if (!this.split) return reading ? 'read' : 'list';", "    return reading ? 'read' : 'list';"],
  ],
  [
    'an empty pane stands beside our list although the user set it not to',
    'lib/screen/stage.ts',
    ["    return this.between || !this.look.hidePane() ? 'list-split' : 'list';", "    return 'list-split';"],
  ],
  [
    'our list takes the whole width although the user keeps the empty pane beside it',
    'lib/screen/stage.ts',
    ["    return this.between || !this.look.hidePane() ? 'list-split' : 'list';", "    return this.between ? 'list-split' : 'list';"],
  ],
  [
    "our list is laid out before the user's own layout is known: one layout shows first, and then the other",
    'lib/screen/stage.ts',
    ['    if (!places || !home || !this.look.known()) {', '    if (!places || !home) {'],
  ],
  [
    "the shares of the width are taken once: Gmail's divider is not followed",
    'lib/screen/stage.ts',
    ['    if (!split || shares === this.shares) return;', '    if (!split || this.shares) return;'],
  ],
  [
    'the rows are the narrow ones whenever Gmail is in its split layout, also when our list has the whole width',
    'lib/screen/stage.ts',
    ["    const narrow = mode !== 'list';", '    const narrow = this.split;'],
  ],
  [
    'the rows stay on one line beside an email, where there is no room for that',
    'lib/screen/stage.ts',
    ["    const narrow = mode !== 'list';", '    const narrow = false;'],
  ],
  [
    'the row the user is on jumps away when the rows change their shape',
    'lib/screen/stage.ts',
    ['    const at = row && seen && turned ? placeOf(frame, row) : null;', '    const at = null;'],
  ],
  [
    'the email the user went on to is out of sight when our list comes back',
    'lib/screen/stage.ts',
    ['    else if (!seen) reveal(frame, row);\n', ''],
  ],
  [
    'the rows are given another shape while our list is not on show: back on it, the list is scrolled to somewhere else',
    'lib/screen/stage.ts',
    ['    if (!frame || !ours(mode)) {', '    if (!frame) {'],
    ['    const at = row && seen && turned ? placeOf(frame, row) : null;', '    const at = row && turned ? placeOf(frame, row) : null;'],
    ["    const narrow = mode !== 'list';", "    const narrow = mode === 'list-split' || mode === 'read-split';"],
  ],
  [
    "our list keeps its first frame when Gmail's layout changes",
    'lib/screen/stage.ts',
    ['    if (this.frame && this.split === isSplit(home)) return;', '    if (this.frame) return;'],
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
    ["    if (row.every((el, i) => (i + 1 < row.length ? el.nextElementSibling === row[i + 1] : !!el.nextElementSibling?.matches(COLUMN)))) return places;", "    if (places.host.parentNode) return places;"],
  ],
  [
    "our list makes Gmail's row as high as all its rows: the page grows past the window and can be scrolled away",
    'lib/engine/column.ts',
    ['align-self: stretch; contain: size; margin: 0 0 16px 0;', 'align-self: stretch; margin: 0 0 16px 0;'],
  ],
  [
    "Gmail's column stands 16px too far left whenever it is on show with no panel beside it: its own margin went when our elements came to stand before it",
    'lib/engine/column.ts',
    ["${each(['boot', 'native', 'read'], COLUMN).replace(/html\\[/g, `html:not([${PANEL}])[`)} { margin-left: 16px; }\n", ''],
  ],
  [
    'our list has a share of the width of its own, wherever the user left Gmail\'s divider',
    'lib/engine/column.ts',
    ['{ flex: var(--tidings-list-grow, 40) 0 0px; min-width: 360px;', '{ flex: 0 0 40%; min-width: 360px;'],
  ],
  [
    "beside our list Gmail's column takes what is left, not the share of the pane: the email does not stand where the split layout has it",
    'lib/engine/column.ts',
    ['{ flex: var(--tidings-pane-grow, 60) 0 0px !important; min-width: 344px !important; margin-left: 0 !important; }', '{ flex: 1 1 auto !important; margin-left: 0 !important; }'],
  ],
  [
    'no divider stands between our list and the email beside it',
    'lib/engine/column.ts',
    ["${each(['list-split', 'read-split'], '#' + DIVIDE_ID)} { display: block;", "${each(['list-split'], '#' + DIVIDE_ID)} { display: block;"],
  ],
  [
    "how Gmail shares the width is looked for as a width written on its list: there is none, it is a ratio",
    'lib/engine/column.ts',
    ["?.style.flexGrow || 0);", "?.style.width.replace('px', '') || 0);"],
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
    ['      const say = `${f.unread}|${f.starred}|${cursor}|${picked}|', '      const say = `${f.unread}|${f.starred}|${picked}|'],
  ],
  [
    'an email that was read still shows as unread until Gmail draws its own row anew',
    'lib/screen/list.ts',
    ['      const say = `${f.unread}|${f.starred}|${cursor}|${picked}|', '      const say = `${f.starred}|${cursor}|${picked}|'],
  ],
  [
    "the cursor's row is brought into sight by whatever scrolls, the page itself included",
    'lib/screen/list.ts',
    ['      if (row) reveal(frame, row, true);', "      row?.scrollIntoView?.({ block: 'nearest' });"],
  ],
  [
    'a click on the box of a row opens its email',
    'lib/screen/list.ts',
    ["      if (part === 'tick') this.core.pick(id);", "      if (part === 'tick') this.core.open(id);"],
  ],
  [
    'a click on the star or on a button over a row opens its email',
    'lib/screen/list.ts',
    ['      else this.core.open(id);', "      if (part !== 'tick') this.core.open(id);"],
  ],
  // ---- the copies ----
  [
    "a copy keeps the conversation's id: Gmail finds two rows for it",
    'lib/engine/bare.ts',
    ["name === 'aria-label' || name === 'aria-checked';", "name === 'aria-label' || name === 'aria-checked' || name === 'data-thread-id';"],
  ],
  [
    "a copy keeps Gmail's ids and its action attributes: a click on it is a click on Gmail's own",
    'lib/engine/bare.ts',
    ["name === 'aria-label' || name === 'aria-checked';", "name === 'aria-label' || name === 'aria-checked' || name === 'id' || name.startsWith('js');"],
  ],
  [
    "the frame takes the sizes Gmail's script wrote on its own list",
    'lib/engine/copy.ts',
    ["      copy.style.cssText = 'flex:1 1 auto;min-height:0;min-width:0;height:auto;overflow-y:auto;';", "      copy.style.cssText = el.style.cssText;"],
  ],
  [
    "the rows of our list are narrow or not as Gmail's own list happened to be at the moment of the copy",
    'lib/engine/copy.ts',
    ['  narrower?.classList.remove(NARROW);\n', ''],
  ],
  [
    'a row is brought into sight by more than it takes: it is put at the top of our list each time',
    'lib/engine/copy.ts',
    ['  else if (at.bottom > bottom) frame.scroller.scrollTop += Math.min(at.bottom - bottom, at.top - box.top);', '  else if (at.bottom > bottom) frame.scroller.scrollTop += at.top - box.top;'],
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
    "in an unread conversation every sender's name is in bold, also the ones whose mail was read",
    'lib/engine/copy.ts',
    ['    const bold = f.unread && (was?.unread ? (was.bold[i] ?? true) : true);', '    const bold = f.unread;'],
  ],
  [
    'a conversation that we say is unread, not Gmail, has no name in bold: the names are as on the read row the copy was made of',
    'lib/engine/copy.ts',
    ['    const bold = f.unread && (was?.unread ? (was.bold[i] ?? true) : true);', '    const bold = f.unread && (was?.bold[i] ?? true);'],
  ],
  [
    "the names go by what our own copy says after we changed it, not by what Gmail's row said",
    'lib/engine/copy.ts',
    ['  const was = said.get(copy);\n', "  const was = { ...said.get(copy)!, unread: copy.classList.contains('zE'), bold: [...copy.querySelectorAll(NAMES)].map((s) => s.classList.contains('zF')) };\n"],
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
  // ---- which rows are drawn ----
  [
    'the height of a row is never read: every row of the list is drawn, and a key costs the whole list',
    'lib/screen/list.ts',
    ['    if (!isSized(frame)) sizeRows(frame);\n', ''],
  ],
  [
    'the height of a row is read at every key: the whole list is laid out each time',
    'lib/screen/list.ts',
    ['    if (!isSized(frame)) sizeRows(frame);', '    sizeRows(frame);'],
  ],
  [
    'rows that come into sight when rows above them leave are drawn a frame late: nothing says that they stand in sight',
    'lib/screen/list.ts',
    ['    // Other rows may stand in sight now than before: they are drawn in this step, not a frame late.\n    drawNear(frame);\n', ''],
  ],
  [
    'the rows out of sight are counted by the height a row had before the rows changed their shape',
    'lib/screen/stage.ts',
    ['    if (turned) sizeRows(frame);\n', ''],
  ],
  [
    'a row that is brought into sight is drawn a frame late',
    'lib/engine/copy.ts',
    ['  else if (at.bottom > bottom) frame.scroller.scrollTop += Math.min(at.bottom - bottom, at.top - box.top);\n  drawNear(frame);\n', '  else if (at.bottom > bottom) frame.scroller.scrollTop += Math.min(at.bottom - bottom, at.top - box.top);\n'],
  ],
  [
    'the rows in sight are counted from the top of the list, wherever it is scrolled to',
    'lib/engine/copy.ts',
    ['  const above = frame.scroller.getBoundingClientRect().top - first.top + glideOf(rows[0]!) + tops[0]!;', '  const above = 0;'],
  ],
  [
    'the rows at the bottom of the part in sight are not drawn: the last row in sight is taken for the first',
    'lib/engine/copy.ts',
    ['  const to = tops.filter((top) => top < above + sight).length + AROUND;', '  const to = tops.filter((top) => top < above).length + AROUND;'],
  ],
  [
    'a row said to be drawn keeps the word when it is far out of sight: in time every row is drawn again',
    'lib/engine/copy.ts',
    ['rows[i]!.toggleAttribute(NEAR, (i >= from && i < to) || rows[i]!.hasAttribute(GLIDES));', "if ((i >= from && i < to) || rows[i]!.hasAttribute(GLIDES)) rows[i]!.setAttribute(NEAR, '');"],
  ],
  [
    'the height of a row is read while the rows out of sight are counted, not drawn: they tell the height they remember',
    'lib/engine/copy.ts',
    ['  const root = frame.root;\n  root.classList.remove(SIZED);\n', '  const root = frame.root;\n'],
  ],
  [
    'an undrawn row is counted as high as a whole row, with its padding once more on top',
    'lib/engine/copy.ts',
    [' - px(s.paddingTop) - px(s.paddingBottom) - px(s.borderTopWidth) - px(s.borderBottomWidth);', ';'],
  ],
  [
    'the rows are counted by a height read while our list was not on show',
    'lib/engine/copy.ts',
    ['  if (!row || !view || !(high > 0)) return;', '  if (!row || !view) return;'],
  ],
  [
    'a row said to be drawn is left undrawn all the same',
    'lib/engine/look.ts',
    ['${L} .${SIZED} tr.zA:not([${NEAR}]) {', '${L} .${SIZED} tr.zA {'],
  ],
  [
    "a row is told Gmail's guess of its height while every row is drawn: it goes on remembering the height of a shape it no longer has",
    'lib/engine/look.ts',
    ['content-visibility: visible !important; contain-intrinsic-height: none !important;', 'content-visibility: visible !important;'],
  ],
  // ---- the keys ----
  [
    "keys Gmail's own list acts on reach it while it is out of sight (e, #, x)",
    'lib/screen/keyTable.ts',
    ['(!GMAILS.includes(mode) && forList(key))', "(mode !== 'list' && !GMAILS.includes(mode) && forList(key))"],
  ],
  [
    'while an email is coming up, Gmail gets the keys: they act on whatever it has on show',
    'lib/screen/keyTable.ts',
    ['(!GMAILS.includes(mode) && forList(key))', "((mode === 'list' || mode === 'panel') && forList(key))"],
  ],
  [
    "with the email up, the keys that are Gmail's for it are swallowed",
    'lib/screen/keyTable.ts',
    ['(!GMAILS.includes(mode) && forList(key))', 'forList(key)'],
  ],
  [
    'the arrows go to the next email while one is read alone: the email cannot be scrolled',
    'lib/screen/keyTable.ts',
    ["{ keys: ['ArrowDown'], in: ROWS,", "{ keys: ['ArrowDown'], in: MAIL,"],
  ],
  [
    'on the way from one email to the next the arrows move the cursor of a list that is not on show',
    'lib/screen/keyTable.ts',
    ["{ keys: ['ArrowDown'], in: ROWS,", "{ keys: ['ArrowDown'], in: ['changing', ...ROWS],"],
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
    'lib/screen/keyTable.ts',
    ["const KEEP = new Set(['/', 'c', 'd', '?', ' ']);", 'const KEEP = new Set<string>();'],
  ],
  [
    'keys that have nothing to do with a list (Tab, F5) are swallowed',
    'lib/screen/keyTable.ts',
    ['const forList = (key: string): boolean => (key.length === 1 ? !KEEP.has(key) : NAMED.has(key));', 'const forList = (key: string): boolean => !KEEP.has(key);'],
  ],
  [
    "a key that was taken going down reaches Gmail going up",
    'lib/screen/keys.ts',
    ['    if (!held.has(e.code)) return;', "    if (!held.has(e.code) || e.type === 'keyup') return;"],
  ],
  [
    'u, Esc and the left arrow do not close the email',
    'lib/screen/keyTable.ts',
    ["{ keys: ['u'], in: [...EMAIL, 'guest'], repeat: true, what: 'closes the email', does: (h) => h.core.close() }", "{ keys: ['u'], in: [...EMAIL, 'guest'], repeat: true, what: 'closes the email', does: () => {} }"],
    ["{ keys: ['Escape', 'ArrowLeft'], in: [...EMAIL, 'guest'], shift: 'any', repeat: true, what: 'closes the email', does: (h) => h.core.close() }", "{ keys: ['Escape', 'ArrowLeft'], in: [...EMAIL, 'guest'], shift: 'any', repeat: true, what: 'closes the email', does: () => {} }"],
  ],
  // ---- the keys that change mail ----
  [
    'e is not ours: in our list it does nothing, and with an email up it is left to Gmail, which archives without the core knowing',
    'lib/screen/keyTable.ts',
    ["{ keys: ['e'], in: MAIL,", "{ keys: ['e'], in: [],"],
  ],
  [
    'e archives with the keys in the panel, where it is about bundles',
    'lib/screen/keyTable.ts',
    ["{ keys: ['e'], in: MAIL,", "{ keys: ['e'], in: ['panel', ...MAIL],"],
  ],
  [
    'a key held down changes row after row',
    'lib/screen/keys.ts',
    ["      if (!again || entry.repeat) did.set(", "      did.set("],
  ],
  [
    'the screen is not told that a key is held down',
    'lib/screen/keys.ts',
    ['e.shiftKey, e.repeat)', 'e.shiftKey, false)'],
  ],
  [
    'with an email up alone the next one comes up after e, where the list was to be back',
    'lib/screen/keyTable.ts',
    ["h.beside() ? 'next' : 'list'", "'next'"],
  ],
  [
    'with our list beside the email the reading is over after e, where the next email was to come up',
    'lib/screen/keyTable.ts',
    ["h.beside() ? 'next' : 'list'", "'list'"],
  ],
  [
    'the keys are not told that our list stands beside the email',
    'lib/app/app.ts',
    ['    beside: () => stage.sideBySide,', '    beside: () => false,'],
  ],
  [
    'a letter with Shift is taken for the letter: Shift+U closes the email, Shift+J moves the cursor, and nothing is marked',
    'lib/screen/keys.ts',
    ['keyOf(e), e.shiftKey,', 'keyOf(e), false,'],
  ],
  [
    'Shift+I marks as unread and Shift+U as read',
    'lib/screen/keyTable.ts',
    ["'marks as read', does: (h) => change(h, { type: 'read', on: true })", "'marks as read', does: (h) => change(h, { type: 'read', on: false })"],
    ["'marks as unread', does: (h) => change(h, { type: 'read', on: false })", "'marks as unread', does: (h) => change(h, { type: 'read', on: true })"],
  ],
  [
    'Shift+I and Shift+U change mail with the keys in the panel',
    'lib/screen/keyTable.ts',
    ["{ keys: ['i'], in: MAIL,", "{ keys: ['i'], in: ['panel', ...MAIL],"],
    ["{ keys: ['u'], in: MAIL,", "{ keys: ['u'], in: ['panel', ...MAIL],"],
  ],
  [
    "a letter with Shift that Gmail's list would act on reaches Gmail from our list",
    'lib/screen/keys.ts',
    ["    return stops(m, key);", "    return !shift && stops(m, key);"],
  ],
  [
    "with an email up a letter with Shift that is Gmail's for it is swallowed (a reply in a new window)",
    'lib/screen/keys.ts',
    ["    return stops(m, key);", "    return shift || stops(m, key);"],
  ],
  [
    'z does nothing',
    'lib/screen/keyTable.ts',
    ["does: (h) => h.core.undo() !== null", "does: () => false"],
  ],
  [
    'z held down takes back change after change',
    'lib/screen/keyTable.ts',
    ["{ keys: ['z'], in: ['panel', ...MAIL], what:", "{ keys: ['z'], in: ['panel', ...MAIL], repeat: true, what:"],
  ],
  [
    "with an email up z is swallowed when there is nothing of ours to take back: Gmail's own Undo cannot be reached by its key",
    'lib/screen/keyTable.ts',
    ["does: (h) => h.core.undo() !== null", "does: (h) => void h.core.undo()"],
  ],
  // ---- ticked rows ----
  [
    'x does nothing',
    'lib/screen/keyTable.ts',
    ["  if (id !== null) h.core.pick(id);\n", ""],
  ],
  [
    'x held down ticks and unticks for as long as it is held',
    'lib/screen/keyTable.ts',
    ["{ keys: ['x'], in: ROWS, what:", "{ keys: ['x'], in: ROWS, repeat: true, what:"],
  ],
  [
    'x ticks a row nobody sees: with an email up alone, or on the way from one to the next',
    'lib/screen/keyTable.ts',
    ["{ keys: ['x'], in: ROWS, what:", "{ keys: ['x'], in: MAIL, what:"],
    ["{ keys: ['x'], in: ['panel', 'changing', 'reading'], what: 'nothing", "{ keys: ['x'], in: ['panel'], what: 'nothing"],
  ],
  [
    'x takes the keys from the panel and ticks a row',
    'lib/screen/keyTable.ts',
    ["{ keys: ['x'], in: ROWS, what:", "{ keys: ['x'], in: ['panel', ...ROWS], what:"],
    ["{ keys: ['x'], in: ['panel', 'changing', 'reading'], what: 'nothing", "{ keys: ['x'], in: ['changing', 'reading'], what: 'nothing"],
  ],
  [
    'x ticks nothing beside an email that is up',
    'lib/screen/keyTable.ts',
    ["{ keys: ['x'], in: ROWS, what:", "{ keys: ['x'], in: ['list', 'coming'], what:"],
    ["{ keys: ['x'], in: ['panel', 'changing', 'reading'], what: 'nothing", "{ keys: ['x'], in: ['panel', 'changing', 'reading', 'reading-split'], what: 'nothing"],
  ],
  [
    'x ticks nothing while an email is coming up',
    'lib/screen/keyTable.ts',
    ["{ keys: ['x'], in: ROWS, what:", "{ keys: ['x'], in: ['list', 'reading-split'], what:"],
    ["{ keys: ['x'], in: ['panel', 'changing', 'reading'], what: 'nothing", "{ keys: ['x'], in: ['panel', 'changing', 'reading', 'coming'], what: 'nothing"],
  ],
  [
    'with an email up alone x reaches Gmail',
    'lib/screen/keyTable.ts',
    ["{ keys: ['x'], in: ['panel', 'changing', 'reading'], what: 'nothing", "{ keys: ['x'], in: ['panel', 'changing'], what: 'nothing"],
  ],
  [
    'Esc in the list takes the ticks off',
    'lib/screen/keyTable.ts',
    ["  { keys: ['o'], in: ['list'],", "  { keys: ['Escape'], in: ['list'], what: '', does: (h) => h.core.unpick() },\n  { keys: ['o'], in: ['list'],"],
  ],
  [
    "an email is opened and the ticks stay: e then archives other rows than the email",
    "lib/core/core.ts",
    ["      this.view.open = id;\n      this.view.guest = null;\n      this.view.picked = [];\n", "      this.view.open = id;\n      this.view.guest = null;\n"],
  ],
  [
    "going on to the next email takes the ticks off",
    "lib/core/core.ts",
    ["      if (v.open !== null) v.open = v.cursor;\n", "      if (v.open !== null) Object.assign(v, { open: v.cursor, picked: [] });\n"],
  ],
  // ---- between two emails ----
  [
    'between two emails our list takes the whole width for a moment, and the panel unfolds: rows on one line, then narrow again',
    'lib/screen/stage.ts',
    ['    this.between = open !== null && was;', '    this.between = false;'],
  ],
  [
    'our list keeps its place between two emails for one look only',
    'lib/screen/stage.ts',
    ["    const was = stood === 'read-split' || (stood === 'list-split' && this.between);", "    const was = stood === 'read-split';"],
  ],
  [
    'the empty pane stays beside our list after the email was closed',
    'lib/screen/stage.ts',
    ['    this.between = open !== null && was;', '    this.between = was;'],
  ],
  [
    'our list makes room for an email the moment it is asked for, before it ever stood beside one',
    'lib/screen/stage.ts',
    ['    this.between = open !== null && was;', '    this.between = open !== null;'],
  ],
  [
    "an empty pane that the user keeps beside the list counts as the place between two emails: the panel folds the moment an email is asked for",
    'lib/screen/stage.ts',
    ["    const was = stood === 'read-split' || (stood === 'list-split' && this.between);", "    const was = stood === 'read-split' || stood === 'list-split';"],
  ],
  [
    "the place between two emails is kept for a view of Gmail's own: the panel stays folded there",
    'lib/screen/stage.ts',
    ['    this.between = false;\n', ''],
  ],
  [
    'the panel unfolds between two emails and folds again when the next one is up',
    'lib/screen/stage.ts',
    ["(mode === 'read-split' || this.between)", "mode === 'read-split'"],
  ],
  // ---- the wiring ----
  [
    "the screen does not go by Gmail's address: coming back to the inbox, our list waits for Gmail's own",
    'lib/app/app.ts',
    ['() => setup.prefs().keysOff), env.onHash(update)];', '() => setup.prefs().keysOff)];'],
  ],
  [
    'the screen is not drawn again when the core changed',
    'lib/app/app.ts',
    ['  const stops = [core.watch(redraw), installKeys(', '  const stops = [installKeys('],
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
    ['      list.into(frame);\n      stale = true;', '      list.into(frame);'],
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
    ["    if (s === 'list' || s === 'list-split') return core.view.open !== null ? 'coming' : core.view.zone === 'panel' ? 'panel' : 'list';", "    if (s === 'list' || s === 'list-split') return core.view.zone === 'panel' ? 'panel' : 'list';"],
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
    ['  const stops = [outside.onWake(woken), env.watch(doc.head ?? doc.documentElement, retitled)];', '  const stops = [outside.onWake(woken)];'],
  ],
  [
    "the tab's title is looked for once, at the start: Gmail has not written one yet then",
    'lib/app/app.ts',
    ['  const stops = [outside.onWake(woken), env.watch(doc.head ?? doc.documentElement, retitled)];', "  const titleEl = doc.querySelector('title');\n  const stops = [outside.onWake(woken), ...(titleEl ? [env.watch(titleEl, retitled)] : [])];"],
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
  // ---- what the user set ----
  [
    'the layout the user set is read once: a change on the options page is not followed',
    'lib/app/item.ts',
    ['this.kept.watch(key, take)', "this.kept.watch(key, key === 'sync:prefs' ? () => {} : take)"],
  ],
  [
    'a layout that was read late overwrites a change that came in meanwhile',
    'lib/app/item.ts',
    ['    this.kept.read(key, (v) => !got && take(v));', '    this.kept.read(key, take);'],
  ],
  [
    'the bundle settings are read once: a change on the options page is not followed',
    'lib/app/item.ts',
    ['this.kept.watch(key, take)', "this.kept.watch(key, key === 'sync:prefs' ? take : () => {})"],
  ],
  [
    "the bundle settings are kept under one name for every account: one account's bundles show in another's tab",
    'lib/app/stored.ts',
    ["export const settingsKey = (account: string): string => 'sync:settings:' + account;", "export const settingsKey = (_account: string): string => 'sync:settings:';"],
  ],
  [
    'the settings go on being followed after the app was stopped',
    'lib/app/stored.ts',
    ['    this.look.leave();\n    this.rules.leave();\n', ''],
  ],
  [
    'a kept value in another shape than the settings\' breaks them: a number as the list of hidden labels',
    'lib/app/stored.ts',
    ["(Array.isArray(v) && v.every((x) => typeof x === 'string') ? [...(v as string[])] : [...or]);", '(v as string[]);'],
  ],
  [
    'which labels are bundles stays as it was when the settings come in: the lists are not made anew',
    'lib/app/app.ts',
    ['      if (regroup) core.regroup();\n      screen!.update();', '      screen!.update();'],
  ],
  [
    'the screen is not drawn again when the layout the user set comes in or changes',
    'lib/app/app.ts',
    ['      if (regroup) core.regroup();\n      screen!.update();', '      if (regroup) core.regroup();'],
  ],
  [
    "Gmail's page is asked whose mail it is at the start alone, when it cannot say yet",
    'lib/app/app.ts',
    ['    (ev) => {\n      who();\n', '    (ev) => {\n'],
    ['  const retitled = (): void => {\n    who();\n', '  const retitled = (): void => {\n'],
    ['  const woken = (): void => {\n    who();\n', '  const woken = (): void => {\n'],
  ],
  [
    "the account's place in the address stands in at once: a page that says whose mail it is a moment after its inbox is there is not heard",
    'lib/app/app.ts',
    ['    let left = ACCOUNT_WAIT_MS;', '    let left = 0;'],
  ],
  [
    'a page that says whose mail it is while it is waited for is heard only when the wait is over',
    'lib/app/app.ts',
    ['      waiting = env.after(Math.min(ACCOUNT_ASK_MS, left), () => {', '      waiting = env.after(left, () => {'],
  ],
  [
    'a page that never says whose mail it is leaves the tab without bundle settings for good',
    'lib/app/app.ts',
    ["        else use(accountSlot(doc.location?.pathname ?? ''));", ''],
  ],
  [
    'an address in the subject of an open email is taken for the account',
    'lib/engine/dom.ts',
    ["  return found?.length ? found[found.length - 1]!.toLowerCase() : null;", "  return found?.length ? found[0]!.toLowerCase() : null;"],
  ],
  // ---- what the engine tells the screen ----
  [
    'a row that only words itself another way (its preview, its date) keeps its number: the copy goes stale',
    'lib/engine/inbox.ts',
    [' || this.words.get(r.id) !== words) this.revs.set', ') this.revs.set'],
  ],
  [
    "a row that is another row of Gmail's keeps its number",
    'lib/engine/inbox.ts',
    ['      if (!old || old.el !== r.el || !same(old.facts, r.facts)', '      if (!old || !same(old.facts, r.facts)'],
  ],
  [
    "a tab opened with no address at all counts as somewhere else in Gmail: Gmail's own list shows, and ours never",
    'lib/engine/dom.ts',
    [".replace(/\\?.*$/, '') || 'inbox';", ".replace(/\\?.*$/, '');"],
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
    ["  if (here === '0') return 'old';\n", ''],
  ],
  [
    'the new structure is on unless it was switched off',
    'lib/app/flag.ts',
    ["  return read(local) === '1' ? 'new' : 'old';", "  return read(local) !== '0' ? 'new' : 'old';"],
  ],
  [
    'a tab set to run nothing of ours runs the structure in use',
    'lib/app/flag.ts',
    ["  if (here === 'none') return 'none';\n", ''],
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
  // ---- the panel of bundles and the header of our list ----
  [
    "a bundle stays marked in the panel beside a view of Gmail's own",
    "lib/screen/around.ts",
    ["on: ours ? v.key : null", "on: v.key"],
  ],
  [
    "the panel shows the keys' mark while a view of Gmail's own is on show",
    "lib/screen/around.ts",
    ["focused: ours && v.zone === 'panel'", "focused: v.zone === 'panel'"],
  ],
  [
    "a click on a bundle beside a view of Gmail's own leaves Gmail there: the bundle never shows",
    "lib/screen/around.ts",
    ["    this.does.goHome();\n", ""],
  ],
  [
    "a click on a bundle leaves the keys with the panel",
    "lib/screen/around.ts",
    ["this.core.show(key, 'list');", "this.core.show(key);"],
  ],
  [
    "the header names the inbox whatever bundle is on screen",
    "lib/screen/around.ts",
    ["const listed = core.bundles().find((b) => b.key === key);", "const listed = core.bundles()[0];"],
  ],
  [
    "the header of a bundle the panel does not list says its whole key",
    "lib/screen/around.ts",
    ["const label = key.slice(key.indexOf(':') + 1);", "const label = key;"],
  ],
  [
    "the panel and the header are not drawn again when what is on show changes",
    "lib/app/app.ts",
    ["if (stale || fresh || look !== drawn) {", "if (stale || fresh) {"],
  ],
  [
    "the app never says the keys are with the panel: the arrows move the cursor of the list",
    "lib/app/app.ts",
    ["core.view.open !== null ? 'coming' : core.view.zone === 'panel' ? 'panel' : 'list'", "core.view.open !== null ? 'coming' : 'list'"],
  ],
  [
    "the panel stands while Gmail's page is not as the engine knows it",
    "lib/screen/stage.ts",
    ["const there = mode !== null && !this.gmail.broken && this.look.known()", "const there = mode !== null && this.look.known()"],
  ],
  [
    "the panel shows before the layout is known",
    "lib/screen/stage.ts",
    ["!this.gmail.broken && this.look.known() && ", "!this.gmail.broken && "],
  ],
  [
    "the panel is not folded while an email is read beside the list",
    "lib/screen/stage.ts",
    ["this.look.fold(mode === 'read-split' || this.between)", 'this.look.fold(false)'],
  ],
  [
    "the panel folds while an email is read beside the list although the user turned that off",
    "lib/screen/fold.ts",
    ['this.auto = look.autoCollapse && beside;', 'this.auto = beside;'],
  ],
  [
    "the panel folds whenever an email is up, in Gmail's usual layout too",
    "lib/screen/stage.ts",
    ["this.look.fold(mode === 'read-split' || this.between)", "this.look.fold(mode === 'read-split' || mode === 'read' || this.between)"],
  ],
  [
    "a panel folded by hand stands wide",
    "lib/screen/fold.ts",
    ['rail: look.collapsed || (this.auto && !this.wide)', 'rail: this.auto && !this.wide'],
  ],
  [
    "the panel's width is not the user's",
    "lib/screen/stage.ts",
    ['`${width}px`', "'264px'"],
  ],
  [
    "the panel goes away whenever the page is not ready, though it stood before",
    "lib/screen/stage.ts",
    ["(!this.early || this.paneled)", "!this.early"],
  ],
  [
    "the rail and the wide panel are mixed up",
    "lib/screen/stage.ts",
    ["now.rail ? 'rail' : 'wide'", "now.rail ? 'wide' : 'rail'"],
  ],
  [
    "the panel's word stays on the page after our code left",
    "lib/engine/column.ts",
    ["  setStage(doc, null);\n  setPanel(doc, null);", "  setStage(doc, null);"],
  ],
  [
    "the panel is put after our list, not before it",
    "lib/engine/column.ts",
    ["const inRow = (p: Places): HTMLElement[] => [p.panel, p.host, p.divide, p.pane];", "const inRow = (p: Places): HTMLElement[] => [p.host, p.panel, p.divide, p.pane];"],
  ],
  [
    "with the panel there our list keeps a left margin: a gap between the two",
    "lib/engine/column.ts",
    ["html:not([${PANEL}]) #${HOST_ID} { margin-left: 16px; }", "#${HOST_ID} { margin-left: 16px; }"],
  ],
  [
    "with the panel there Gmail's column keeps its left margin: a gap between the two",
    "lib/engine/column.ts",
    [".replace(/html\\[/g, `html:not([${PANEL}])[`)", ""],
  ],
  [
    "down in the panel goes up",
    'lib/screen/keyTable.ts',
    ["shift: 'any', repeat: true, what: 'the next bundle', does: (h) => h.core.step(1)", "shift: 'any', repeat: true, what: 'the next bundle', does: (h) => h.core.step(-1)"],
  ],
  [
    "End in the panel goes one bundle down only",
    'lib/screen/keyTable.ts',
    ["h.core.step(Infinity)", "h.core.step(1)"],
  ],
  [
    "Esc does not hand the keys back to the list",
    'lib/screen/keyTable.ts',
    ["{ keys: ['ArrowRight', 'Enter', 'Escape'], in: ['panel'],", "{ keys: ['ArrowRight', 'Enter'], in: ['panel'],"],
  ],
  [
    "with the keys in the panel a key of Gmail's list reaches Gmail",
    'lib/screen/keyTable.ts',
    ['(!GMAILS.includes(mode) && forList(key))', "(mode !== 'panel' && !GMAILS.includes(mode) && forList(key))"],
  ],
  [
    "the left arrow in the list does nothing",
    'lib/screen/keyTable.ts',
    ["what: 'hands the keys to the panel', does: (h) => toPanel(h)", "what: 'hands the keys to the panel', does: () => {}"],
  ],
  [
    "a click on a bundle sends Gmail to its inbox although it is there",
    "lib/engine/gmailPort.ts",
    ["if (this.on && !this.atHome()) this.env.go('inbox');", "if (this.on) this.env.go('inbox');"],
  ],
  [
    "a bundle's row in the panel is not drawn again when its count changes",
    "lib/widgets/panel.ts",
    ["b.parent ?? '', b.total, b.unread, b.color, b.done, b.pinned])", "b.parent ?? '', b.unread, b.color, b.done, b.pinned])"],
  ],
  [
    "the keys' mark is on every bundle of the panel",
    "lib/widgets/panel.ts",
    ["const cur = on && s.focused;", "const cur = s.focused;"],
  ],
  [
    "a click on the name or the count of a bundle does nothing",
    "lib/widgets/panel.ts",
    ["at?.closest?.(`[${KEY}]`)?.getAttribute(KEY)", "at?.getAttribute?.(KEY)"],
  ],
  [
    "the dot for unread mail shows on no bundle that has some",
    "lib/widgets/panel.ts",
    ["if (b.unread > 0 && !b.done) {", "if (b.unread > 0 && b.done) {"],
  ],
  [
    "no line between the pinned bundles and the others",
    "lib/widgets/panel.ts",
    [" || (!b.pinned && b.kind !== 'home' && prev.pinned)", ""],
  ],
  [
    "the panel's footer says the whole inbox is unread",
    "lib/widgets/panel.ts",
    ["`${fresh} unread in ${total}`", "`${total} unread in ${total}`"],
  ],
  [
    "on the rail every bundle has its colour, not only the one on screen",
    "lib/widgets/panel.ts",
    ["el(doc, 'span', on ? 'mark sq' : 'mark dash')", "el(doc, 'span', 'mark sq')"],
  ],
  [
    "a bundle with nothing left shows a number, not a tick",
    "lib/widgets/panel.ts",
    ["b.done ? '✓' : String(b.total)", "String(b.total)"],
  ],
  [
    "the panel keeps its light colours in a dark theme",
    "lib/widgets/panel.ts",
    ["    setTheme(this.host, s.dark);\n    const cls", "    setTheme(this.host, false);\n    const cls"],
  ],
  [
    "a bundle that left the panel stays drawn in it",
    "lib/widgets/el.ts",
    ["  for (const node of here.slice(at)) node.remove();\n", ""],
  ],
  [
    "a bundle with nothing left has no \"All clear\" in its header",
    "lib/widgets/header.ts",
    ["(b.done ? 'All clear' : b.unread ?", "(b.unread ?"],
  ],
  [
    "the header is not drawn again when the count of new mail changes",
    "lib/widgets/header.ts",
    ["b.color, freshOf(b), b.done]) : '')", "b.color, b.done]) : '')"],
  ],
  [
    "the header of the inbox has a dot, not the house",
    "lib/widgets/header.ts",
    ["if (b.kind === 'home' || b.kind === 'inbox') kids.push(icon(doc, 'bh-home'", "if (b.kind === 'nolabel') kids.push(icon(doc, 'bh-home'"],
  ],
  // ---- the look of the rows ----
  [
    'the row the cursor was on stays marked while the keys are with the panel of bundles',
    'lib/screen/list.ts',
    ["const cursor = v.zone === 'list' && id === v.cursor;", 'const cursor = id === v.cursor;'],
  ],
  [
    "in a label's bundle every row shows that label's own chip",
    'lib/screen/list.ts',
    ['    hideChip(body.ownerDocument, labelOf(v.key));\n', ''],
  ],
  [
    'the chip of the bundle that was on screen before stays hidden in the whole inbox',
    'lib/engine/look.ts',
    ['  if (st.textContent !== css) st.textContent = css;', '  if (css && st.textContent !== css) st.textContent = css;'],
  ],
  [
    "in a label's bundle the rows show none of their chips, not only that label's",
    'lib/engine/look.ts',
    [':has(> .at[title=${quoted(label)}])', ':has(> .at[title])'],
  ],
  [
    'a label with a quote in its name breaks the rule that hides its chip',
    'lib/engine/look.ts',
    [".replace(/[\\\\\"]/g, '\\\\$&')", ''],
  ],
  [
    "our rows have Gmail's own look: the style sheet for them is never put on the page",
    'lib/screen/stage.ts',
    ['    installLook(doc);\n', ''],
  ],
  [
    'the style sheets for our rows stay on the page when the new structure is gone from it',
    'lib/screen/stage.ts',
    ['    removeLook(this.doc);\n', ''],
  ],
  [
    "our rows and the divider keep their light colours in Gmail's dark theme",
    'lib/engine/theme.ts',
    ['  setDark(doc, dark);', '  setDark(doc, false);'],
  ],
  [
    'the page still says it is in the dark when the new structure is gone from it',
    'lib/engine/column.ts',
    ['  setGlide(doc, false);\n  setDark(doc, false);\n', '  setGlide(doc, false);\n'],
  ],
  [
    "rows out of sight are left undrawn and counted by Gmail's guess: the cursor's row is not where it is taken to be",
    'lib/engine/look.ts',
    ['content-visibility: visible !important; ', ''],
  ],
  [
    'the chips of attachments show under the subject: such a row is twice as high as the others',
    'lib/engine/look.ts',
    ['${L} tr.zA .brd { display: none !important; }\n', ''],
  ],
  [
    'a conversation with attachments shows no clip',
    'lib/engine/look.ts',
    ['${L} tr.zA:has(.brd) .bog::after {', '${L} tr.zA:has(.none) .bog::after {'],
  ],
  [
    'the rows stand from edge to edge of the list, not 8px in',
    'lib/engine/look.ts',
    ['${L} table.F.zt { margin: 0 8px; width: calc(100% - 16px) !important; }\n', ''],
  ],
  [
    'the cursor does not show on a ticked row',
    'lib/engine/look.ts',
    ['${L} tr.zA.x7.btb { background: var(--tidings-row-both) !important; }\n', ''],
  ],
  [
    "the rows keep their light tints in Gmail's dark theme",
    'lib/engine/look.ts',
    ['${DARK} ${L} { --tidings-row-hover: #ffffff14;', '${DARK} .none { --tidings-row-hover: #ffffff14;'],
  ],
  [
    'an unread row has no dot before its senders',
    'lib/engine/look.ts',
    ['${L} tr.zE td.yX::before {', '${L} tr.none td.yX::before {'],
  ],
  [
    'the divider beside an email is a blank band as wide as Gmail has its own, without the line',
    'lib/engine/column.ts',
    ['flex: 0 0 3px; background: linear-gradient(var(--tidings-divide), var(--tidings-divide)) center / 1px 100% no-repeat var(--tidings-card, #fff);', 'flex: 0 0 5px; background: var(--tidings-card, #fff);'],
  ],
  [
    'the divider keeps its light line in the dark',
    'lib/engine/column.ts',
    ['html[${THEME}="dark"] #${DIVIDE_ID} { --tidings-divide: #ffffff1f; }\n', ''],
  ],
  // ---- Gmail's reader beside our list ----
  [
    "beside our list Gmail's toolbar stands above the email, which starts 48px lower than in the structure in use",
    'lib/engine/reader.ts',
    ['${R} ${BAR} { position: absolute !important;', '${R} ${BAR} { position: relative !important;'],
  ],
  [
    'beside our list the email starts 26px further left than in the structure in use',
    'lib/engine/reader.ts',
    ['    setVar(card, INSET_VAR, Math.max(0, Math.round(START - own)));\n', ''],
  ],
  [
    'the button that leaves the email stands among the ones for it',
    'lib/engine/reader.ts',
    [', ${R} ${BAR} .G-Ni:has([act="19"]) { display: none', ' { display: none'],
  ],
  [
    'the buttons over the email stay where they are when the email is scrolled',
    'lib/engine/reader.ts',
    ['animation-timeline: --tidings-read; ', ''],
  ],
  [
    'an email alone on the screen is laid out as one beside our list',
    'lib/engine/reader.ts',
    ['const R = `html[${STAGE}="read-split"] ', 'const R = `html[${STAGE}^="read"] '],
  ],
  [
    'the reader is measured wherever it stands, also alone on the screen',
    'lib/screen/stage.ts',
    ["this.reader.update(mode === 'read-split');", "this.reader.update(mode === 'read-split' || mode === 'read');"],
  ],
  [
    'the reader is never laid out for its place beside our list',
    'lib/screen/stage.ts',
    ["    this.reader.update(mode === 'read-split');\n", ''],
  ],
  [
    'under a long subject the buttons stay on their line, over the subject',
    'lib/engine/reader.ts',
    ['drop: Math.max(0, Math.round(under - line))', 'drop: 0'],
  ],
  [
    'label chips stand right under a short subject, above the line of the buttons',
    'lib/engine/reader.ts',
    ['push: below ? 0 : Math.max(0, line - under)', 'push: 0'],
  ],
  [
    'label chips that do not fit beside the buttons go under them all the same',
    'lib/engine/reader.ts',
    ['      below = wide > room;\n', ''],
  ],
  [
    'an email that comes up scrolled has its buttons too high',
    'lib/engine/reader.ts',
    ['    const st = scroller.scrollTop;', '    const st = 0;'],
  ],
  [
    "the buttons follow an icon past the column's edge, out of sight",
    'lib/engine/reader.ts',
    [' && r.right <= cr.right + 1)', ')'],
  ],
  [
    'only the first email beside our list is laid out, not the next one',
    'lib/engine/reader.ts',
    ['    if (this.on && this.subject === subjectOf(this.doc) && this.subject?.isConnected) return;', '    if (this.on) return;'],
  ],
  [
    'the next email Gmail puts in by itself keeps the places of the one before',
    'lib/engine/reader.ts',
    ['      if (els.some((el) => !el.isConnected)) this.watch();\n', ''],
  ],
  [
    'what was measured beside our list is left on the reader when it stands elsewhere',
    'lib/engine/reader.ts',
    ['    for (const name of ACTS_VARS) bar?.style.removeProperty(name);\n', ''],
  ],
  // ---- the motion of the rows ----
  [
    'the rows below jump up at once when a row leaves, with nothing to show where they went',
    'lib/screen/motion.ts',
    ['      if (Math.abs(start) >= 0.5 && (near(from, s) || near(y, s))) {', '      if (Math.abs(start) >= 40.5 && (near(from, s) || near(y, s))) {'],
  ],
  [
    'the rows of another bundle glide in from where the ones of the bundle before stood',
    'lib/screen/list.ts',
    ['    const there = this.key === v.key && flat;', '    const there = flat;'],
  ],
  [
    'a motion goes on by the old height of the rows when they change their shape',
    'lib/screen/list.ts',
    ['    const there = this.key === v.key && flat;', '    const there = this.key === v.key;'],
  ],
  [
    'new mail pushes the list down in a motion, as if it had come back',
    'lib/screen/motion.ts',
    [' || back.some((id) => !gone.has(id))', ''],
  ],
  [
    'a row that comes back is taken for new mail and is simply there',
    'lib/screen/list.ts',
    ['    if (this.key === v.key) for (const id of this.ids) if (!wanted.has(id)) this.gone.add(id);\n', ''],
  ],
  [
    'a whole screen of rows flies when a great many leave at once',
    'lib/screen/motion.ts',
    ['  if (!n || n > MOST || ', '  if (!n || '],
  ],
  [
    'rows move for a user who asked for less motion',
    'lib/engine/slides.ts',
    [" && !view.matchMedia('(prefers-reduced-motion: reduce)').matches", ''],
  ],
  [
    'every row of a long list takes part in a motion, and is drawn for it',
    'lib/screen/motion.ts',
    ['    const near = (y: number, s: Spot): boolean => y + s.high > -AROUND * high && y < c.sight + AROUND * high;', '    const near = (y: number, s: Spot): boolean => !Number.isNaN(y + s.high + high);'],
  ],
  [
    'only the rows in sight after a change take part: one that glides out of sight is gone at once',
    'lib/screen/motion.ts',
    [' && (near(from, s) || near(y, s))) {', ' && near(y, s)) {'],
  ],
  [
    'a row that glides out of sight is left undrawn on its way',
    'lib/engine/copy.ts',
    [' || rows[i]!.hasAttribute(GLIDES));', ');'],
  ],
  [
    'rows stay drawn by our word once they have glided out of sight',
    'lib/screen/list.ts',
    ['      if (this.frame && this.motion.idle) drawNear(this.frame);\n', ''],
  ],
  [
    'a row that left stays on the page after the motion, unseen',
    'lib/engine/slides.ts',
    ['    this.tables.get(el)?.remove();\n', ''],
  ],
  [
    'rows keep the mark of a glide after the motion',
    'lib/engine/slides.ts',
    ['    el.removeAttribute(GLIDES);\n', ''],
  ],
  [
    'the browser never holds the list in place by itself again after a motion',
    'lib/engine/slides.ts',
    ["all.length ? 'none' : ''", "'none'"],
  ],
  [
    'a row leaves with the cursor or the tick on it',
    'lib/engine/slides.ts',
    ['      markRow(el, { cursor: false, picked: false });\n', ''],
  ],
  [
    'a row that is leaving still counts as one of our list, for a click and for whoever counts them',
    'lib/screen/list.ts',
    ['      e.el.removeAttribute(ROW);\n', ''],
  ],
  [
    'a second e in the middle of a motion has the rows start over from where they stood, a step back',
    'lib/screen/motion.ts',
    ['      const start = by + (old ? met(old) : 0);', '      const start = by + (old ? old.from : 0);'],
  ],
  [
    'a second e puts the rows at their first place at once, and only the second way is shown',
    'lib/screen/motion.ts',
    ['      const start = by + (old ? met(old) : 0);', '      const start = by;'],
  ],
  [
    'a second e has the rows stop and wait before they go on',
    'lib/screen/motion.ts',
    ['!old ? how.delay : old.at === null ? old.delay : 0)', 'how.delay)'],
  ],
  [
    'a row that is gliding when it is archived jumps to its place first and leaves from there',
    'lib/screen/motion.ts',
    ["          ...acts.filter((a) => a.what === 'down'),\n", ''],
  ],
  [
    'a row archived while it is still coming in flashes up in full before it goes',
    'lib/screen/motion.ts',
    ["act('seen', seen ? met(seen) : 1, 0, LEAVE_FADE)", "act('seen', 1, 0, LEAVE_FADE)"],
  ],
  [
    'the rows below wait for a row to have left before they move: two steps instead of one motion',
    'lib/screen/motion.ts',
    ["export const CLOSE = { ms: 200, delay: 50,", "export const CLOSE = { ms: 200, delay: 240,"],
  ],
  [
    'the rows make room for a row that comes back only after a wait',
    'lib/screen/motion.ts',
    ['    const how = [...after.keys()].some((id) => !before.has(id)) ? ROOM : CLOSE;', '    const how = CLOSE;'],
  ],
  [
    'at the end of a scrolled list the rows glide by a whole row and are pulled back when it is over',
    'lib/screen/motion.ts',
    ['      const y = s.at - c.scroll;', '      const y = s.at - c.was;'],
  ],
  [
    'a row Gmail draws anew in the middle of a motion starts its way over',
    'lib/engine/slides.ts',
    ["      if (typeof r.startTime === 'number') was.acts[i]!.at = r.startTime;\n", ''],
  ],
  [
    'in a tab nobody looks at a motion never ends: it waits for a frame that does not come',
    'lib/screen/motion.ts',
    [', this.clock.after(NO_FRAME_MS, () => begin(this.clock.now()))];', '];'],
  ],
  [
    'the cursor waits for the motion: it comes to its row when the rows are there',
    'lib/screen/list.ts',
    ["const cursor = v.zone === 'list' && id === v.cursor;", "const cursor = v.zone === 'list' && id === v.cursor && this.motion.idle;"],
  ],
  [
    'moving the cursor in the middle of a motion ends it: the rows jump',
    'lib/screen/list.ts',
    ['    else if (!same || !there) this.still();', '    else this.still();'],
  ],
  [
    'a motion goes on under the rows of the next bundle',
    'lib/screen/list.ts',
    ['    else if (!same || !there) this.still();\n', ''],
  ],
  [
    'a motion goes on when the new structure is gone from the page',
    'lib/screen/list.ts',
    ['    this.still();\n    this.turns.shows();\n', '    this.turns.shows();\n'],
  ],
  [
    "where a row that is gliding shows is taken for where it stands: the list is scrolled for nothing when the cursor moves",
    'lib/engine/copy.ts',
    ['  const glide = glideOf(row);\n', '  const glide = 0;\n'],
  ],
  // ---- our notice ----
  [
    'the newest failure does not take the place of the one before in our notice',
    'lib/screen/notice.ts',
    ['    this.wait?.();\n    this.place.showNotice(words);', '    if (this.wait) return;\n    this.place.showNotice(words);'],
  ],
  [
    'a later failure has only what was left of the time of the one before',
    'lib/screen/notice.ts',
    ['    this.wait?.();\n    this.place.showNotice(words);\n    this.wait = ', '    this.place.showNotice(words);\n    this.wait ??= '],
  ],
  [
    'our notice never goes by itself',
    'lib/screen/notice.ts',
    ['this.after(NOTICE_MS, () => this.hide())', 'this.after(NOTICE_MS, () => {})'],
  ],
  [
    "our notice stays when Gmail shows a later one of its own",
    'lib/screen/notice.ts',
    ['    place.onNotice = () => this.hide();', '    place.onNotice = () => {};'],
  ],
  [
    'the words for several conversations are the words for one',
    'lib/screen/notice.ts',
    ['  const n = c.ids.length;', '  const n = 1;'],
  ],
  [
    'a z that could not be done is told as the change it stood for',
    'lib/screen/notice.ts',
    ['  if (c.undoes !== undefined) return "Couldn\'t undo.";\n', ''],
  ],
  [
    'read and unread are the wrong way round in our notice',
    'lib/screen/notice.ts',
    ["c.op.on ? 'read' : 'unread'", "c.op.on ? 'unread' : 'read'"],
  ],
  [
    'a failure is taken out of the core again and again: the notice never goes',
    'lib/core/core.ts',
    ['return this.commands.failures.splice(0);', 'return this.commands.failures.slice();'],
  ],
  [
    'nobody takes the failures out of the core: the row comes back and nothing says why',
    'lib/app/app.ts',
    ['  stops.push(core.watch(() => notice.take()));\n', ''],
  ],
  [
    'what the user was told is kept without end',
    'lib/screen/notice.ts',
    ['      if (this.told.length > KEPT_NOTICES) this.told.shift();\n', ''],
  ],
  [
    'our notice stays on the page when the app stops',
    'lib/app/app.ts',
    ['      notice.stop();\n      removeNotice();\n', ''],
  ],
  [
    'the button that closes our notice does nothing',
    'lib/app/app.ts',
    ['installNotice(doc, () => notice.close())', 'installNotice(doc, () => {})'],
  ],
  [
    'the button takes our notice away and its wait goes on: it is taken away once more later',
    'lib/screen/notice.ts',
    ['  close(): void {\n    this.hide();', '  close(): void {\n    this.place.hideNotice();'],
  ],
  [
    "the list hears a key before our notice's button does: Enter on it opens an email and the notice stays",
    'lib/app/app.ts',
    ["  const removeNotice = installNotice(doc, () => notice.close());\n  const stops = [core.watch(redraw), installKeys(doc, keyMode, hands, () => setup.prefs().keysOff), env.onHash(update)];\n", "  const stops = [core.watch(redraw), installKeys(doc, keyMode, hands, () => setup.prefs().keysOff), env.onHash(update)];\n  const removeNotice = installNotice(doc, () => notice.close());\n"],
  ],
  [
    "Gmail's Undo is not found while our notice hides it: z on the newer change does nothing",
    'lib/engine/dom.ts',
    ['return link && link.closest(', 'return link && !doc.querySelector(`[${OUR_NOTICE}]`) && link.closest('],
  ],

  // ---- the keys as a table, and what the panel does by itself (fold, pin, refresh, compose, its menu, its sheet of keys, its width) ----
  [
    'the options that turn keys off are not taken from what is kept',
    'lib/app/stored.ts',
    ['    keysOff: strings(o.keysOff, d.keysOff),', '    keysOff: d.keysOff,'],
  ],
  [
    'the keys do not hear of the options that turn them off',
    'lib/app/app.ts',
    ['installKeys(doc, keyMode, hands, () => setup.prefs().keysOff)', 'installKeys(doc, keyMode, hands)'],
  ],
  [
    'a key that is turned off reaches Gmail from our list, which is not on show there',
    'lib/screen/keys.ts',
    ['    return stops(m, key);', '    return !entryOf(m, key, shift) && stops(m, key);'],
  ],
  [
    "with an email up a key that is turned off is swallowed: Gmail's own cannot be reached",
    'lib/screen/keys.ts',
    ['    return stops(m, key);', '    return !!entryOf(m, key, shift) || stops(m, key);'],
  ],
  [
    'a key has two things to do in one mode',
    'lib/screen/keyTable.ts',
    ["{ keys: ['Home'], in: ['panel'],", "{ keys: ['Home', 'k'], in: ['panel'],"],
  ],
  [
    'what this code does not know in the settings is lost when the user changes something on the screen',
    'lib/app/item.ts',
    ['({ ...out, ...fn(this.as(out)) })', '({ ...this.as(out), ...fn(this.as(out)) })'],
  ],
  [
    'the screen goes by a change only when it is kept',
    'lib/app/item.ts',
    ['    this.set({ ...this.now, ...fn(this.now) }, this.known);\n', ''],
  ],
  [
    'settings that could not be read are written over with the defaults',
    'lib/app/item.ts',
    ['(v === undefined ? null : fields(v))', 'fields(v)'],
  ],
  [
    "of two tabs that change something at once, one undoes the other's",
    'lib/app/item.ts',
    ['if (this.without && !again) this.write(key, this.without, n, true);\n      else ', ''],
  ],
  [
    'a word about the settings as they were before takes a change back for a moment',
    'lib/app/item.ts',
    ['const mine = this.over(v);', 'const mine = v;'],
  ],
  [
    'what was changed before Gmail said whose mail it is is not kept',
    'lib/app/item.ts',
    ['    if (this.due.length) this.save();\n  }\n\n  /** The value changes', '  }\n\n  /** The value changes'],
  ],
  [
    'the panel folded by hand is wide again in the next tab: it is not kept',
    'lib/app/app.ts',
    ['(collapsed) => setup.setPrefs({ collapsed })', '() => {}'],
  ],
  [
    'unfolded by hand beside an email, the panel is not folded by the next one any more',
    'lib/screen/fold.ts',
    ['    if (!this.auto) this.wide = false;\n', ''],
  ],
  [
    'the backslash beside an email folds the panel for good',
    'lib/screen/fold.ts',
    ['    else if (this.auto) this.wide = false;\n', ''],
  ],
  [
    'the panel jumps when the user folds it',
    'lib/screen/stage.ts',
    ['setGlide(this.doc, byHand && this.dragged === null);', 'setGlide(this.doc, false);'],
  ],
  [
    'the panel glides while an email comes up beside the list: the email wraps anew in every frame',
    'lib/screen/stage.ts',
    ['this.glide(this.paneled && now.auto === was.auto, mode)', 'this.glide(this.paneled, mode)'],
  ],
  [
    'the button in the head of the panel does nothing',
    'lib/widgets/panel.ts',
    ["    this.folder.addEventListener('click', () => asks.fold());\n", ''],
  ],
  [
    "the backslash does nothing beside a view of Gmail's own",
    'lib/app/app.ts',
    ["      return engine.moving ? 'changing' : 'gmail';\n", "      return engine.moving ? 'changing' : 'off';\n"],
  ],
  [
    'Gmail is not told that its own view has another width: its panes keep the old sizes',
    'lib/screen/stage.ts',
    ['byHand && !ours(mode) ? this.env.after(GLIDE_MS + 60, () => resized(this.doc)) : null', 'null'],
  ],
  [
    'a click on a button of the panel takes the focus from where it was',
    'lib/widgets/panel.ts',
    ['      e.preventDefault();\n      const at = doc.activeElement', '      const at = doc.activeElement'],
  ],
  [
    'r in the panel reads the inbox and leaves the bundles in their old order',
    'lib/app/app.ts',
    ['    core.resort();\n', ''],
  ],
  [
    'r in the panel does not read the inbox: the bundles are sorted whenever Gmail reads it next',
    'lib/app/app.ts',
    ['    asks.refresh();\n', ''],
  ],
  [
    'nothing says that the inbox is being read afresh',
    'lib/screen/around.ts',
    ['    this.spinner?.render({ at: reading, dark });\n', ''],
  ],
  [
    'the sign that the inbox is being read stays when it is in',
    'lib/app/app.ts',
    ['      if (!core.resorting) reading = null;\n', ''],
  ],
  [
    'p in the panel does nothing',
    'lib/app/app.ts',
    ['    pin: () => around.pin(core.view.key),', '    pin: () => {},'],
  ],
  [
    'a click on the pin of a row brings the bundle on screen as well as, or instead of, pinning it',
    'lib/widgets/panel.ts',
    ["asks[at!.closest('.pin') ? 'pin' : 'pick'](key as ViewKey)", 'asks.pick(key as ViewKey)'],
  ],
  [
    'a bundle that is pinned goes above the ones pinned before it',
    'lib/core/panel.ts',
    ['[...s.pinned] : [...s.pinned, label]', '[...s.pinned] : [label, ...s.pinned]'],
  ],
  [
    'with a bundle per top-level label, one pinned by a label below it cannot be unpinned',
    'lib/core/panel.ts',
    ["p === label || (s.nested === 'parent' && p.startsWith(label + '/'))", 'p === label'],
  ],
  [
    'the pin on a row stays as it was when the bundle is pinned',
    'lib/widgets/panel.ts',
    ['b.color, b.done, b.pinned]);', 'b.color, b.done]);'],
  ],
  [
    'the left arrow hands the keys to a panel that stays folded',
    'lib/screen/keyTable.ts',
    ['  h.unfold();\n', ''],
  ],
  [
    'the arrows do nothing in a bundle with nothing in it',
    'lib/screen/keyTable.ts',
    ['  toPanel(h);\n  h.core.step(by);\n', ''],
  ],
  [
    'the Compose button of the panel does nothing',
    'lib/app/app.ts',
    ['    compose: () => openCompose(env),', '    compose: () => {},'],
  ],
  [
    "Gmail's Compose button does not get the mouse going down and up on it",
    'lib/engine/compose.ts',
    ['    press(button);\n', ''],
  ],
  [
    'a new message without the button writes over the one that is open',
    'lib/engine/compose.ts',
    ["if (!at.includes('?')) ", ''],
  ],
  [
    'the keys go on in the list behind the menu that is open',
    'lib/app/app.ts',
    ["    if (more.open && panelOf(doc) === 'wide') return more.open;\n", ''],
  ],
  [
    'a key that types something gets to Gmail from the open menu: / goes to its search',
    'lib/screen/keyTable.ts',
    ['(OVER.includes(mode) && key.length === 1) || ', ''],
  ],
  [
    'the menu stays open when the mouse goes down somewhere else',
    'lib/widgets/more.ts',
    ["    win.addEventListener('pointerdown', away, true);\n", ''],
  ],
  [
    'the menu comes up anew at every key in it',
    'lib/widgets/more.ts',
    ['if (this.up?.said !== said) {', 'if (said) {'],
  ],
  [
    'the sheet names keys that are turned off',
    'lib/screen/more.ts',
    ['SHEET.filter((r) => !r.off || !off.includes(r.off))', 'SHEET'],
  ],
  [
    'the sheet names a key that does nothing here',
    'lib/screen/more.ts',
    ["  { keys: ['→'], what: 'Open' },", "  { keys: ['→'], what: 'Open' },\n  { off: 'viewAll', keys: ['v'], what: 'View all' },"],
  ],
  [
    'a menu that was open when the panel folded takes the keys on the rail',
    'lib/screen/more.ts',
    ['    if (rail) this.open = null;\n', ''],
  ],
  [
    "Gmail's other views write over the step of the tab's history the user was on",
    'lib/app/app.ts',
    ['env.go(view, true)', 'env.go(view)'],
  ],
  [
    "the keys go on into Gmail's search box after a click on a button of the panel",
    'lib/widgets/panel.ts',
    [' at.blur();', ' at;'],
  ],

  // ---- the label picker: what it is about and what it does ----
  [
    "the conversation's own labels stand somewhere among the others",
    'lib/screen/picking.ts',
    ['[...all.filter((l) => own.has(l.label)), ...all.filter((l) => !own.has(l.label))]', '[...all]'],
  ],
  [
    'a label taken off jumps down among the others while the user works',
    'lib/screen/picking.ts',
    ['    const { all, own } = this;\n', '    const { all } = this;\n    const own = new Set(this.ids.flatMap((id) => this.core.facts(id)?.labels ?? []));\n'],
  ],
  [
    'the list of labels changes under the keys as soon as the engine knows another one',
    'lib/screen/picking.ts',
    ['    const { all, own } = this;\n', '    const { own } = this;\n    const all = this.offered();\n'],
  ],
  [
    "a label of the conversation that was made after Gmail's list was read is not offered",
    'lib/screen/picking.ts',
    ['    for (const l of this.own) if (!CATEGORIES.has(l)) names.add(l);\n', ''],
  ],
  [
    "the bundle's own label is taken off at once: the row leaves behind the open picker",
    'lib/screen/picking.ts',
    ['    if (this.core.takesOut(this.ids, op)) {', '    if (!this) {'],
  ],
  [
    'what waited for the picker to close is never done',
    'lib/screen/picking.ts',
    ["    for (const [label, on] of waiting) this.core.actOn(this.ids, { type: 'label', label, on }, this.then());\n", ''],
  ],
  [
    'a label that waits for the picker to close cannot be put back',
    'lib/screen/picking.ts',
    ["    const on = waits === undefined ? this.standing()(label) !== 'on' : !waits;", "    const on = this.standing()(label) !== 'on';"],
  ],
  [
    'a label that only some of the conversations have is taken off them, not put on the others',
    'lib/screen/picking.ts',
    ["this.standing()(label) !== 'on' : !waits", "this.standing()(label) === 'off' : !waits"],
  ],
  [
    'the picker is about what is under the keys at the moment of a pick, not about what it was opened for',
    'lib/screen/picking.ts',
    ['    const c = this.core.actOn(this.ids, op, this.then());', '    const c = this.core.act(op, this.then());'],
  ],
  [
    'a search shows the labels in the order of the list, not those that start with the text first',
    'lib/screen/picking.ts',
    ['.includes(s)).sort((a, b) => starts(a) - starts(b));', '.includes(s));'],
  ],
  ['a search minds big letters', 'lib/screen/picking.ts', ['  const s = text.toLowerCase();', '  const s = text;']],
  [
    "that there is no such label is said while Gmail's labels are still being read",
    'lib/screen/picking.ts',
    ['  get whole(): boolean {\n    return this.read;', '  get whole(): boolean {\n    return true;'],
  ],
  [
    "the keys are on another label once Gmail's list has taken over",
    'lib/screen/picking.ts',
    ['    if (label !== undefined) this.point(label);\n', ''],
  ],
  [
    "a label entered before Gmail's labels were read is lost",
    'lib/screen/picking.ts',
    ["    else this.owed = !this.read && this.typed !== '';\n", ''],
  ],
  [
    'the text was cleared after Enter, and the first label of all is picked when they are read',
    'lib/screen/picking.ts',
    ["    return entered && this.typed !== '' && this.enter();", '    return entered && this.enter();'],
  ],
  ['a change Gmail did not make shows as if it had not been asked for', 'lib/screen/picking.ts', ["failed: c?.state === 'failed'", 'failed: false']],
  ['a change shows as made before Gmail made it', 'lib/screen/picking.ts', ['pending: !!c && !over(c)', 'pending: false']],
  [
    'the picker stays up when its conversations have left the list',
    'lib/screen/picking.ts',
    ['    return !this.ids.some((id) => rows.includes(id));', '    return !rows;'],
  ],
  [
    'the picker stays up when its email is not being read any more',
    'lib/screen/picking.ts',
    ['    if (this.reading !== null) return this.core.view.open !== this.reading;\n', ''],
  ],
  // ---- the label picker: its door, its keys and its drawing ----
  [
    'a key pressed in the picker is heard by our list and by Gmail',
    'lib/screen/picker.ts',
    ['    this.held.add(e.code);\n    e.stopImmediatePropagation();\n', '    this.held.add(e.code);\n'],
  ],
  [
    'what a key types in the picker, and its going up, are heard by Gmail',
    'lib/screen/picker.ts',
    ['    e.stopImmediatePropagation();\n    if (!this.up) e.preventDefault();', '    if (!this.up) e.preventDefault();'],
  ],
  ['the l that opened the picker, still held down, types itself into the box', 'lib/screen/picker.ts', ['    if (e.repeat && !ours) return take(e);\n', '']],
  [
    'the left arrow that closed the picker, still held down, goes on into the panel',
    'lib/screen/picker.ts',
    ['      if (e.repeat && ours) take(e);\n      else this.held.delete(e.code);', '      this.held.delete(e.code);'],
  ],
  ['Enter that ends a syllable picks a label', 'lib/screen/picker.ts', ['    if (e.isComposing || (', '    if ((']],
  [
    'Enter held down puts the label on and takes it off again',
    'lib/screen/picker.ts',
    ['return e.repeat ? undefined : this.change(() => picking.enter());', 'return this.change(() => picking.enter());'],
  ],
  ['the left arrow held down clears the text and closes the picker as well', 'lib/screen/picker.ts', ['        if (e.repeat) return;\n', '']],
  [
    'the left arrow closes the picker with text in the box',
    'lib/screen/picker.ts',
    ["        return picking.text ? this.change(() => picking.type('')) : this.close();", '        return this.close();'],
  ],
  [
    'a letter typed with the focus somewhere else is lost',
    'lib/screen/picker.ts',
    ['    if (typed !== undefined) this.change(() => picking.type(box.write(typed)));\n', ''],
  ],
  ['the focus stays where it went when the next key is pressed', 'lib/screen/picker.ts', ['    if (!inside) box.takeFocus();\n', '']],
  ["the browser's own keys are taken when the focus is somewhere else", 'lib/screen/picker.ts', [' || (!inside && (e.ctrlKey || e.metaKey || e.altKey))', '']],
  ['Tab leaves the picker for the page behind it', 'lib/screen/picker.ts', ["      case 'Tab':\n        return e.preventDefault();\n", '']],
  ['the text is not selected after a pick, and the next name is typed behind it', 'lib/screen/picker.ts', ['    if (picked) this.up?.box.takeFocus(true);\n', '']],
  ['a press on what stands above the dim leaves the picker open', 'lib/screen/picker.ts', ['      if (!e.composedPath().includes(host)) this.close();\n', '']],
  ['a press in the picker closes it', 'lib/screen/picker.ts', ['      if (!e.composedPath().includes(host)) this.close();', '      this.close();']],
  ['the picker stays open for a conversation that has left the list', 'lib/screen/picker.ts', ['(picking.over ? this.close() : this.draw())', 'this.draw()']],
  ['the picker opens although nothing is under the keys', 'lib/screen/picker.ts', ['    if (!ids.length) return false;\n', '']],
  ['the picker does not ask for the labels when it opens', 'lib/screen/picker.ts', ['    this.gmail.readLabels(ids);\n', '']],
  ['what waited for the picker to close is never done', 'lib/screen/picker.ts', ['    picking.finish();\n', '']],
  [
    'a label entered before the labels were read is lost when the picker is closed',
    'lib/screen/picker.ts',
    ['    if (picking.waits) this.waiting.push(picking);\n', ''],
  ],
  [
    'a label entered before the labels were read is not put on in the open picker',
    'lib/screen/picker.ts',
    ['    if (o) this.change(() => o.picking.labelsRead());', '    if (o) this.draw();'],
  ],
  ['an email read alone makes way for the next email instead of the list', 'lib/screen/picker.ts', ["(screen.beside() ? 'next' : 'list')", "'next'"]],
  [
    'the pointer on a label does not take the keys along',
    'lib/screen/picker.ts',
    ['      pointed: (label) => this.change(() => picking.point(label)),', '      pointed: () => {},'],
  ],
  ['over a narrow list the picker stands left of it', 'lib/screen/picker.ts', ['Math.max(16, (width - PICKER_W) / 2)', '(width - PICKER_W) / 2']],
  ['the picker stays where it was when the window changes its size', 'lib/screen/picker.ts', ["    doc.defaultView?.addEventListener('resize', resize);\n", '']],
  ['stopped, the picker does what waited for it to close', 'lib/screen/picker.ts', ['  stop(): void {\n    this.remove();', '  stop(): void {\n    this.close();']],
  ['stopped, the picker still takes keys', 'lib/screen/picker.ts', ['    this.unlisten();\n', '']],
  [
    'the box is written to with every drawing, also while a syllable is being put together',
    'lib/widgets/picker.ts',
    ['    if (input.value !== s.text) input.value = s.text;', '    input.value = s.text;'],
  ],
  ['a search says there is no such label while the labels are still being read', 'lib/widgets/picker.ts', ['rows.length || !s.whole ? rows', 'rows.length ? rows']],
  ['the labels of several conversations stand under the heading for one', 'lib/widgets/picker.ts', ["${s.several ? 'selection' : 'conversation'}", 'conversation']],
  ['"Add" stands over all the labels of a conversation that has none', 'lib/widgets/picker.ts', ["own.length ? 'Add' : 'Labels'", "'Add'"]],
  ['the rows are made anew with every drawing, and a click is lost on the way', 'lib/widgets/picker.ts', ['      this.rows.set(r.label, d);\n', '']],
  ['the row the keys are on is not brought into sight', 'lib/widgets/picker.ts', ["      rows[s.lit]?.scrollIntoView({ block: 'nearest' });\n", '']],
  ['the list jumps back to the row of the keys with every drawing', 'lib/widgets/picker.ts', ['    if (s.lit !== this.lit) {', '    if (rows.length) {']],
  ['a label on some of the conversations looks as if it were on all', 'lib/widgets/picker.ts', ['MARKS[r.check]', 'MARKS.on']],
  ['the check blinks when Gmail has made the change', 'lib/widgets/picker.ts', ['    if (d.check !== r.check) {', '    if (r.label) {']],
  [
    'a label without a colour has a square as strong as one with a colour',
    'lib/widgets/picker.ts',
    ["    else d.square.removeAttribute('style');", "    else d.square.style.background = 'var(--ink-3)';"],
  ],
  ['a change on its way looks like one that is made', 'lib/widgets/picker.ts', ["r.pending && 'pending'", 'false']],
  ['a change Gmail did not make is not red', 'lib/widgets/picker.ts', ["r.failed && 'failed'", 'false']],
  ['what was typed is not in bold in the name of a label', 'lib/widgets/picker.ts', ['found(doc, label.slice(cut), text)', '[label.slice(cut)]']],
  ['the bold of an earlier search stays', 'lib/widgets/picker.ts', ['    if (d.text !== text) {', '    if (d.text === null) {']],
  [
    'an empty line stands over the labels where nothing is known of the conversation',
    'lib/widgets/picker.ts',
    ['    if (!s.about && !s.from) this.context.remove();\n    else if (', '    if ('],
  ],
  ['the picker is light over a dark Gmail', 'lib/widgets/picker.ts', ['setTheme(this.host, s.dark)', 'setTheme(this.host, false)']],
  ['a click beside the picker leaves it open', 'lib/widgets/picker.ts', ["    scrim.addEventListener('click', () => calls.away());\n", '']],
  [
    "the browser's focus is not given back when the picker closes",
    'lib/widgets/picker.ts',
    ['    if (ours && this.before?.isConnected) (this.before as HTMLElement).focus({ preventScroll: true });\n', ''],
  ],
  ['the focus is taken from what the user went on to', 'lib/widgets/picker.ts', ['    if (ours && this.before', '    if (this.before']],
  // ---- the email's start, a row that turns round, the notice's cross, and the rest of what the panel does by itself ----
  [
    "beside our list the email goes 26px in wherever Gmail's reader starts it: too far right where it starts at 72px already",
    'lib/engine/reader.ts',
    ['Math.max(0, Math.round(START - own))', '26'],
  ],
  [
    "what we put before the email counts as Gmail's own at the next look: the email goes back and forth",
    'lib/engine/reader.ts',
    [' - varOf(card, INSET_VAR);', ';'],
  ],
  [
    'an email that goes on alone on the screen keeps the start it had beside our list',
    'lib/engine/reader.ts',
    ['    this.doc.querySelector<HTMLElement>(CARD)?.style.removeProperty(INSET_VAR);\n', ''],
  ],
  [
    'a row that comes back while it is still leaving is gone first and then comes in',
    'lib/screen/motion.ts',
    ['      if (l) turned.set(id, l);\n', ''],
  ],
  [
    'a row that turns round waits before it does',
    'lib/screen/motion.ts',
    ['{ ...BACK, delay: 0 }', 'BACK'],
  ],
  [
    'where a leaving row shows is reckoned by the curve of the rows that glide: it jumps as it turns round',
    'lib/screen/motion.ts',
    ['pointsOf(curve) as', "pointsOf('cubic-bezier(.2,0,0,1)') as"],
  ],
  [
    'the button on our notice shows nothing under the pointer',
    'lib/engine/notice.ts',
    ['background: rgba(255, 255, 255, 0.08);', 'background: none;'],
  ],
  [
    "Enter on a button of ours that Tab went to opens the cursor's email",
    'lib/screen/keys.ts',
    ["    if (button && (e.key === 'Enter' || e.key === ' ')) return take(e, true);\n", ''],
  ],
  [
    'a button of ours that Tab went to does nothing with Enter: the browser is kept from pressing it',
    'lib/screen/keys.ts',
    ['    if (!button || e.repeat) e.preventDefault();', '    e.preventDefault();'],
  ],
  [
    'a button is pressed again and again while Enter is held down: the panel folds and unfolds',
    'lib/screen/keys.ts',
    ['    if (!button || e.repeat) e.preventDefault();', '    if (!button) e.preventDefault();'],
  ],
  [
    'once Tab went to a button of ours Enter opens no email any more',
    'lib/screen/keys.ts',
    ['    button?.blur();\n', ''],
  ],
  [
    'Enter on an entry of the menu that was opened with a key presses the three dots again',
    'lib/screen/keys.ts',
    ["  if (m === 'menu' || m === 'sheet') return null;\n", ''],
  ],
  [
    'the menu opened with a key does not show which entry the keys are on',
    'lib/widgets/more.ts',
    ['asks.menu(e.detail === 0)', 'asks.menu(false)'],
  ],
  ['the menu forgets that it was opened with a key', 'lib/screen/more.ts', ['    this.keyed = keyed;', '    this.keyed = false;']],
  [
    "the width of the panel is kept with every step of the drag: the browser's storage takes no more writes after two seconds",
    'lib/app/width.ts',
    ['      if (this.drags) this.show(this.drags.to);', '      if (this.drags) (this.keep(this.drags.to), this.show(this.drags.to));'],
  ],
  ['the width the panel was dragged to is gone when the mouse lets go', 'lib/app/width.ts', ['    if (drags.to !== drags.from) this.keep(drags.to);\n', '']],
  [
    'the panel can be dragged to any width',
    'lib/app/width.ts',
    ['Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, this.drags.from + by))', 'this.drags.from + by'],
  ],
  ['the panel glides after the mouse while its edge is dragged', 'lib/screen/stage.ts', ['byHand && this.dragged === null', 'byHand']],
  [
    "a view of Gmail's own does not follow the edge of the panel while it is dragged",
    'lib/screen/stage.ts',
    ['    if (drawn) resized(this.doc);\n', ''],
  ],
  ['the edge of the panel is lost as soon as the mouse is off it', 'lib/widgets/panel.ts', ['    at.setPointerCapture(e.pointerId);\n', '']],
  ['the other buttons of the mouse drag the edge too', 'lib/widgets/panel.ts', ['    if (e.button !== 0) return;\n', '']],
  ['the edge goes on with the mouse after it let go', 'lib/widgets/panel.ts', ["      at.removeEventListener('pointermove', move);\n", '']],
  ['the marks on the rail have no names', 'lib/widgets/panel.ts', ['      if (this.folded) this.tip.show(row.el, row.b);\n', '']],
  ['the names show beside the wide panel too', 'lib/widgets/panel.ts', ['      if (this.folded) this.tip.show(', '      this.tip.show(']],
  ['the name beside the rail stays when its bundle is gone from under the mouse', 'lib/widgets/panel.ts', ['      this.tip.hide(row.el);\n      if (!was) continue;\n', '      if (!was) continue;\n']],
  ['the name beside the rail stays when the panel unfolds', 'lib/widgets/panel.ts', ['      this.folded = s.rail;\n      this.tip.hide();\n', '      this.folded = s.rail;\n']],
  ['the name beside the rail stays when our screen is gone', 'lib/widgets/panel.ts', ['    this.tip.hide();\n    this.more.stop();\n', '    this.more.stop();\n']],
  ['the name beside the rail goes as the mouse comes to the next mark', 'lib/widgets/railTip.ts', ['    if (row !== this.row) return;\n', '']],
  ["the browser's own tooltip says the name on the rail once more", 'lib/widgets/panel.ts', ["    row.removeAttribute('title');\n", '']],
  ['a bundle that is gone is gone at once: nothing shows it leaving', 'lib/widgets/panel.ts', ['      if (!was) continue;\n', '      if (was || !was) continue;\n']],
  ['the rows below a bundle that is leaving close up over it at once', 'lib/widgets/moves.ts', ['this.going.size ? ROOM_MS : 0', '0']],
  ['the rows of the panel jump to their new places', 'lib/widgets/moves.ts', ['if (by) this.glide(el, by, wait);', 'if (by < 0 && by > 0) this.glide(el, by, wait);']],
  ['a row that is on its way jumps when the order changes once more', 'lib/widgets/moves.ts', ['translateY(${by + at}px)', 'translateY(${by}px)']],
  ['a bundle that comes back while it is still leaving blinks', 'lib/widgets/moves.ts', ["    this.turned.set(el, { opacity, translate, scale });\n", '']],
  ['a bundle that came back is taken away when its leaving would have been over', 'lib/widgets/panel.ts', ['      this.moves.back(left.el);\n', '']],
  ['a bundle that came in stands on the rows that make room for it', 'lib/widgets/moves.ts', ['delay: from ? 0 : ROOM_MS', 'delay: 0']],
  ['the rows glide too far where the browser pulled the list back', 'lib/widgets/moves.ts', ['const pulled = was.scroll - this.list.scrollTop;', 'const pulled = 0;']],
  ['the bundles glide in when the panel is first drawn', 'lib/widgets/panel.ts', [": this.order === null ? null : '';", ": '';"]],
  ['the bundles move while the panel folds', 'lib/widgets/panel.ts', ['const was = !turned && ', 'const was = ']],
  ['the bundles move where the system asks for less motion', 'lib/widgets/moves.ts', [" || win.matchMedia('(prefers-reduced-motion: reduce)').matches", '']],
  ['the panel reckons with motions while nobody can see it', 'lib/widgets/moves.ts', [' || !this.list.clientHeight', '']],
  ['a mark that is leaving stays on the panel when it unfolds', 'lib/widgets/panel.ts', ['      this.tip.hide();\n      this.moves.stop();\n', '      this.tip.hide();\n']],
  ["the bundles glide as the page loads, when the user's settings come in after the first mail", 'lib/widgets/panel.ts', ['s.known && s.bundles.some(', 's.bundles.some(']],
  ["the panel takes the defaults for the user's own settings until those are read", 'lib/app/app.ts', ['known: () => setup.settingsKnown(),', 'known: () => true,']],
  ['the panel says nothing when the last bundle is cleared', 'lib/widgets/panel.ts', ["s.read ? 'zero' :", 's.read ? null :']],
  ['the panel says that all is clear before the inbox was read', 'lib/screen/around.ts', ['this.read ||= !this.core.resorting || this.core.rows(INBOX).length > 0;', 'this.read = true;']],
  ['the panel never notices that the inbox was read', 'lib/screen/around.ts', ['this.read ||= !this.core.resorting || this.core.rows(INBOX).length > 0;', '']],
  ['the button that goes to the inbox does nothing', 'lib/widgets/panel.ts', ["  button.addEventListener('click', go);\n", '']],
  ['the tick of a clear inbox pops up again with every drawing', 'lib/widgets/panel.ts', ['say !== (this.words?.says ?? null)', 'say !== null']],
  ['the colour under the mouse fades while the panel folds', 'lib/widgets/panel.ts', ["${turned ? ' snap' : ''}", '']],
  ['nothing in the panel fades any more once it was folded', 'lib/widgets/panel.ts', ["    if (turned && this.aside.offsetWidth >= 0) this.aside.classList.remove('snap');\n", '']],
  // ---- delete, the star, the buttons of a row ----
  [
    'd with an email up goes on to Gmail, which opens a new message in a tab of its own',
    'lib/screen/keyTable.ts',
    ["{ keys: ['d'], in: MAIL, off: 'deleteRow'", "{ keys: ['d'], in: ROWS, off: 'deleteRow'"],
  ],
  [
    '# with an email up goes on to Gmail, which deletes the email without the core knowing',
    'lib/screen/keyTable.ts',
    ["{ keys: ['#'], in: MAIL, shift: 'any'", "{ keys: ['#'], in: ROWS, shift: 'any'"],
  ],
  [
    'Shift+E and Shift+D go on to Gmail with an email up, which takes them for e and d with Caps Lock on',
    'lib/screen/keyTable.ts',
    ["{ keys: ['e', 'd'], in: MAIL, shift: 'with'", "{ keys: ['e', 'd'], in: ['list'], shift: 'with'"],
  ],
  [
    'turned off, d with the keys in the panel goes on to Gmail, which opens a new message in a tab of its own',
    'lib/screen/keyTable.ts',
    [" || (mode === 'panel' && key === 'd')", ''],
  ],
  [
    "with our d turned off Gmail does not get it from our list either: its own d is out of reach there",
    'lib/screen/keyTable.ts',
    ["new Set(['/', 'c', 'd', '?', ' '])", "new Set(['/', 'c', '?', ' '])"],
  ],
  ["the user who turned d off still deletes with it", 'lib/screen/keyTable.ts', ["{ keys: ['d'], in: MAIL, off: 'deleteRow',", "{ keys: ['d'], in: MAIL,"]],
  [
    'the notice says of a delete that Gmail did not make that mail could not be archived',
    'lib/screen/notice.ts',
    ["const verb = c.op.type === 'archive' ? 'archive' : 'delete';", "const verb = 'archive';"],
  ],
  [
    "s with an email up goes on to Gmail, which stars it, or not, without the core knowing",
    'lib/screen/keyTable.ts',
    ["{ keys: ['s'], in: MAIL,", "{ keys: ['s'], in: ROWS,"],
  ],
  [
    's takes the star off all of the ticked rows as soon as one of them has one',
    'lib/screen/keyTable.ts',
    ['.some((id) => !core.facts(id)?.starred)', '.every((id) => !core.facts(id)?.starred)'],
  ],
  [
    "the key the engine presses for Gmail is taken for the user's: Gmail does not get it, and the star is put on again",
    'lib/screen/keys.ts',
    ['  const down = (e: KeyboardEvent) => {\n    if (isOurs(e)) return;\n', '  const down = (e: KeyboardEvent) => {\n'],
  ],
  [
    "while the user holds s down, what follows of the key the engine presses is taken for the user's: Gmail hears half of it",
    'lib/screen/keys.ts',
    ['  const after = (e: KeyboardEvent) => {\n    if (isOurs(e)) return;\n', '  const after = (e: KeyboardEvent) => {\n'],
  ],
  [
    'a star that is put on shows on our row only once Gmail has it',
    'lib/screen/list.ts',
    ['`${f.unread}|${f.starred}|${cursor}|${picked}|', '`${f.unread}|${cursor}|${picked}|'],
  ],
  [
    'a click on the star of a row does nothing',
    'lib/screen/list.ts',
    ["      else if (part === 'star') this.change(id, { type: 'star', on: !this.core.facts(id)?.starred });\n", ''],
  ],
  [
    'a click on the star of a row is about all of the ticked rows',
    'lib/screen/list.ts',
    ["else if (part === 'star') this.change(id, { type: 'star',", "else if (part === 'star') this.core.act({ type: 'star',"],
  ],
  [
    'a click on the star of a row only ever puts one on',
    'lib/screen/list.ts',
    ["{ type: 'star', on: !this.core.facts(id)?.starred });", "{ type: 'star', on: true });"],
  ],
  [
    'the notice says of a star that could not be taken off that it could not be put on',
    'lib/screen/notice.ts',
    ["const verb = c.op.on ? 'star' : 'unstar';", "const verb = 'star';"],
  ],
  [
    'the row under the mouse does not show its buttons',
    'lib/screen/list.ts',
    ["    body.addEventListener('mouseover', onOver);\n", ''],
  ],
  [
    'a row goes on showing its buttons after the mouse has left the list',
    'lib/screen/list.ts',
    ["    body.addEventListener('mouseleave', onLeave);\n", ''],
  ],
  [
    'a row Gmail draws anew under the mouse shows its date until the mouse moves',
    'lib/screen/list.ts',
    ['        if (this.under === id) showButtons(el, true);\n', ''],
  ],
  [
    'a row that left under the mouse comes back with its buttons, wherever the mouse is by then',
    'lib/screen/list.ts',
    ['      if (this.under === id) this.under = null;\n', ''],
  ],
  [
    'a button of a row is about the ticked rows, or the row of the cursor',
    'lib/screen/list.ts',
    ['    this.core.actOn([id], op, isSplit(this.frame.root)', '    this.core.act(op, isSplit(this.frame.root)'],
  ],
  [
    'a click on a button of a row opens its email',
    'lib/screen/list.ts',
    ["      else if (part === 'action') this.change(id, changeAt(at));\n", ''],
  ],
  [
    'archived by the button of its row, the email that is coming up gives way to the next one where an email has the screen to itself',
    'lib/screen/list.ts',
    ["isSplit(this.frame.root) ? 'next' : 'list'", "'next'"],
  ],
  [
    'archived by the button of its row, the email beside our list leaves an empty pane, and the next one does not come up',
    'lib/screen/list.ts',
    ["isSplit(this.frame.root) ? 'next' : 'list'", "'list'"],
  ],
  [
    'after a click on a button of a row the keys are still with the panel',
    'lib/screen/list.ts',
    ["    if (this.core.view.zone !== 'list') this.core.zone('list');\n", ''],
  ],
  // The key l, and the picker with the engine's labels behind it.
  ['l does nothing', 'lib/screen/keyTable.ts', ['does: (h) => h.unseen() || h.label() }', 'does: () => false }']],
  ["with an email up l is Gmail's: its own label menu comes up", 'lib/screen/keyTable.ts', ["{ keys: ['l'], in: ['panel', ...MAIL]", "{ keys: ['l'], in: ['panel', 'list']"]],
  [
    'the keys of the list hear every key before the picker does',
    'lib/app/app.ts',
    ['  const picker = new Picker(doc, core, engine.labels, { area: () => middleOf(doc), dark: () => stage.dark, beside: () => stage.sideBySide });\n', ''],
    ['  engine.onLook = redraw;\n', '  engine.onLook = redraw;\n  const picker = new Picker(doc, core, engine.labels, { area: () => middleOf(doc), dark: () => stage.dark, beside: () => stage.sideBySide });\n'],
  ],
  ["Gmail's notices are seen beside the open picker", 'lib/screen/picker.ts', ['    this.gmail.quiet(true);\n', '']],
  ["Gmail's notices are not seen any more once the picker was open", 'lib/screen/picker.ts', ['    this.gmail.quiet(false);\n', '']],
  ["the Escape the engine presses in Gmail's menu closes the picker", 'lib/screen/picker.ts', ['    if (isOurs(e)) return;\n', '']],
  ['the labels are read for no mail in particular', 'lib/screen/picker.ts', ['    this.gmail.readLabels(ids);\n', '    this.gmail.readLabels([]);\n']],
  ['a conversation can be taken out of its category', 'lib/screen/picking.ts', ["    if (CATEGORIES.has(label) && this.inCategory(label) === 'on') return;\n", '']],
  ['moved to another category, a conversation shows as in both', 'lib/screen/picking.ts', ["return last ? (last.to === label ? 'on' : 'off') : (", "return last?.to === label ? 'on' : ("]],
  ['the category the mail is in does not stand first', 'lib/screen/picking.ts', ['    for (const c of this.categories()) this.own.add(c);\n', '']],
  ['a category counts as a label the row has: it makes a bundle of its own', 'lib/core/ops.ts', [' || toCategory(op)) return f;', ') return f;']],
  ['the picker stands over the list alone, not over the email beside it too', 'lib/engine/column.ts', ["stage === 'read-split' ? box(gmailColumn(doc)) : ", '']],
  ['the notice says a label could not be added when it could not be taken off', 'lib/screen/notice.ts', ['    return on ? `Couldn\'t add', '    return !on ? `Couldn\'t add']],
  [
    'a key of ours that fails halfway goes on to Gmail',
    'lib/screen/keys.ts',
    ['    let ours = true;\n', '    let ours = false;\n'],
  ],
  ['a label shows on our row only once Gmail has drawn its own anew', 'lib/engine/copy.ts', ['  fitChips(copy, f, !!m.inbox && f.inbox, () => inboxName(copy.ownerDocument));\n', '']],
  ['our list is not drawn again when nothing but the labels of its mail changed', 'lib/screen/list.ts', ["|${f.labels.join('\\n')}`;", '`;']],
  ['the chip of a label that other rows have in its colour is a grey one', 'lib/engine/dom.ts', ['    if (name) learnChip(chip, name, !system.has(name));\n', '']],
  ['the chips stand in the order in which the labels were put on', 'lib/engine/chips.ts', ['next && boxOf(next));', 'undefined);']],
  ['with its last label taken off a row keeps the empty line its chips stood in', 'lib/engine/chips.ts', ["    if (line.classList.contains('yi') && !line.childElementCount) line.remove();\n", '']],
  ['a label that no row had yet stays on our row when it is taken back', 'lib/engine/chips.ts', ['style: null, label }));', 'style: null, label: false }));']],
  ['every screen of ours says of its mail that it is in the inbox', 'lib/screen/list.ts', ['    const inbox = v.key === HOME;', '    const inbox = true;']],
  ['Home does not say which mail is in the inbox', 'lib/screen/list.ts', ['    const inbox = v.key === HOME;', '    const inbox = false;']],
  ['archived on Home, mail goes on saying that it is in the inbox', 'lib/engine/copy.ts', ['!!m.inbox && f.inbox', '!!m.inbox']],
  ['the chip that a row of a search has of its own stays when its mail is archived', 'lib/engine/chips.ts', [': inbox || !isInbox(name)) continue;', ': true) continue;']],
  ["a chip of another folder of Gmail's is taken off our row", 'lib/engine/chips.ts', [': inbox || !isInbox(name)) continue;', ': inbox) continue;']],
  ['"Inbox" stands after the labels', 'lib/engine/chips.ts', [", copy.querySelector('.yi')?.firstElementChild);", ', undefined);']],
  ['"Inbox" is in English whatever the language of the page', 'lib/engine/copy.ts', ['() => inboxName(copy.ownerDocument)', "() => 'Inbox'"]],
  ['the first read of a tab goes to the list for it, and takes the email the tab was opened on off the screen', 'lib/engine/scan.ts', ["    if (w.at === 'reader' && w.id !== this.loop.shown()) {", '    if (false) {']],
  ['the first read of a tab goes to the list while the email the tab was opened on is still to come up', 'lib/engine/scan.ts', ["    if (coming === 'yes') return;\n", '']],
  ['an address that names no email Gmail knows holds the first read of a tab up for ever', 'lib/engine/scan.ts', ["    if (coming === 'never') {", '    if (false) {']],
  ['an address that names no email Gmail knows stays, and our list is never brought up to date again', 'lib/engine/gmailPort.ts', ["=== 'never' && w.at === 'none') return this.env.go('inbox');", "=== 'never' && w.at === 'none') return;"]],
  ['an email on its way out is taken for one the user opened when the address names another already', 'lib/engine/visits.ts', ["w.id === this.last && !this.named(w)", 'false']],
  ["the browser's Forward right after its Back is not heard: Gmail had not left the email yet", 'lib/engine/visits.ts', ["w.id === this.last && !this.named(w)", 'w.id === this.last']],
  ['an email the user went to while one of ours was on its way up is closed again', 'lib/engine/gmailPort.ts', ["    if (w.at === 'reader' && w.id === job.id) return this.answerOpen(w, job.sent);\n    if (job.sent && this.visited(w)) return;\n", "    if (w.at === 'reader' && w.id === job.id) return this.answerOpen(w, job.sent);\n"]],
  ['an email the user went to while one was being closed is closed as well', 'lib/engine/gmailPort.ts', ["w.at === 'away') return this.answerOpen(w, job.sent);\n    if (job.sent && this.visited(w)) return;\n", "w.at === 'away') return this.answerOpen(w, job.sent);\n"]],
  ['the list Gmail loads beside the email a tab was opened on is not read: our list and the panel stay empty', 'lib/engine/gmailPort.ts', ["    if (!view || !isList(view)) return this.beside(view);\n", '    if (!view || !isList(view)) return;\n']],
  ['the email a tab was opened on is out of sight: an empty page until it is closed', 'lib/screen/stage.ts', ['      if (guest !== null && up === guest) {', '      if (false) {']],
  ['the email a tab was opened on is closed, and there is an empty page until the list is there', 'lib/screen/stage.ts', ["      if (this.first) return 'native';\n", '']],
  ['Esc does nothing for an email the tab was opened on', 'lib/screen/keyTable.ts', ["  { keys: ['Escape', 'ArrowLeft'], in: [...EMAIL, 'guest'],", "  { keys: ['Escape', 'ArrowLeft'], in: EMAIL,"]],
  ['a key pressed right after the email a tab was opened on was closed acts on it in Gmail', 'lib/app/app.ts', ["      return engine.moving ? 'changing' : 'gmail';", "      return 'gmail';"]],
  ['a key about mail, with an email up that only Gmail has open, stops here', 'lib/screen/keyTable.ts', ["'reading-split', 'gmail', 'guest'];", "'reading-split', 'gmail'];"]],
  ['an email that was up before counts as on its way out for ever, when its address has a form nobody here knows', 'lib/engine/visits.ts', ["    if (w.at === 'list' || w.at === 'away') this.last = null;\n    else if (shown", '    if (shown']],
  [
    "a tab opened on Gmail's inbox starts on the whole inbox, not on Home",
    'lib/app/app.ts',
    ['  if (isBareInbox(env.hash())) {', '  if (isBareInbox(env.hash()) && !core) {'],
  ],
  [
    'a tab opened on an email of the inbox starts on Home',
    'lib/app/homeSearch.ts',
    ["address === '' || address === 'inbox'", "address === '' || address.startsWith('inbox')"],
  ],
  [
    'Home waits for its search however long that takes',
    'lib/app/homeSearch.ts',
    ['    if (core.waiting && !core.resorting) this.limit ??= this.env.after(HOME_WAIT_MS, () => core.await(false));\n', ''],
  ],
  [
    'Home comes on screen as old as it is',
    'lib/app/homeSearch.ts',
    ['(came && this.env.now() - this.at > HOME_OLD_MS) || ', ''],
  ],
  [
    'Gmail is asked each time Home comes on screen',
    'lib/app/homeSearch.ts',
    ['(came && this.env.now() - this.at > HOME_OLD_MS)', 'came'],
  ],
  [
    'Home asks Gmail although it is not on screen, each time the inbox is brought up to date',
    'lib/app/homeSearch.ts',
    ['    if (this.core.view.key === HOME) this.ask();', '    this.ask();'],
  ],
  [
    "the user's refresh does not ask what is on Home",
    'lib/app/app.ts',
    ['    runner.refresh();\n    home.ask();', '    runner.refresh();'],
  ],
  [
    "a click on Gmail's own Inbox does nothing for our list",
    'lib/app/app.ts',
    ["  stops.push(onInboxClick(doc, () => core.show(INBOX, 'list')));\n", ''],
  ],
  [
    "a click that opens Gmail's inbox in another tab changes our list",
    'lib/engine/nav.ts',
    ['    if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;\n', ''],
  ],
  [
    'the arrows leave Home for the panel while its rows are still to come',
    'lib/screen/keyTable.ts',
    ['  if (h.core.view.key === HOME && h.core.waiting) return;\n', ''],
  ],
  [
    "Home with mail on it gives way to Gmail's own list when the inbox is empty",
    'lib/screen/stage.ts',
    ['|| (core.view.key === HOME && (core.waiting || core.rows().length))', ''],
  ],
  [
    'sections that are none are taken as they are',
    'lib/app/stored.ts',
    ["if (!all?.every((s) => [s.id, s.name, s.query].every((x) => typeof x === 'string'))) return [...or];", 'if (!all) return [...or];'],
  ],
  // ---- a whole bundle cleared: the keys in the panel, and what nobody has seen yet ----
  ['e with the keys in the panel does nothing', 'lib/screen/keyTable.ts', ["does: (h) => void h.core.clear({ type: 'archive' })", 'does: () => {}']],
  ['d with the keys in the panel archives the bundle', 'lib/screen/keyTable.ts', ["does: (h) => void h.core.clear({ type: 'trash' })", "does: (h) => void h.core.clear({ type: 'archive' })"]],
  ['the option that turns off e for a whole bundle is not looked at', 'lib/screen/keyTable.ts', ["off: 'archiveBundle', ", '']],
  ['the option that turns off d for a whole bundle is not looked at', 'lib/screen/keyTable.ts', ["off: 'trashBundle', ", '']],
  ['e held down in the panel clears one bundle after the other', 'lib/screen/keyTable.ts', ["{ keys: ['e'], in: ['panel'], ", "{ keys: ['e'], in: ['panel'], repeat: true, "]],
  ['e e e at the end of a bundle archives mail of the next one that nobody has seen', 'lib/screen/keyTable.ts', ['void (h.unseen() || h.core.act(', 'void (h.core.act(']],
  ['l opens the label picker for a row nobody has seen', 'lib/screen/keyTable.ts', ['does: (h) => h.unseen() || h.label() }', 'does: (h) => h.label() }']],
  ['the next bundle counts as seen the moment the screen goes on to it', 'lib/screen/clear.ts', ['fresh.from !== to) this.hide(0);', 'fresh.from !== to) this.shows();']],
  ['the next bundle counts as seen when its rows set off, not when they are in', 'lib/screen/clear.ts', ['LEAVE_ASIDE.ms) + COME_IN.ms', 'LEAVE_ASIDE.ms)']],
  ['after a long bundle the next one counts as seen before its rows are in', 'lib/screen/list.ts', ['    if (this.turns.unseen) this.turns.hide(after);\n', '']],
  ['a bundle brought back by z counts as not seen yet', 'lib/screen/clear.ts', ['if (fresh && !fresh.back && fresh.to === to', 'if (fresh && fresh.to === to']],
  ['with going on turned off no key changes mail for a moment after the last one', 'lib/screen/clear.ts', ['fresh.to === to && fresh.from !== to) this.hide(0);', 'fresh.to === to) this.hide(0);']],
  ['a click on a row that is still to come in ticks it', 'lib/screen/list.ts', ['      if (seen && !shown(seen, this.clock.now())) return;\n', '']],
  // ---- and its motion (clear.ts) ----
  ['a bundle that was cleared is gone at once, and the next one just stands there', 'lib/screen/list.ts', ['this.turns.news(this.key, v.key);', 'this.turns.news(this.key, v.key) && null;']],
  ['the rows of a bundle leave all together', 'lib/screen/clear.ts', ['const step = c.whole ? OUT_APART : 0;', 'const step = 0;']],
  ['ticked rows that were the last of a bundle leave one after the other', 'lib/screen/clear.ts', ['const step = c.whole ? OUT_APART : 0;', 'const step = OUT_APART;']],
  ['the next bundle comes in over the rows that still leave', 'lib/screen/clear.ts', ['const after = out.length ? LEAVE_ASIDE.ms + (Math.min(out.length, FILE) - 1) * step : 0;', 'const after = 0;']],
  ['a long bundle leaves row by row to its end', 'lib/screen/clear.ts', ['Math.min(i, FILE - 1) * step', 'i * step']],
  ['a long bundle comes in row by row to its end', 'lib/screen/clear.ts', ['(i < FILE ? i : 0) * IN_APART', 'i * IN_APART']],
  ['a great many ticked rows leave with a motion where any other list just goes', 'lib/screen/clear.ts', ['turn.back || (!turn.whole && ids.length > MOST) ? [] : ids', 'turn.back ? [] : ids']],
  ['a whole bundle that z brings back comes in as single rows do', 'lib/screen/list.ts', ['turn.back && !turn.whole ? { out: [], back: ids }', 'turn.back ? { out: [], back: ids }']],
  ["a bundle's last row that z brings back rises like a whole bundle", 'lib/screen/list.ts', ['turn.back && !turn.whole ? { out: [], back: ids } : null', 'null']],
  ['a conversation that is in the next bundle too has one row for both', 'lib/screen/list.ts', ['      if (!wanted.has(id)) continue;\n      el.remove();\n', '      continue;\n      el.remove();\n']],
  ["the chip of its own bundle comes up on a row that leaves, once the header is on the next one", 'lib/screen/list.ts', ['      keepChips(el);\n', '']],
  ['the rows that leave stick out below a short list, and give it a scroll bar', 'lib/screen/list.ts', ['    if (out.length) this.slides?.hold();\n', '']],
  // ---- the buttons in the header ----
  ['"No label" has the two buttons', 'lib/widgets/header.ts', ["b.kind === 'label' && !b.done", "b.kind !== 'inbox' && !b.done"]],
  ['a bundle with nothing left has the two buttons', 'lib/widgets/header.ts', ["b.kind === 'label' && !b.done", "b.kind === 'label'"]],
  ['the buttons are taken off the page and put back each time the header says something else', 'lib/widgets/header.ts', ['if (kid !== this.acts || !clearable(b)) kid.remove();', 'kid.remove();']],
  ['"Trash all" archives', 'lib/widgets/headerActs.ts', ["asks.clear('trash')", "asks.clear('archive')"]],
  ['a click on one of the buttons takes the focus', 'lib/widgets/headerActs.ts', ["  box.addEventListener('mousedown', (e) => e.preventDefault());\n", '']],
  ['the second click of a double click clears the next bundle', 'lib/app/app.ts', ['void (list.unseen || core.clear(op))', 'void core.clear(op)']],
  ['Enter on a button of the header opens the row under the cursor', 'lib/screen/keys.ts', ['closest(`#${PANEL_ID}, #${HOST_ID}`)', 'closest(`#${PANEL_ID}`)']],
  ['the option "go to the next one" is not looked at', 'lib/app/app.ts', ['    () => stored.prefs().autoAdvance,\n', '    () => true,\n']],
  ['the option "go to the next one" is not read', 'lib/app/stored.ts', ['autoAdvance: flag(o.autoAdvance, d.autoAdvance)', 'autoAdvance: d.autoAdvance']],
  ["a second click on the button of a bundle's last row archives the row that comes up under it", 'lib/screen/list.ts', ['if (!op || !this.frame || this.turns.unseen) return;', 'if (!op || !this.frame) return;']],
  // ---- our list in cards ----
  ['the rows of a card are taken to stand right under those of the card before', 'lib/engine/places.ts', ['    if (cards) more += HEAD;\n', '']],
  ['a list whose cards are cut another way counts as the same list', 'lib/engine/places.ts', ['(had.get(id) ?? card) === card);', '(had.get(id) ?? card) === card || had.size > 0);']],
  ['the first row of a card comes into sight without its heading', 'lib/engine/copy.ts', [' (heading || at.top < box.top || at.bottom > bottom)) at.top -= HEAD;', ' at.top > bottom + 1e6) at.top -= HEAD;']],
  ['a row that is in sight moves for its heading when the rows only have to stay where they stand', 'lib/engine/copy.ts', ['row.hasAttribute(FIRST) && (heading || at.top < box.top || at.bottom > bottom)', 'row.hasAttribute(FIRST)']],
  ['the rows in sight are counted as if there were no headings between them', 'lib/engine/copy.ts', ['rowTops(frame.cards, rows.length', 'rowTops(null, rows.length']],
  ['the cards are never told how high a row is', 'lib/engine/copy.ts', ['  root.style.setProperty(ROW_HIGH, `${high}px`);\n', '']],
  ['a card is gone at once when its last row leaves', 'lib/engine/cards.ts', ['      if (leave) this.leaving.set(id, d);\n      else d.el.remove();', '      d.el.remove();']],
  ['a card that left stays on the page, out of sight', 'lib/engine/cards.ts', ['        d.el.remove();\n        this.leaving.delete(id);\n        continue;', '        continue;']],
  ['a card that is leaving counts in how far our list can be scrolled', 'lib/engine/cards.ts', ["      for (const d of this.leaving.values()) d.el.style.display = 'none';\n", '']],
  ['the lower edge of a card jumps when a row leaves it', 'lib/engine/cards.ts', ['    const apart = up !== low;', '    const apart = up !== low && !low;']],
  ['a card that glides takes its lower edge along by as much again', 'lib/engine/cards.ts', ['acts: low ? [low] : [], against: up }', 'acts: low ? [low] : [] }']],
  ['a card is cut off where it will end while the row that left it still shows', 'lib/engine/cards.ts', ['`${Math.max(0, low?.from ?? 0) + Math.max(0, -(up?.from ?? 0))}px`', "'0px'"]],
  ['the room for a heading stays on a row that is not the first of its card any more', 'lib/engine/cards.ts', ['rows[i]!.removeAttribute(FIRST);', '{}']],
  ['the number in the heading of a card stays as it was', 'lib/engine/cards.ts', ['    say(d.count, String(c.rows));', '    if (!d.count.textContent) say(d.count, String(c.rows));']],
  ['a card that is leaving stands in front of the ones that close up over it', 'lib/engine/cards.ts', ['    [...[...this.leaving.values()].map((d) => d.el), ...here].forEach(', '    [...here, ...[...this.leaving.values()].map((d) => d.el)].forEach(']],
  ['a card that comes back stays where it was leaving', 'lib/engine/cards.ts', ["      back.el.style.top = '';\n", '']],
  ['a row that leaves takes the room for the heading along, and shows that much further down', 'lib/engine/slides.ts', ['      el.removeAttribute(FIRST);\n', '']],
  ['a card that has faded shows once more before it is taken away', 'lib/engine/slides.ts', ['top === undefined && !leaves ?', 'top === undefined ?']],
  ['a motion that goes on as it was is begun anew', 'lib/engine/slides.ts', ['      if (was?.length === acts.length && was.every((a, i) => a === acts[i])) continue;\n', '']],
  ['the heading of a card and its lower edge glide each for itself, also where they go the same way', 'lib/screen/motion.ts', ["      const way = ways.get(key) ?? act(", "      const way = act("]],
  ['what is left of the motion of a card stays when another bundle comes on screen', 'lib/screen/list.ts', ['    this.cards?.still();\n', '']],
  ['the user goes to the first row of a card, and its heading stays out of sight', 'lib/screen/list.ts', ['reveal(frame, row, true);', 'reveal(frame, row);']],
  ['a row leaves and another is cut into another card: all of them glide, some to the wrong place', 'lib/screen/list.ts', ['((inPlace && there) || !!turn)', '(there || !!turn)']],
  ['the rows below a card that left close up by a row, and not by the card', 'lib/screen/list.ts', ['spotsOf(ids, cut, stood.high)', 'spotsOf(ids, null, stood.high)']],
  ['a card without a row is drawn all the same', 'lib/screen/list.ts', ['cards?.filter((c) => c.rows) ?? null', 'cards ?? null']],
  ['the rules for the cards are not on the page', 'lib/engine/look.ts', ['${cardsCss()}`;', '`;']],
  // ---- Gmail's theme changed with the tab open ----
  ['a theme picked with the tab open is on nothing of ours until something else is drawn', 'lib/app/app.ts', ['stops.push(onTheme(env, recolor), () => other.stop());', 'stops.push(() => other.stop());']],
  ['the label picker that is open keeps the colours of the theme before', 'lib/app/app.ts', ['    if (stage.dark !== was) core.update(() => {});', '    if (stage.dark !== was) update();']],
  ["Gmail's colours are looked for whenever a style sheet of ours changes", 'lib/engine/theme.ts', ["querySelectorAll<HTMLElement>('style, link')].filter((el) => !el.id.startsWith(OURS));", "querySelectorAll<HTMLElement>('style, link')];"]],
  ["a style sheet of Gmail's that comes in late is not looked at", 'lib/engine/theme.ts', ['[env.frame(fn), ...LOOK_AGAIN_MS.map((ms) => env.after(ms, fn))]', '[env.frame(fn)]']],
  ["a class on Gmail's body is no sign of another theme", 'lib/engine/theme.ts', [" env.attr(doc.body, 'class', changed),", '']],
  ['a colour Gmail had a name for in the theme before stays on our list', 'lib/engine/theme.ts', ['  for (const name of written.get(host) ?? []) if (!wanted.has(name)) host.style.removeProperty(name);\n', '']],
  ['a tab opened on an email is a light one in a dark theme until the inbox was seen', 'lib/screen/stage.ts', ['const view = this.gmail.homeView() ?? mainView(this.doc);', 'const view = this.gmail.homeView();']],
  // ---- another app of Gmail's on show ----
  ["our list goes with Gmail's address, and the plain inbox shows until Meet is there", 'lib/engine/otherApp.ts', ["const still = this.now !== 'other' &&", 'const still = false &&']],
  ['our screen stands in front of Meet for as long as nothing tells that it is there', 'lib/engine/otherApp.ts', [' && env.now() - this.since < GIVE_WAY_MS', '']],
  ["our elements stay in Gmail's row beside Meet, and take its margin", 'lib/screen/stage.ts', ['    leaveRow(this.doc);\n    return null;', '    return null;']],
  ['on the way back from Meet to Sent the panel stands beside what is left of Meet', 'lib/screen/stage.ts', ["    if (app === 'coming' && !g.atHome()) return this.away();\n", '']],
  ['our list comes back from Meet at its top', 'lib/screen/stage.ts', ['    if (this.left !== null) frame.scroller.scrollTop = this.left;\n', '']],
  ['the label picker stays open over Meet', 'lib/app/app.ts', ['    if (mode === null) close();\n', '']],
  ['the email beside our list goes wide before Meet is there', 'lib/screen/stage.ts', ["    if (app === 'leaving' && stood) return stood;\n", '']],
  ["a tab opened on Meet has Gmail's column out of sight", 'lib/app/boot.ts', ['if (!off && !isOtherApp(door.hash())) bootStage(doc);', 'if (!off) bootStage(doc);']],
  // ---- bundles switched off and on ----
  ['a tab loaded with bundles off is blank at first', 'lib/app/boot.ts', ['if (!off && !isOtherApp(door.hash())) bootStage(doc);', 'if (!isOtherApp(door.hash())) bootStage(doc);']],
  ["the button comes into Gmail's bar after the bar was seen without it", 'lib/app/boot.ts', ['const stop = door.grows(place);', 'const stop = (): void => {};']],
  ["with no note at hand, or a wrong one, Gmail's column stays out of sight though bundles are off", 'lib/app/onOff.ts', ['} else if (!on && !started) unmount(doc);', '}']],
  ['the next tab does not know at once that bundles were switched off', 'lib/app/onOff.ts', ['    notes.off.write(!now);\n', '']],
  ['the switch is not kept: the other tabs do not hear of it', 'lib/app/onOff.ts', ['    if (!keeping) keep();\n', '']],
  ['the echo of the press before takes the last one back', 'lib/app/onOff.ts', ['    if (!keeping) set(v !== false);\n  });\n  const untheme', '    set(v !== false);\n  });\n  const untheme']],
  ['a key held down flips the switch again and again', 'lib/app/onOff.ts', ['if (flips && !e.repeat) flip();', 'if (flips) flip();']],
  ['a | that is being typed is taken for the switch', 'lib/app/onOff.ts', ['(e.key === ONOFF_KEY && !elsewhere(doc, e))', 'e.key === ONOFF_KEY']],
  ['Gmail builds its bar anew, and the button is gone', 'lib/app/onOff.ts', ['again = env.after(standInBar(doc, button) ? KEEP_MS : PLACE_MS, place);', 'if (!standInBar(doc, button)) again = env.after(PLACE_MS, place);']],
  ['the button keeps the colours of the theme before for a while', 'lib/app/onOff.ts', ['const untheme = onTheme(env, draw);', 'const untheme = (): void => {};']],
  ['while our screen is on its way out its keys still change mail', 'lib/app/onOff.ts', ['if (!flips && !(going && list && !elsewhere(doc, e))) return;', 'if (!flips) return;']],
  ['switched on while Gmail is on its way from Sent to the inbox, Sent is taken for the inbox', 'lib/app/onOff.ts', ['if (started && between.views) {', 'if (!started) {']],
  ['a tab nobody looks at takes its time to go plain', 'lib/app/onOff.ts', ['app.leave(outside.visible(), () => {', 'app.leave(true, () => {']],
  ['the change made the moment before is lost when bundles go', 'lib/app/leave.ts', ['if (!runner.done || doc.', 'if (doc.']],
  ['of two changes to one email the second is lost when bundles go', 'lib/core/runner.ts', ['return !this.busy && !this.core.commands.awaits((c, ids) => this.near(c, ids, false), (c) => this.slow.has(c.id));', 'return !this.busy;']],
  ['bundles that go wait for a Gmail that does not get there for ever', 'lib/app/leave.ts', ['if (past >= LEAVE_MS || (past', 'if ((past']],
  ['bundles go while Gmail still has something else on show than its inbox', 'lib/app/leave.ts', ['return !ours() || (mainView(doc) === engine.homeView() && pageOf(env.hash()) === 1);', 'return true;']],
  ['a read of the inbox goes on, page after page, while bundles go', 'lib/core/runner.ts', ['    if (this.last) return this.shows === up ? undefined : this.open(up);\n', '']],
  ['a read that was cut short leaves Gmail on its way to a further page', 'lib/app/leave.ts', ["    if (runner.done && ours() && (pageOf(env.hash()) ?? 1) > 1) env.go('inbox');\n", '']],
  ['the label picker stays open until bundles are gone', 'lib/app/leave.ts', ['  app.close();\n', '']],
  ['the panel does not fold away when bundles go', 'lib/app/leave.ts', ['  foldAway(doc);\n', '']],
  ['bundles go before the user has seen the panel fold', 'lib/app/leave.ts', ['past >= (folds ? FOLDED_MS : 0)', 'past >= 0'], ['env.after(folds ? FOLDED_MS : 0, look)', 'env.after(0, look)']],
  ['Gmail does not hear that its column is as wide as before', 'lib/app/leave.ts', ['    measured(env);\n', '']],
  ['Gmail hears it once only, before everything stands', 'lib/engine/turn.ts', ['  return env.after(MEASURE_MS, () => resized(env.doc));', '  return () => {};']],
  ["switched on, Gmail's own page is blank until ours can stand there", 'lib/screen/stage.ts', ["return this.byHand ? 'native' : 'boot';", "return 'boot';"]],
  ['switched on, the panel is there before anything can stand beside it', 'lib/screen/stage.ts', ['      this.early = true;\n      return', '      return']],
  ["switched on, what is beside the panel is not held where Gmail had it, and jumps", 'lib/engine/turn.ts', ['  for (const el of beside) el.style.transform = from;\n', '']],
  ['switched on and off again in the middle of the motion, Gmail\'s column stays aside', 'lib/screen/stage.ts', ['    this.coming?.();\n', '']],
  ['the panel stays in front of what is beside it once that has come out', 'lib/engine/turn.ts', ["    panel.style.removeProperty('z-index');\n", '']],
  ['stopped, a value of ours stays on the root of the page', 'lib/screen/stage.ts', ["if (style[i]?.startsWith('--tidings-'))", "if (style[i] === '--tidings-card')"]],
  ['the button is made anew whenever it is drawn, and blinks', 'lib/widgets/onOff.ts', ["let path = host.shadowRoot?.querySelector('path');", "let path = null as Element | null | undefined;"]],
  ["in a tab loaded with bundles off nothing is known of the view that was on show before the user went elsewhere", 'lib/engine/between.ts', ["    if (!this.moving && !this.still?.isConnected) this.still = mainView(this.env.doc);\n", '']],
];

mutate(
  MUTANTS,
  [
    ['lib/widgets', {}],
    ['lib/screen', {}],
    ['lib/app', {}],
    ['lib/engine', {}],
    ['lib/fakepage', { TIDINGS_PAGE_SEEDS: SEEDS }],
  ],
  !!process.env.TIDINGS_BOTH,
);
