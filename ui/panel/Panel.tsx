import { Fragment } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { batch, useSignal, useSignalEffect } from '@preact/signals';
import type { Bundle } from '../../lib/bundles/group';
import { askedElsewhere, endPreview, go, goBundle, pendingKey, previewBundle, searchHash } from '../../lib/gmail-dom/nav';
import { openCompose } from '../../lib/gmail-dom/compose';
import { focusGmailList } from '../../lib/keys/controller';
import { afterReplySaved } from '../../lib/keys/replyDraft';
import { archiveBundle, deleteBundle, onBackToCleared } from '../../lib/keys/bundleArchive';
import { labelWhatIsShown } from '../../lib/keys/labelPicker';
import { isGoKey } from '../../lib/keys/goPrefix';
import { refreshBundles } from '../../lib/keys/inboxScan';
import { KEYS, keyOn } from '../../lib/keys/catalog';
import { accountKey } from '../../lib/persist';
import { dbg, slow } from '../../lib/debug';
import { activeKey, allKey, shownKey, bundles, inboxRows, inboxTotal, inboxUnread, leaving, scanning, inboxSeenAt, dragWidth, panelEngaged, prefs, railMode, registerPanelFocus, settings, togglePanel, zone } from '../../lib/state';
import { shortcutsOff, turnOnShortcuts } from '../../lib/gmail-dom/shortcuts';
import { hideRailTip, showRailTip } from './railTip';
import { plainChip } from './swatch';

const MIN_W = 208;
const MAX_W = 440;

let settleTimer: ReturnType<typeof setTimeout> | undefined;
/** A bundle picked in the panel is still being watched until Gmail stays on it. */
let settling = false;
/** The last press anywhere: a click elsewhere is the user going somewhere, not Gmail. */
let pointerAt = 0;

/**
 * Go to a bundle. Gmail can finish an earlier navigation after a later one
 * and put its hash back, so check once it settles and go again if needed.
 * Gmail did that even after it had shown the bundle for a moment: the list
 * and header went back to the bundle passed over, the panel's highlight
 * stayed on the one picked (Jay 2026-12-17). So keep watching a little while
 * after it lands, unless the user goes somewhere else themselves.
 */
function open(b: Bundle, cursorNow: () => string | null = () => b.key) {
  dbg('open', b.key);
  // Q102: a reply or forward box under the open email that Gmail still has to
  // save sent Gmail back to an old search a moment after the bundle's list
  // came (live 2026-12-20: f, then a bundle click landed on the last search
  // typed in the box). Same as closing the email (Q58): the user's new box
  // with nothing typed is discarded, typing is saved first; then go.
  afterReplySaved(() => openNow(b, cursorNow), () => cursorNow() === b.key);
}

function openNow(b: Bundle, cursorNow: () => string | null) {
  const hash = searchHash(b.query);
  goBundle(hash, b.key);
  clearTimeout(settleTimer);
  settling = true;
  const at = Date.now();
  let tries = 0;
  let landedAt = 0;
  let landedOnce = false;
  const done = () => {
    settling = false;
    recheck();
  };
  const check = () => {
    const k = activeKey.peek();
    // The user went somewhere that is not a bundle, clicked somewhere, or the
    // panel moved on by itself (e / d cleared the bundle): leave it.
    if (k === null || pointerAt > at || cursorNow() !== b.key) return done();
    if (k === b.key) {
      landedAt ||= Date.now();
      landedOnce = true;
      if (Date.now() - landedAt >= 2500) return done();
      settleTimer = setTimeout(check, 250);
      return;
    }
    // Still waiting its turn behind the list Gmail is loading.
    if (pendingKey() === b.key) {
      settleTimer = setTimeout(check, 250);
      return;
    }
    /*
     * We went on ourselves: e on the bundle's last email within ~3s of picking
     * it. The highlight follows a moment after, and a look right in between, as
     * after a busy moment of Gmail's, took Gmail back to the emptied bundle
     * ("No messages matched", nothing lit; QA 2026-12-23, Q288).
     */
    if (askedElsewhere(hash)) return done();
    if (++tries > 3) return done();
    dbg('settle: Gmail is on', k, '→ back to', b.key);
    landedAt = 0;
    // Straight there once it had landed: the list Gmail put back is not one it is still loading for us.
    if (landedOnce) go(hash);
    else goBundle(hash, b.key);
    settleTimer = setTimeout(check, 700);
  };
  settleTimer = setTimeout(check, 700);
}

/** Something of ours takes Gmail elsewhere (e / d on a bundle): stop watching the last pick. */
function stopSettle() {
  clearTimeout(settleTimer);
  settling = false;
}

/** Set by the panel: line its highlight up with the bundle on screen once nothing is on the way. */
let recheck: () => void = () => {};

