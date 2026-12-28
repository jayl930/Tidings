<p align="center">
  <img src="docs/brand/tidings-icon.svg" width="72" alt="Tidings icon">
</p>

<h1 align="center">Tidings for Gmail™</h1>

<p align="center"><b>Your Gmail inbox, bundled by label. Clear it with arrow keys.</b></p>

<p align="center">
  <a href="https://get-tidings.vercel.app">Website</a> ·
  <a href="#install">Install</a> ·
  <a href="#keyboard-shortcuts">Shortcuts</a> ·
  <a href="PRIVACY.md">Privacy</a>
</p>

<p align="center">
  <a href="https://github.com/jayl930/Tidings/actions/workflows/ci.yml"><img src="https://github.com/jayl930/Tidings/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT license"></a>
</p>

<p align="center">
  <img src="docs/screenshots/shot-1-bundles.png" width="860" alt="Tidings adds a bundles panel inside Gmail: the inbox grouped by label">
</p>

Tidings adds a bundles panel right inside Gmail. Your labels become bundles, Home gathers what needs you today, and the arrow keys take you from bundle to list to email and back. Clear a whole bundle with one key and the next one is ready.

Runs entirely in your browser: no sign-up, no server, no Gmail API. [Privacy policy](PRIVACY.md)

## What it does

<table>
<tr>
<td width="50%"><img src="docs/screenshots/shot-2-home.png" alt="Home: Starred and Important in one view"></td>
<td width="50%"><img src="docs/screenshots/shot-3-keys.png" alt="Arrow keys move between bundles, the list and the open email"></td>
</tr>
<tr>
<td><b>Start every day at Home.</b> Starred and Important in one calm view, and any other Gmail search you add in Settings.</td>
<td><b>Fly through mail with arrow keys.</b> Bundles, list and email, all without touching the mouse.</td>
</tr>
<tr>
<td><img src="docs/screenshots/shot-4-inbox-zero.png" alt="Inbox zero after clearing bundles with e"></td>
<td><img src="docs/screenshots/shot-5-private.png" alt="Private by design: everything happens inside your Gmail tab"></td>
</tr>
<tr>
<td><b>Inbox zero, one bundle at a time.</b> <kbd>e</kbd> on a bundle in the panel clears it, and the next one is ready. Undo anytime.</td>
<td><b>Private by design.</b> Your email stays in your Gmail tab. Nothing is sent to us or anyone else.</td>
</tr>
</table>

- **Bundles by label.** Pin the ones you care about, hide the rest, and see how many are new.
- **Gmail stays Gmail.** Its reader, split pane, menus and shortcuts keep working, and the list looks and acts like its own.
- **Back goes back.** The browser's Back leads through the bundles you went to, and a tab you reload comes up on the one you were on.
- **Room to read.** In Gmail's right split, an open email goes up to the top of the card, and the bundle's title and Gmail's toolbar stay over the list.
- **Every account.** Each Gmail account you open gets its own bundles and settings.
- **One switch off.** <kbd>Shift</kbd>+<kbd>&#92;</kbd> or the layers button turns Tidings off and gives you plain Gmail.
- **A way back.** "Use the earlier version" in Settings (General) brings back the Tidings from before the new list. Gmail tabs that are open change when you reload them.

## Install