export function Panel() {
  const renderAt = performance.now();
  useLayoutEffect(() => slow('panel render', renderAt));
  const list = bundles.value;
  const rail = railMode.value;
  // Folding to the rail or back is one frame (the column glides, not the
  // panel): the rows take their new look at once. Without this, their
  // hover/selection fades ran across the switch: on fold every chip showed
  // its full label colour and faded out, on unfold the open row's highlight
  // faded in late (live 2026-12-16). 'snap' stays two frames.
  const [settledRail, setSettledRail] = useState(rail);
  const snap = settledRail !== rail;
  useEffect(() => {
    if (!snap) return;
    let id = requestAnimationFrame(() => (id = requestAnimationFrame(() => setSettledRail(rail))));
    return () => cancelAnimationFrame(id);
  }, [rail, snap]);
  // The rail's name tooltip lives outside the panel: never leave it behind.
  useEffect(() => hideRailTip, [rail]);
  // A bundle that was just archived folds out where it stood instead of vanishing.
  const gone = leaving.value;
  const ghost = gone && Date.now() - gone.at < 900 && !list.some((x) => x.key === gone.bundle.key) ? gone : null;
  const shown: { b: Bundle; ghost: boolean }[] = list.map((b) => ({ b, ghost: false }));
  if (ghost) shown.splice(Math.min(ghost.index, shown.length), 0, { b: ghost.bundle, ghost: true });
  useEffect(() => {
    if (!gone) return;
    const t = setTimeout(() => {
      if (leaving.peek() === gone) leaving.value = null;
    }, 900);
    return () => clearTimeout(t);
  }, [gone]);
  // A bundle that comes back (Undo after Shift+E, new mail with a new label)
  // folds in where it belongs, rather than pushing the rows below down at
  // once (QA 2026-12-12). Not on the first list.
  const seenKeys = useRef<Set<string> | null>(null);
  const arrived = useRef(new Map<string, number>());
  if (list.length) {
    const now = Date.now();
    if (seenKeys.current) for (const b of list) if (!seenKeys.current.has(b.key) && !(ghost && ghost.bundle.key === b.key)) arrived.current.set(b.key, now);
    seenKeys.current = new Set(list.map((b) => b.key));
    for (const [k, t] of arrived.current) if (now - t > 600) arrived.current.delete(k);
  }
  const cursor = useSignal<string | null>(activeKey.value);
  const cur = () => cursor.peek();
  const listRef = useRef<HTMLDivElement>(null);
  const navTimer = useRef<ReturnType<typeof setTimeout>>();
  // The bundle an arrow key moved to, until Gmail is sent there.
  const navWaiting = useRef<Bundle | null>(null);
  const [focused, setFocused] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [more, setMore] = useState(false);
  /*
   * Gmail focuses its cursor row whenever a list renders. While the user is
   * moving through bundles with the keyboard, take focus back, unless they
   * clicked somewhere in the meantime.
   */
  const holdUntil = useRef(0);
  /**
   * Right after ← asked for the panel: Gmail may still focus its next row a
   * moment later (an e just before ← removes the row ~150ms on), which would
   * send the next ↓ to Gmail's list. Only a row of Gmail's list is taken back.
   */
  const rowHoldUntil = useRef(0);
  useEffect(() => {
    const onPointer = (e: PointerEvent) => {
      pointerAt = Date.now();
      holdUntil.current = 0;
      rowHoldUntil.current = 0;
      // A click elsewhere while passing over bundles: stay where Gmail is, don't go on.
      if (listRef.current && !e.composedPath().includes(listRef.current)) {
        clearTimeout(navTimer.current);
        navWaiting.current = null;
        endPreview();
      }
    };
    const onFocusIn = (e: FocusEvent) => {
      const list = listRef.current;
      if (!list || e.composedPath().includes(list)) return;
      const t = e.target as Element | null;
      const listRow = Date.now() < rowHoldUntil.current && !!t?.closest?.('div[role="main"]');
      if (Date.now() > holdUntil.current && !listRow) return;
      dbg('focus stolen by', (e.target as HTMLElement)?.tagName, '→ taking it back');
      list.focus({ preventScroll: true });
    };
    document.addEventListener('pointerdown', onPointer, true);
    document.addEventListener('focusin', onFocusIn, true);
    return () => {
      document.removeEventListener('pointerdown', onPointer, true);
      document.removeEventListener('focusin', onFocusIn, true);
    };
  }, []);

  // Undo of a clear went back to that bundle: the cursor goes with it.
  useEffect(() => onBackToCleared((k) => {
    cursor.value = k;
  }), []);

  // Follow Gmail when the user navigates there by other means.
  useSignalEffect(() => {
    const k = shownKey.value;
    if (k && zone.peek() !== 'panel') {
      dbg('cursor follows Gmail', k);
      cursor.value = k;
    }
  });

  /*
   * In the panel the highlight is the cursor, which Gmail doesn't move. If
   * Gmail ends up on another bundle with nothing of ours on the way (no
   * arrow step waiting, no pick waiting its turn, no pick being watched),
   * the highlight goes to the bundle on screen: never one bundle lit and
   * another's mail below it (Jay 2026-12-17).
   */
  const lineUp = useRef<ReturnType<typeof setTimeout>>();
  /** e / d on a bundle is moving the panel on by itself. */
  const clearing = useRef(false);
  useEffect(() => {
    const run = () => {
      clearTimeout(lineUp.current);
      lineUp.current = setTimeout(() => {
        const k = shownKey.peek();
        if (!k || k === cursor.peek() || zone.peek() !== 'panel') return;
        if (navWaiting.current || pendingKey() || settling || clearing.current) return;
        dbg('cursor lines up with Gmail', cursor.peek(), '→', k);
        cursor.value = k;
      }, 400);
    };
    recheck = run;
    const off = shownKey.subscribe(() => run());
    return () => {
      off();
      clearTimeout(lineUp.current);
      recheck = () => {};
    };
  }, []);

  /** Where the cursor's bundle was in the panel, for when it is gone. */
  const lastAt = useRef(0);
  const curAt = list.findIndex((b) => b.key === cursor.value);
  if (curAt >= 0) lastAt.current = curAt;
  const moveRef = useRef<(delta: number) => void>(() => {});

  // The keyboard layer asks for focus (← from the list).
  useEffect(() => {
    registerPanelFocus(({ fromList, step }) => {
      // The bundle on screen (a clicked one can show while Gmail still loads
      // another), so e / d here act on what the user sees.
      const now = bundles.peek();
      const k = shownKey.peek() ?? cursor.peek();
      const here = now.some((b) => b.key === k);
      // Its bundle was emptied and is gone from the panel: the one now in its place.
      cursor.value = here ? k : (now[Math.min(lastAt.current, now.length - 1)]?.key ?? null);
      dbg('panel focus requested, cursor', cursor.peek());
      rowHoldUntil.current = fromList ? Date.now() + 1200 : 0;
      listRef.current?.focus({ preventScroll: true });
      if (step) moveRef.current(here ? step : 0);
    });
    return () => registerPanelFocus(null);
  }, []);

  /*
   * Keep the cursor row in view, by where it stands in the list and not where it shows:
   * below a bundle just cleared it still glides up from its old place, and brought into
   * view there the whole panel jumped 20-35px first (live 2026-12-23, 3 of 3, Q298).
   */
  useEffect(() => {
    const box = listRef.current;
    const el = box?.querySelector<HTMLElement>(`[data-key="${CSS.escape(cursor.value ?? '')}"]:not(.leaving)`);
    if (!box || !el) return;
    const top = el.offsetTop - (el.offsetParent === box ? 0 : box.offsetTop);
    if (top < box.scrollTop) box.scrollTop = top;
    else if (top + el.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = top + el.offsetHeight - box.clientHeight;
  }, [cursor.value]);

  const move = (delta: number | 'first' | 'last') => {
    if (!list.length) return;
    const i = list.findIndex((b) => b.key === cursor.value);
    const n =
      delta === 'first' ? 0 : delta === 'last' ? list.length - 1 : Math.min(list.length - 1, Math.max(0, (i < 0 ? 0 : i) + delta));
    const b = list[n]!;
    dbg('move', delta, cursor.peek(), '→', b.key, 'i', i);
    cursor.value = b.key;
    holdUntil.current = Date.now() + 2500;
    clearTimeout(navTimer.current);
    navWaiting.current = null;
    // Its rows and header show now, with the highlight; Gmail follows when the user stops.
    previewBundle(searchHash(b.query), b.key);
    navWaiting.current = b;
    navTimer.current = setTimeout(() => {
      navWaiting.current = null;
      holdUntil.current = Date.now() + 2500;
      open(b, cur);
    }, 200);
  };
  moveRef.current = move;

  const enter = () => {
    const b = list.find((x) => x.key === cursor.value);
    dbg('enter', cursor.value, 'active', activeKey.value);
    if (!b) return;
    clearTimeout(navTimer.current);
    navWaiting.current = null;
    holdUntil.current = 0;
    rowHoldUntil.current = 0;
    if (activeKey.value !== b.key) open(b, cur);
    focusGmailList();
  };

  const togglePin = (b: Bundle) => {
    if (b.kind !== 'label' || !b.label) return;
    const s = settings.value;
    // In parent mode a pinned sublabel pins its top bundle, so unpin those too.
    const mine = (p: string) => p === b.label || (s.nested === 'parent' && p.startsWith(b.label + '/'));
    const pinned = b.pinned ? s.pinned.filter((p) => !mine(p)) : [...s.pinned, b.label!];
    settings.value = { ...s, pinned };
  };

  const onKeyDown = (e: KeyboardEvent) => {
    dbg('panel key', e.key, 'cursor', cursor.peek());
    // g then a letter is Gmail's go-to (g d Drafts): d here trashed the whole bundle (Q55).
    if (e.ctrlKey || e.metaKey || e.altKey || isGoKey(e)) return;
    const handled = () => {
      e.preventDefault();
      e.stopPropagation();
    };
    // The shortcut sheet is open: ? and Esc close it, nothing else acts behind it (QA D53).
    if (sheet && e.key !== '?' && e.key !== 'Escape' && e.key !== 'Tab') return handled();
    switch (e.key) {
      case 'ArrowDown':
      case 'j':
        handled();
        return move(1);
      case 'ArrowUp':
      case 'k':
        handled();
        return move(-1);
      case 'Home':
        handled();
        return move('first');
      case 'End':
        handled();
        return move('last');
      case 'ArrowRight':
      case 'Enter':
        handled();
        return enter();
      case '?':
        handled();
        setSheet((v) => !v);
        return;
      case '\\':
        // Collapse / expand from the panel too, as from the list (QA 2026-12-12:
        // the key layer leaves events from inside the panel to the panel).
        if (e.shiftKey || !keyOn('collapse')) return;
        handled();
        togglePanel();
        return;
      case 'Escape':
        handled();
        if (sheet) return setSheet(false);
        if (more) return setMore(false);
        holdUntil.current = 0;
        rowHoldUntil.current = 0;
        return focusGmailList();
      case 'p': {
        handled();
        if (!keyOn('pin')) return;
        const b = list.find((x) => x.key === cursor.value);
        if (b) togglePin(b);
        return;
      }
      case 'E':
      case 'D':
        // Shift+E / Shift+D are gone: e and d here already clear the bundle.
        handled();
        return;
      case 'e':
      case 'd': {
        // In the panel, e and d act on the bundle under the cursor, as a whole.
        handled();
        if (e.shiftKey) return; // Shift+E with Caps Lock on comes as a shifted lower-case e
        if (!keyOn(e.key === 'd' ? 'trashBundle' : 'archiveBundle')) return;
        const b = list.find((x) => x.key === cursor.value);
        if (!b || b.kind === 'home') return;
        // Keep the keyboard here while Gmail re-renders, then follow to the next bundle.
        holdUntil.current = Date.now() + 8000;
        // Move to the next bundle as soon as Gmail has taken the key, not when its list has loaded.
        const onNext = (n: { key: string } | null) => {
          if (n) cursor.value = n.key;
        };
        clearing.current = true;
        stopSettle();
        void (e.key === 'd' ? deleteBundle(b, { onNext }) : archiveBundle(b, { onNext }))
          .then((r) => {
            if (r?.next) cursor.value = r.next.key;
            holdUntil.current = Date.now() + 2500;
          })
          .finally(() => {
            clearing.current = false;
            recheck();
          });
        return;
      }
      case 'l':
        // l with the keyboard (or the last click) in the panel: label the open
        // email, or Gmail's cursor row. It went to Gmail, which opened its own
        // label menu on an open email and did nothing in the list (Jay 2026-12-16).
        handled();
        if (keyOn('label')) labelWhatIsShown();
        return;
      case 'r': {
        handled();
        if (!keyOn('refresh')) return;
        // r right after an arrow key: go to that bundle now and refresh once it is in,
        // or the bundle would go there halfway through the read (QA 2026-12-14, D49).
        const waiting = navWaiting.current;
        if (waiting) {
          clearTimeout(navTimer.current);
          navWaiting.current = null;
          open(waiting, cur);
        }
        void refreshBundles({ settle: !!waiting });
        return;
      }
      case 'S':
      case 's':
        // Gmail would star its own cursor row while the user looks at the panel.
        handled();
        return;
      case 'x':
      case '#':
        // Gmail would act on its own cursor row while the user looks at the panel.
        handled();
        return;
    }
  };

  // Hold the bundle order while the pointer or the keyboard is in the panel.
  // Set at once, not in an effect: a click comes right after the pointer enters.
  const hover = useRef(false);
  const focusedNow = useRef(false);
  const engage = (h: boolean | null, f: boolean | null) => {
    if (h !== null) hover.current = h;
    if (f !== null) focusedNow.current = f;
    panelEngaged.value = hover.current || focusedNow.current;
  };
  useEffect(() => () => void (panelEngaged.value = false), []);

  // When the order changes, each moved row slides from where it stood (QA D13).
  // Where it stood is read from the last layout: the dividers between Home,
  // the pinned bundles and the rest move too, so "the place of the row now at
  // its old index" was off by a divider. On a pin or unpin the moving rows
  // started 16px the wrong way and the divider jumped (QA Q21, 2026-12-18).
  const prevKeys = useRef<string[]>([]);
  // A pin or unpin that keeps the order (the first bundle under the pinned
  // ones pinned, the last pinned one unpinned) moves only the divider: the row
  // and the divider snapped 16px with no motion (live 2026-12-20, Q105).
  const prevPins = useRef('');
  const lastTops = useRef(new Map<string, number>());
  const lastSeps = useRef<number[]>([]);
  const lastScroll = useRef(0);
  const glides = useRef(new WeakMap<HTMLElement, Animation>());
  useLayoutEffect(() => {
    const keys = list.map((b) => b.key);
    const prev = prevKeys.current;
    prevKeys.current = keys;
    const pins = list.filter((b) => b.pinned).map((b) => b.key).join('\n');
    const pinsMoved = pins !== prevPins.current;
    prevPins.current = pins;
    const box = listRef.current;
    if (!box) return;
    const was = lastTops.current;
    const wasSeps = lastSeps.current;
    const els = keys.map((k) => box.querySelector<HTMLElement>(`[data-key="${CSS.escape(k)}"]:not(.leaving)`));
    const seps = [...box.querySelectorAll<HTMLElement>('.sep')];
    lastTops.current = new Map(keys.flatMap((k, i) => (els[i] ? [[k, els[i]!.offsetTop] as [string, number]] : [])));
    lastSeps.current = seps.map((el) => el.offsetTop);
    const scrolled = lastScroll.current;
    lastScroll.current = box.scrollTop;
    if (!prev.length || snap || (prev.join('\n') === keys.join('\n') && !pinsMoved)) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (els.some((el) => !el)) return;
    /*
     * A re-sort, or bundles that came or went: each row glides from where it
     * showed to its new place, by a motion the browser runs beside a busy
     * page. Below one just archived they wait until it has faded (panel.css).
     */
    const sorted = prev.length === keys.length && keys.every((k) => prev.includes(k));
    const wait = !sorted && ghost ? 200 : 0;
    // A shorter list at its scroll's end: the browser pulled it back.
    const pulled = sorted ? 0 : Math.max(0, scrolled - box.scrollTop);
    const slide = (el: HTMLElement, by: number) => {
      const d = by - pulled;
      if (!d) return;
      const going = glides.current.get(el);
      // Where it shows now, not at the page's last frame (Q299).
      if (going?.playState === 'running' && typeof going.startTime === 'number') going.currentTime = performance.now() - going.startTime;
      const at = going?.playState === 'running' ? new DOMMatrix(getComputedStyle(el).transform).m42 : 0;
      const to = el.animate([{ transform: `translateY(${d + at}px)` }, { transform: 'none' }], { duration: wait ? 250 : 220, delay: wait, easing: 'cubic-bezier(.2,0,0,1)', fill: 'backwards' });
      glides.current.set(el, to);
      going?.cancel();
    };
    keys.forEach((k, i) => {
      const from = was.get(k);
      if (from !== undefined) slide(els[i]!, from - els[i]!.offsetTop);
    });
    if (seps.length === wasSeps.length) seps.forEach((el, i) => slide(el, wasSeps[i]! - el.offsetTop));
  }); // every render: the last layout is where a row stood before the next re-sort

  const remaining = list.filter((b) => b.kind !== 'home' && !b.done).length;
  const noData = !inboxRows.value.length && !inboxSeenAt.value;

  return (
    <aside
      class={`panel ${rail ? 'rail' : ''} ${focused ? 'focused' : ''} ${snap ? 'snap' : ''}`}
      aria-label="Bundles"
      onPointerEnter={() => engage(true, null)}
      onPointerLeave={() => engage(false, null)}
    >
      <header class="head">
        {!rail && <span class="title">Inbox</span>}
        {!rail && (
          <button class="icon compose" title="Compose (c)" aria-label="Compose" onClick={() => openCompose()}>
            {/* Material Symbols "edit" outline (Apache 2.0), as in Gmail's Compose button. */}
            <svg viewBox="0 -960 960 960" width="18" height="18" fill="currentColor" aria-hidden="true">
              <path d="M200-200h57l391-391-57-57-391 391v57Zm-80 80v-170l528-527q12-11 26.5-17t30.5-6q16 0 31 6t26 18l55 56q12 11 17.5 26t5.5 30q0 16-5.5 30.5T817-647L290-120H120Zm640-584-56-56 56 56Zm-141 85-28-29 57 57-29-28Z" />
            </svg>
          </button>
        )}
        <button
          class="icon"
          title={rail ? 'Expand panel (\\)' : 'Collapse panel (\\)'}
          aria-label={rail ? 'Expand panel' : 'Collapse panel'}
          onClick={togglePanel}
        >
          <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
            <path d={rail ? 'M8 5l5 5-5 5' : 'M12 5l-5 5 5 5'} fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </button>
      </header>

      <div
        ref={listRef}
        class="list"
        role="listbox"
        tabIndex={0}
        aria-label="Bundles"
        aria-activedescendant={cursor.value ? `gb-${cursor.value}` : undefined}
        onKeyDown={onKeyDown}
        onScroll={(e) => (lastScroll.current = e.currentTarget.scrollTop)}
        onMouseDown={(e) => {
          // A click goes to Gmail's list: the press alone must not focus the
          // panel and show the keyboard highlight until release (QA D3).
          if (e.button === 0 && (e.target as Element).closest?.('.bun')) e.preventDefault();
        }}
        onFocus={() => {
          dbg('panel focus');
          setFocused(true);
          engage(null, true);
          zone.value = 'panel';
          if (!cursor.peek()) cursor.value = activeKey.peek() ?? list[0]?.key ?? null;
        }}
        onBlur={() => {
          dbg('panel blur', Date.now() < holdUntil.current ? '(held)' : '');
          const leave = () => {
            setFocused(false);
            engage(null, false);
            if (zone.value === 'panel') zone.value = 'list';
          };
          if (Date.now() >= holdUntil.current) return leave();
          // Gmail took focus while we hold it; we take it back. If it is still
          // elsewhere once the hold ends, the panel is not focused any more
          // (QA 2026-12-11: after Shift+E the panel kept its focused look).
          const check = () => {
            const list = listRef.current;
            if (list && list.getRootNode() instanceof ShadowRoot && (list.getRootNode() as ShadowRoot).activeElement === list) return;
            if (Date.now() < holdUntil.current) return void setTimeout(check, holdUntil.current - Date.now() + 50);
            leave();
          };
          setTimeout(check, holdUntil.current - Date.now() + 50);
        }}
      >
        {shown.map(({ b, ghost: isGhost }, i) => {
          if (isGhost) return <BundleRow key={`leaving-${b.key}`} b={b} rail={rail} leaving active={false} cursor={false} onClick={() => {}} onPin={() => {}} />;
          let j = i - 1;
          while (j >= 0 && shown[j]!.ghost) j--;
          const prev = j >= 0 ? shown[j]!.b : undefined;
          // A thin line between Home, the pinned bundles and the rest (Jay's
          // pick R1, 2026-12-16: no "Pinned" / "Bundles" headings). The same
          // line on the rail, so each mark stays level with its wide row.
          const divider =
            !!prev && ((b.kind === 'label' && b.pinned && prev.kind === 'home') || (!b.pinned && b.kind !== 'home' && prev.pinned));
          return (
            <Fragment key={b.key}>
              {divider && <div class="sep" role="separator" />}
              <BundleRow
                b={b}
                rail={rail}
                arriving={arrived.current.has(b.key)}
                active={focused ? cursor.value === b.key : shownKey.value === b.key}
                cursor={cursor.value === b.key && focused}
                onClick={() => {
                  cursor.value = b.key;
                  clearTimeout(navTimer.current);
                  navWaiting.current = null;
                  open(b, cur);
                  focusGmailList();
                }}
                onPin={() => togglePin(b)}
              />
            </Fragment>
          );
        })}
        {!rail && noData && (
          <div class="empty">
            <p>Open your inbox once so bundles can be built from it.</p>
            <button class="pillbtn" onClick={() => go('#inbox')}>
              Go to Inbox
            </button>
          </div>
        )}
        {!rail && !noData && remaining === 0 && (
          <div class="zero">
            <div class="zero-mark" aria-hidden="true">✓</div>
            <b>Inbox zero</b>
            <p>Every bundle is clear.</p>
          </div>
        )}
      </div>

      {!rail && <Coverage />}
      {!rail && <ShortcutsOff />}
      {!rail && (
        <footer class="foot">
          <Summary />
          <MoreButton
            open={more}
            onToggle={() => { setSheet(false); setMore(!more); }}
            onClose={() => setMore(false)}
            onKeys={() => setSheet(true)}
            onSettings={() => openOptions()}
          />
        </footer>
      )}
      {!rail && sheet && <KeySheet onClose={() => setSheet(false)} />}
      {!rail && <ResizeHandle />}
    </aside>
  );
}

function BundleRow(props: { b: Bundle; rail: boolean; leaving?: boolean; arriving?: boolean; active: boolean; cursor: boolean; onClick: () => void; onPin: () => void }) {
  const { b, rail, active, cursor } = props;
  const count = b.kind === 'home' && !b.total ? '' : b.done ? '✓' : String(b.total);
  const cls = ['bun', b.kind, props.leaving && 'leaving', props.arriving && 'arriving', active && 'on', cursor && 'cur', b.done && 'done', b.unread > 0 && 'unread'].filter(Boolean).join(' ');
  const swatch = b.color && !plainChip(b.color) ? { '--sw': b.color } : undefined;
  const full = b.parent ? `${b.parent}/${b.name}` : b.name;
  const tip = `${full}${b.total ? `: ${b.total}${b.unread ? `, ${b.unread} unread` : ''}` : ''}`;
  if (rail) {
    // The rail is a quiet map of the list: a short grey line per bundle at
    // the same height as its row in the wide panel, all alike, and only the
    // open bundle in its label colour. Its name shows in a tooltip on hover
    // (Jay's picks, 2026-12-16: P1, then R1 lines; two letters were unreadable).
    const mark = b.kind === 'home' ? <HomeIcon /> : <span key="mark" class={`mark ${active ? 'sq' : 'dash'}`} style={active ? swatch : undefined} aria-hidden="true" />;
    const name = b.kind === 'home' ? 'Home' : full;
    return (
      <div
        id={`gb-${b.key}`}
        data-key={b.key}
        role="option"
        aria-selected={active}
        aria-label={tip}
        class={cls}
        onClick={() => {
          hideRailTip();
          props.onClick();
        }}
        onPointerEnter={(e) => showRailTip(e.currentTarget as HTMLElement, name, b.kind === 'home' && !b.total ? '' : String(b.total))}
        onPointerLeave={hideRailTip}
      >
        {mark}
      </div>
    );
  }
  return (
    <div id={`gb-${b.key}`} data-key={b.key} role="option" aria-selected={active} class={cls} title={tip} onClick={props.onClick}>
      {b.kind === 'home' ? <HomeIcon /> : <span key="sq" class="sq" style={swatch} aria-hidden="true" />}
      <span class="name">{b.name}</span>
      {b.unread > 0 && !b.done && <i class="new" aria-label={`${b.unread} unread`} />}
      <span class="fill" />
      {b.kind === 'label' && (
        <button
          class={`pin ${b.pinned ? 'is' : ''}`}
          title={b.pinned ? 'Unpin (p)' : 'Pin (p)'}
          aria-label={b.pinned ? `Unpin ${b.name}` : `Pin ${b.name}`}
          tabIndex={-1}
          onClick={(e) => {
            e.stopPropagation();
            props.onPin();
          }}
        >
          {/* Lucide "pin" (ISC): outline to pin, filled when pinned. */}
          <svg viewBox="0 0 24 24" width="13" height="13" fill={b.pinned ? 'currentColor' : 'none'} stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M12 17v5" />
            <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" />
          </svg>
        </button>
      )}
      <span class="c">{count}</span>
    </div>
  );
}

/** "9 unread in 56": Gmail's own unread count when it shows one, else ours. */
/** Gmail's other mail views, which our panel's place in the nav hides. */
const MORE_VIEWS: { hash: string; name: string; d: string }[] = [
  { hash: '#sent', name: 'Sent', d: 'M120-160v-640l760 320-760 320Zm80-120 474-200-474-200v140l240 60-240 60v140Zm0 0v-400 400Z' },
  { hash: '#drafts', name: 'Drafts', d: 'M240-80q-33 0-56.5-23.5T160-160v-640q0-33 23.5-56.5T240-880h320l240 240v480q0 33-23.5 56.5T720-80H240Zm280-520v-200H240v640h480v-440H520ZM240-800v200-200 640-640Z' },
  { hash: '#spam', name: 'Spam', d: 'M480-280q17 0 28.5-11.5T520-320q0-17-11.5-28.5T480-360q-17 0-28.5 11.5T440-320q0 17 11.5 28.5T480-280Zm-40-160h80v-240h-80v240ZM330-120 120-330v-300l210-210h300l210 210v300L630-120H330Zm34-80h232l164-164v-232L596-760H364L200-596v232l164 164Zm116-280Z' },
  { hash: '#trash', name: 'Trash', d: 'M280-120q-33 0-56.5-23.5T200-200v-520h-40v-80h200v-40h240v40h200v80h-40v520q0 33-23.5 56.5T680-120H280Zm400-600H280v520h400v-520ZM360-280h80v-360h-80v360Zm160 0h80v-360h-80v360ZM280-720v520-520Z' },
];

/**
 * ··· in the footer: Sent, Drafts, Spam and Trash, then Keyboard shortcuts
 * and Settings.
 */
function MoreButton(props: { open: boolean; onToggle: () => void; onClose: () => void; onKeys: () => void; onSettings: () => void }) {
  const { open, onToggle, onClose } = props;
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      if (wrap.current && !e.composedPath().includes(wrap.current)) onClose();
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('keydown', esc, true);
    return () => {
      window.removeEventListener('pointerdown', away, true);
      window.removeEventListener('keydown', esc, true);
    };
  }, [open]);
  // Arrow keys move through the menu (QA 2026-12-11: it was mouse only).
  const menuRef = useRef<HTMLDivElement>(null);
  const items = () => [...(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
  useEffect(() => {
    if (open) items()[0]?.focus({ preventScroll: true });
  }, [open]);
  const onMenuKey = (e: KeyboardEvent) => {
    const all = items();
    if (!all.length) return;
    const i = all.indexOf(e.composedPath()[0] as HTMLElement);
    const to = (n: number) => {
      e.preventDefault();
      e.stopPropagation();
      all[(n + all.length) % all.length]!.focus({ preventScroll: true });
    };
    if (e.key === 'ArrowDown') to(i + 1);
    else if (e.key === 'ArrowUp') to(i < 0 ? -1 : i - 1);
    else if (e.key === 'Home') to(0);
    else if (e.key === 'End') to(-1);
    else if (e.key === 'Tab') onClose();
  };
  const here = location.hash.split('?')[0];
  return (
    <div class="more" ref={wrap}>
      <button class={`icon dots ${open ? 'open' : ''}`} title="More" aria-label="More" aria-haspopup="menu" aria-expanded={open} onClick={onToggle}>
        {/* Material Symbols "more_horiz" (Apache 2.0). */}
        <svg viewBox="0 -960 960 960" width="18" height="18" fill="currentColor" aria-hidden="true">
          <path d="M240-400q-33 0-56.5-23.5T160-480q0-33 23.5-56.5T240-560q33 0 56.5 23.5T320-480q0 33-23.5 56.5T240-400Zm240 0q-33 0-56.5-23.5T400-480q0-33 23.5-56.5T480-560q33 0 56.5 23.5T560-480q0 33-23.5 56.5T480-400Zm240 0q-33 0-56.5-23.5T640-480q0-33 23.5-56.5T720-560q33 0 56.5 23.5T800-480q0 33-23.5 56.5T720-400Z" />
        </svg>
      </button>
      {open && (
        <div class="menu" role="menu" aria-label="More" ref={menuRef} onKeyDown={onMenuKey}>
          {MORE_VIEWS.map((v) => (
            <button
              key={v.hash}
              role="menuitem"
              class={`mi ${here === v.hash ? 'on' : ''}`}
              onClick={() => {
                onClose();
                go(v.hash);
              }}
            >
              <svg viewBox="0 -960 960 960" width="18" height="18" fill="currentColor" aria-hidden="true">
                <path d={v.d} />
              </svg>
              {v.name}
            </button>
          ))}
          <div class="msep" role="separator" />
          <button role="menuitem" class="mi" onClick={() => { onClose(); props.onKeys(); }}>
            {/* Material Symbols "keyboard" outline (Apache 2.0). */}
            <svg viewBox="0 -960 960 960" width="18" height="18" fill="currentColor" aria-hidden="true">
              <path d="M160-200q-33 0-56.5-23.5T80-280v-400q0-33 23.5-56.5T160-760h640q33 0 56.5 23.5T880-680v400q0 33-23.5 56.5T800-200H160Zm0-80h640v-400H160v400Zm160-40h320v-80H320v80ZM200-440h80v-80h-80v80Zm120 0h80v-80h-80v80Zm120 0h80v-80h-80v80Zm120 0h80v-80h-80v80Zm120 0h80v-80h-80v80ZM200-560h80v-80h-80v80Zm120 0h80v-80h-80v80Zm120 0h80v-80h-80v80Zm120 0h80v-80h-80v80Zm120 0h80v-80h-80v80ZM160-280v-400 400Z" />
            </svg>
            Keyboard shortcuts
          </button>
          <button role="menuitem" class="mi" onClick={() => { onClose(); props.onSettings(); }}>
            {/* Material Symbols "settings" outline (Apache 2.0), Gmail's own gear. */}
            <svg viewBox="0 -960 960 960" width="18" height="18" fill="currentColor" aria-hidden="true">
              <path d="m370-80-16-128q-13-5-24.5-12T307-235l-119 50L78-375l103-78q-1-7-1-13.5v-27q0-6.5 1-13.5L78-585l110-190 119 50q11-8 23-15t24-12l16-128h220l16 128q13 5 24.5 12t22.5 15l119-50 110 190-103 78q1 7 1 13.5v27q0 6.5-2 13.5l103 78-110 190-118-50q-11 8-23 15t-24 12L590-80H370Zm70-80h79l14-106q31-8 57.5-23.5T639-327l99 41 39-68-86-65q5-14 7-29.5t2-31.5q0-16-2-31.5t-7-29.5l86-65-39-68-99 42q-22-23-48.5-38.5T533-694l-13-106h-79l-14 106q-31 8-57.5 23.5T321-633l-99-41-39 68 86 64q-5 15-7 30t-2 32q0 16 2 31t7 30l-86 65 39 68 99-42q22 23 48.5 38.5T427-266l13 106Zm42-180q58 0 99-41t41-99q0-58-41-99t-99-41q-59 0-99.5 41T342-480q0 58 40.5 99t99.5 41Zm-2-140Z" />
            </svg>
            Settings
          </button>
        </div>
      )}
    </div>
  );
}

function Summary() {
  const rows = inboxRows.value;
  const unread = inboxUnread.value ?? rows.filter((r) => r.unread).length;
  const total = inboxTotal.value?.total ?? rows.length;
  if (!total && !inboxSeenAt.value) return <span />;
  return <span class="sum">{unread ? `${unread} unread in ${total}` : `${total} in inbox`}</span>;
}

function KeySheet({ onClose }: { onClose: () => void }) {
  const off = prefs.value.keysOff ?? [];
  const box = useRef<HTMLDivElement>(null);
  /*
   * Opened from the ··· menu, focus is back on Gmail's list, not in the
   * panel: Esc went to Gmail and the sheet stayed (QA 2026-12-18, Q25).
   * Esc or ? close it wherever focus is, and so does a click outside it.
   */
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || (e.key !== 'Escape' && e.key !== '?')) return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    const away = (e: Event) => {
      if (box.current && !e.composedPath().includes(box.current)) onClose();
    };
    window.addEventListener('keydown', key, true);
    window.addEventListener('pointerdown', away, true);
    return () => {
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('pointerdown', away, true);
    };
  }, [onClose]);
  return (
    <div class="sheet" ref={box} role="dialog" aria-label="Keyboard shortcuts" onClick={onClose}>
      <h2>Keyboard</h2>
      <dl>
        {KEYS.filter((x) => !x.id || !off.includes(x.id)).map((x) => (
          <div class="kr" key={x.what}>
            <dt>{x.what}</dt>
            <dd>{x.keys.map((c) => <kbd key={c}>{c}</kbd>)}</dd>
          </div>
        ))}
      </dl>
      <div class="close">Esc or ? closes</div>
    </div>
  );
}

/** The extension's options page, on this Gmail account. */
function openOptions(section?: string) {
  void browser.runtime.sendMessage({ type: 'gb:options', account: accountKey(), section });
}

function HomeIcon() {
  return (
    <svg class="home-ic" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
      <path d="M2.5 7.2 8 2.8l5.5 4.4V13a.5.5 0 0 1-.5.5H9.5V10h-3v3.5H3a.5.5 0 0 1-.5-.5z" fill="currentColor" />
    </svg>
  );
}

function ResizeHandle() {
  /*
   * The width follows the mouse at most once a frame, and is saved once, on
   * release. Saved on every move, a 2s drag ran out of the browser's sync
   * quota (120 writes a minute): the panel came back narrower after a
   * reload and pins made in that minute were lost (QA D45, 2026-12-14).
   */
  const onDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const startX = e.clientX;
    const startW = prefs.value.width;
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    let next = startW;
    let frame = 0;
    const apply = () => {
      frame = 0;
      if (next !== dragWidth.peek()) dragWidth.value = next;
    };
    const onMove = (m: PointerEvent) => {
      next = Math.round(Math.min(MAX_W, Math.max(MIN_W, startW + m.clientX - startX)));
      if (!frame) frame = requestAnimationFrame(apply);
    };
    const onUp = () => {
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
      cancelAnimationFrame(frame);
      batch(() => {
        if (next !== prefs.value.width) prefs.value = { ...prefs.value, width: next };
        dragWidth.value = null;
      });
    };
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
  };
  return <div class="resize" title="Drag to resize" onPointerDown={onDown} />;
}