Tidings is coming to the Chrome Web Store. Until then, download `tidings-main.zip` from the
[latest release](https://github.com/jayl930/Tidings/releases/tag/main-latest), unzip it, and load it as shown in
[Load a build by hand](#load-a-build-by-hand).

## Keyboard shortcuts

| Where | Key | Does |
|---|---|---|
| List | ↑ ↓ | Move the cursor (in Home, in the order the sections show) |
| List | → / Enter | Open the email |
| List | ← | Go to the bundles panel |
| List | e | Archive the email under the cursor (Gmail alone needs `x` first). In Home, a label or a search the row stays and only its Inbox chip goes |
| List or open email | d / `#` | Move the email under the cursor (or the open one) to Trash. Gmail's own `d` (compose in a new tab) never runs |
| Panel | e | Archive the whole bundle under the cursor, all of it, however long: its rows slide out, the bundle folds out of the panel, and the next bundle with mail rises in. Gmail's Undo / `z` brings it back |
| Panel | d | Same, but moves the bundle's mail to Trash (for newsletters and ads). Undo / `z` brings it back |
| List or open email | l | Labels: a box opens over the list for the mail under the cursor (no tick needed), the ticked mails, or the open email. Type to find a label, Enter adds or takes it off at once, Esc closes |
| Pinned bundle | v | View all: every conversation with the bundle's label, archived ones too, in one list that goes on as you scroll. The header says "All mail" and hides Archive all / Trash all. v again (or the lit View all icon) goes back, and so does Esc from the list. On an open email or ticked rows, `v` stays Gmail's Move to |
| Anywhere | z | Undo the last change, one after the other. Rows that were ticked come back ticked |
| Anywhere | The browser's Back / Forward | Back to the bundle or screen you were on before, with the cursor on the same mail, and forward again. With an email open, Back closes it |
| Panel | r | Refresh: ask Gmail for new mail and re-read every inbox page. Gmail's own refresh button above the list does the same |
| Open email, right split | ↑ ↓ | Next / previous email in the same pane (the pane stays). The cursor glides along and the next email rises in; held or pressed quickly, only the email you stop on is marked read. At the first or last email it gives a small bounce |
| Open email, right split | Space / Shift+Space | Page down / up through the email |
| Open email, full view | ↑ ↓ | Scroll |
| Open email | ← / Esc | Close it, back to where you were |
| Panel | ↑ ↓ Home End | Move (the list follows) |
| Panel | → / Enter | Into the list |
| Panel | p | Pin / unpin |
| Panel | ? | Keyboard shortcuts |
| Anywhere | \ | Collapse / expand the panel |
| Anywhere | Shift+\ | Bundles on / off (same as the layers button left of Gmail's ? in the top bar). Off = plain Gmail: no panel, no Home, none of these keys. Every Gmail tab follows, and it stays off after a reload |

In Trash and Spam, e is Gmail's own, and `#` and d do nothing: there Gmail would delete for good. The keys work while the bundles refresh, too. All other Gmail keys (`x`, `s`, `Shift+I`…) work as usual in the list. Keys can be turned off one by one in Settings (panel footer ··· → Settings).

## For developers

Tidings for Gmail™ is a Chrome extension (Manifest V3). It adds its panel beside Gmail's own thread list and reader, and reads everything from the signed-in Gmail tab.

Stack: [WXT](https://wxt.dev) + TypeScript + Preact. Permissions: `storage`
and `https://mail.google.com/*` only.

### Load a build by hand

1. Get a build: either `npm run build` (output in `.output/chrome-mv3`) or
   unzip `tidings-main.zip` from the
   [latest release](https://github.com/jayl930/Tidings/releases/tag/main-latest).
2. Open `chrome://extensions`, turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose the `chrome-mv3` folder (or the unzipped
   folder, the one that holds `manifest.json`).
4. Open or reload Gmail.

To update: replace the folder's contents, then click the reload arrow on the
extension's card in `chrome://extensions` and reload Gmail.

### Develop

```sh
npm install
npm run dev      # opens Chrome with the extension and hot reload
npm run build    # production build
npm run compile  # type-check
npm test         # unit tests
npm run e2e      # e2e scripts on a fake Gmail page (after build)
npm run check    # all of the above, what CI runs
```

The version is set by the build (see `wxt.config.ts`); don't edit it by hand.

### Layout

- `entrypoints/gmail.content/` — starts the new structure in Gmail's tab (`lib/app/`),
  or the earlier one, whose UI it mounts in Shadow DOM.
- `entrypoints/gmail-main.content.ts` — tiny page-world helper that sends
  keys to Gmail the way Gmail expects them.
- `lib/gmail-dom/`, `lib/keys/`, `lib/bundles/`, `lib/home/`, `ui/` — the earlier
  structure, for whoever asked for it (`lib/app/flag.ts`). `lib/gmail-dom/` is the
  only code of it that knows Gmail's markup. (`ui/options/` is for both.)
- `lib/probe/` — debug checks against real Gmail (debug mode only).
- `lib/core/` — the core of the new structure, which everybody gets (see
  `lib/app/`): what Tidings knows about the mail and what it has
  asked Gmail to do, which bundles the panel lists and in what order
  (`panel.ts`), which one is on screen and whether the keys are with the
  panel or with the list. Plain TypeScript: no page, no timers.
- `lib/sim/` — a model of Gmail that the core is tested against with random
  keys (part of `npm test`; `TIDINGS_SEEDS=500 npx vitest run lib/sim` runs
  more). `node lib/sim/mutants.mjs` breaks the core on purpose, one way at a
  time, and checks that a test notices each.
- `lib/engine/` — the engine of the new structure: the only
  code that reads Gmail's page and makes Gmail do something, and the only code
  that knows Gmail's markup (also for the copies our own list is made of:
  `copy.ts`, `column.ts`). It reads Gmail's lists, opens and closes emails, and
  changes mail with Gmail's own buttons and menus. The page,
  timers and the browser come to it through one door
  (`env.ts`; in Gmail's tab that is `browser.ts`).
- `lib/widgets/` — what the new structure draws itself: the panel of bundles
  (`panel.ts`) with what moves in it (`moves.ts`), the names beside its rail
  (`railTip.ts`) and the menu and the sheet of keys at its foot (`more.ts`),
  what of all this stands there in the first frame of a tab (`early.ts`),
  the header of the bundle on screen (`header.ts`), the sign that the inbox is
  being read (`spinner.ts`), the card that says that Gmail's shortcuts are off
  (`keysCard.ts`) and the label picker (`picker.ts`). Plain DOM in a
  shadow root, drawn from the state they are handed; they know nothing of
  Gmail, of the engine or of the keys.
- `lib/screen/` — the screen of the new structure: our own
  list in front of Gmail's column (`list.ts`), the panel and the header around
  it (`around.ts`), what folds the panel (`fold.ts`), its menu (`more.ts`),
  what is on show at any moment (`stage.ts`) and the keys. What every key does
  is one table (`keyTable.ts`, whose head says how to add one;
  `keyTable.test.ts` lists what each of them does everywhere), and `keys.ts`
  takes them from Gmail. The screen is drawn from the core in one go whenever
  something changed, and knows none of Gmail's markup.
  The label picker is there too (`picker.ts`: open, close and its keys;
  `picking.ts`: what it is about and what a label picked does).
- `lib/app/` — the new structure put together (`app.ts`: core, engine, screen,
  and when Gmail's list is brought up to date by itself; `boot.ts`: its first
  moment in a tab, before anything can be asked: it goes by how the screen
  stood last, `firstLook.ts`;
  `outside.ts`: what it hears of the tab; `stored.ts`: what
  the user set, read and kept where the earlier structure keeps it, `item.ts`:
  so that nothing else there is lost; `steps.ts`: the browser's Back and Forward
  through our screens, `lastView.ts`: the one a tab is on after a reload;
  `width.ts`: the panel's edge while it is dragged; `labelLog.ts` and `inboxNote.ts`: the label log and the last look at
  the inbox, for the options page; `elsewhere.ts`: mail changed on the phone or in
  another tab, which the numbers in Gmail's menu tell of; `sorting.ts`: the way to Gmail's filters for
  `lib/sort/`, which both structures share) and the switch
  between the new structure and the earlier one (`flag.ts`). A tab runs the new
  one unless the earlier one was asked for, and never both.
  For one tab: `sessionStorage['tidings-v2'] = '0'` in the Gmail tab, then
  reload (`'1'` is the new one whatever the browser says, `'none'` runs neither
  in that tab: Gmail as it is, to measure against). For the browser it is "Use
  the earlier version" on the options page (`earlier.ts`), or
  `localStorage['tidings-v2'] = '0'` by hand.
- `lib/fakepage/` — Gmail's page for tests, drawn the way real Gmail was seen
  to draw its own (`page.ts`). The engine and the screen are tested against it
  scene by scene (`lib/engine/*.test.ts`, `lib/screen/screen.test.ts`) and
  with random use, where what is in sight is checked at every single moment
  of a run (part of `npm test`; `TIDINGS_PAGE_SEEDS=300 npx vitest run
  lib/fakepage` runs more, `TIDINGS_FROM=301` the next ones; a few hundred
  runs at a time, they take memory).
  `node lib/fakepage/mutants.mjs` breaks the engine on purpose, as above, and
  `node lib/screen/mutants.mjs` the screen.
  The same page runs in a real tab for the browser tests of the new structure
  (`e2e/v2-*.mjs`; `e2e/v2/gmail.ts` hands it the browser's document, address
  and timers, `e2e/lib/v2.mjs` bundles it and loads the extension beside it).
  One of them reads what the browser really painted, frame by frame
  (`e2e/v2-frames.mjs`, `e2e/lib/frames.mjs`): a list that is painted empty
  for one frame shows in nothing the page says of itself. Another is a user in
  a hurry: random keys at the pace of someone quick, with every frame looked at
  (`e2e/v2-hammer.mjs`, `e2e/lib/eyes.mjs`; it runs one seed, and
  `HAMMER="7,300,split,paged"` before it runs another, longer). Another holds the
  label picker against the one of the earlier structure, element by element
  (`e2e/v2-picker.mjs`, with ours in a page of its own: `e2e/v2/picker.ts`).
- `ui/` — Preact components and design tokens.

### The long checks

Do the tests notice when something breaks? The three lists of breakages
(`lib/sim/mutants.mjs` for the core, `lib/fakepage/mutants.mjs` for the
engine, `lib/screen/mutants.mjs` for the screen) answer that, and random use
over many seeds looks for what no test has thought of. Both take long, so
they run several at once, each in a copy of the tree of its own
(`lib/sim/parallel.mjs`): the code can be worked on meanwhile.

```sh
npm run breakages                       # all three lists
npm run breakages:screen                # one of them (:core, :engine, :screen)
npm run breakages:screen -- --only=3,12-20   # only these numbers of it
npm run random -- 301 300               # random use of the whole stack, seeds 301 to 600
npm run breakages -- --part=3/20 --list # what the third of twenty machines would run (without --list: runs it)
```

Each line says which test noticed the breakage first. `NO TEST NAMED` means
that the code did not even load, or threw outside of any test;
`lib/sim/mutate.mjs` says what counts as noticed and what does not. Whatever
noticed a breakage is run once more without it: a test that fails anyway, or is
too slow for the machine, counts for nothing.
`node lib/screen/mutants.mjs 12` still runs a list in a row, in the tree
itself: leave the code alone while it does.

How many run at once can be given as the last number (`npm run
breakages:screen -- 2`, `npm run random -- 301 300 2`). By default it is one
less than the machine has cores, three at most, and fewer when less than 4 GB
of memory is free for each. Do not ask for more: a test that is slow fails by
its time limit, and has to be run again.

On GitHub all of it runs on 20 machines at once, each with a part of the lists
and seeds of its own (`.github/workflows/long-checks.yml`): give the pull request
the label `long checks`, or start "Long checks" by hand under Actions, where the
seeds can be chosen. Each machine's page ends with the breakages no test noticed
and the seeds that failed.

Green means that everything was run. A machine has 90 minutes: a run that is
given `--minutes=57` stops by itself when they are over, names what it did not
get to ("NOT RUN, for the time was over") and is red for it. A seed that only ran
out of time is run again by itself first, and then listed as
"DID NOT END IN TIME" if it still does not end.

`lib/sim/caught.json` says of each breakage, by its words, which test caught it
last time and how many seconds that took. That test alone is tried first, then its
file, then the files that caught others like it, and the parts are dealt out by
the seconds, so that all machines end at about the same time. An entry it does not
know, or knows wrongly, only takes longer (minutes, where the rest takes seconds):
bring it up to date after each run, by giving it the logs:

```sh
node lib/sim/parallel.mjs learn part-1.log part-2.log
```

### Rules for the keyboard layer of the earlier structure

(Those of the new one are in the heads of `lib/screen/keys.ts` and `keyTable.ts`.)

- Listen after Gmail (window, bubble phase). Claim a key in the capture phase
  only where Gmail would misuse it (← → ↑ ↓ Esc on the list and open email,
  e, d, # and l in the list; Shift+E / Shift+D are swallowed so Gmail never reads them as e), never in fields, menus or dialogs.
- Never act inside text fields, compose, search, menus or dialogs.
- Never reorder or hide Gmail's rows.

### Smoke test without Gmail

`e2e/fake-gmail.html` is a tiny stand-in for Gmail's markup and shortcuts, for the
scripts of the earlier structure (all but `e2e/v2-*.mjs`; `e2e/lib/close-welcome.mjs`
asks for it by name).
`node e2e/smoke.mjs .output/chrome-mv3 e2e/fake-gmail.html <shots-dir>` loads
the built extension in headless Chrome against it (needs `playwright`). It
proves mounting, layout, grouping and the arrow-key flow, not Gmail itself.
`node e2e/run-all.mjs` runs every script; `--jobs=2` runs 2 at a time and
`--shard=2/10` one of 10 parts of about equal time (CI runs all 10 at
once, balanced by `e2e/timings.json` and by what else each part runs). For real Gmail, set
`localStorage['gb-debug'] = '1'` in the Gmail tab and reload: a debug trace
goes to the console and a "Bundles probe" pill (checks, reload) appears.

### Label corrections log

When you change a conversation's labels in Gmail (label menu, Move to, the chips on an open email), the panel records it: date, sender, subject, labels before and after, what was added and removed, and a link to the mail. Changes to one conversation within 5 minutes merge into one entry; one that is undone is dropped. The extension's own label fixes are not logged. `seen` is `live` when the change happened on screen, `later` when it was found changed since the last visit (phone, filter, another tab). Open it in Settings (panel footer ··· → Settings → Label log) and download CSV or JSON, or copy JSON. Stored on this computer, per Gmail account.

## Contributing

Issues and pull requests are welcome. Keep pull requests small and focused, and make sure `npm run check` passes.

## License

[MIT](LICENSE)

---

Gmail is a trademark of Google LLC. Tidings is not made or endorsed by Google.