/*
 * Gmail's keyboard shortcuts are off: Tidings' keys can't work. A card at
 * the bottom of the panel turns them on.
 */
function ShortcutsOff() {
  const [busy, setBusy] = useState(false);
  if (!shortcutsOff.value) return null;
  return (
    <div class="shortcuts-off" role="status">
      <b>Keyboard shortcuts are off</b>
      <span>Tidings keys (e, d, arrows) need Gmail's shortcuts on.</span>
      <button
        type="button"
        class="turn-on"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          await turnOnShortcuts();
          setBusy(false);
        }}
      >
        {busy ? 'Turning on…' : 'Turn on'}
      </button>
    </div>
  );
}

/*
 * Counts come from the inbox pages the panel has read. When that is not
 * the whole inbox, say so: Refresh reads every page (and Gmail's larger
 * page makes that quicker).
 */
function Coverage() {
  const t = inboxTotal.value;
  const seen = inboxRows.value.length;
  if (!t || (t.total !== null && t.total <= seen) || scanning.value) return null;
  return (
    <div class="coverage">
      <span>
        Counting {seen} of {t.total ?? 'many'} inbox emails. Refresh to count all.
      </span>
      {t.pageSize < 100 && (
        <a class="tip" href="#settings/general" title="Gmail Settings → General → Maximum page size">
          Tip: set Gmail's page size to 100
        </a>
      )}
    </div>
  );
}


