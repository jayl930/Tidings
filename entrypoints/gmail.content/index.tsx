import { render } from 'preact';
import { effect } from '@preact/signals';
import { ProbeCard } from '../../ui/probe/ProbeCard';
import { Panel } from '../../ui/panel/Panel';
import { gmailIsDark } from '../../lib/gmail-dom/theme';
import { findSlot, gmailMain, nudgeGmailLayout, otherApp } from '../../lib/gmail-dom/layout';
import { GLIDE_MS, columnGlide, columnPlace, glideSplit, rideGlide } from '../../lib/gmail-dom/splitGlide';
import { keepListAnchor, watchListAnchor } from '../../lib/gmail-dom/listAnchor';
import { go } from '../../lib/gmail-dom/nav';
import { emailOpen, emailPane, installPageStyle } from '../../lib/gmail-dom/reader';
import { dropSnapshot, snapshotFollows, snapshotUp, TOOLBAR_COVER_EVENT, toolbarCovered } from '../../lib/gmail-dom/snapshot';
import { IN_BUNDLE, PANEL_FOCUS, SKIN, clearPageMarks, installSkin, listCard, setBodyClass, setBundleLabel, toolbarAnchor } from '../../lib/gmail-dom/skin';
import { installNoRowDrag } from '../../lib/gmail-dom/rowDrag';
import { HINT_BUNDLE, OFF_KEY, installHintStyle, releaseHintHold, syncSearchHint, watchSearchFocus, watchSearchHint } from '../../lib/gmail-dom/searchHint';
import { BundleHeader, shownBundle } from '../../ui/header/BundleHeader';
import { setOnMutation, watchGmail } from '../../lib/gmail-dom/watch';
import { removeReadTop, syncReadTop } from '../../lib/gmail-dom/readTop';
import { startOnHome } from '../../lib/gmail-dom/startHome';
import { installKeyLayer } from '../../lib/keys/controller';
import { installAfterPaint } from '../../lib/keys/afterPaint';
import { closeLabelPicker, installPickerGuard } from '../../lib/keys/labelPicker';
import { installGoPrefix } from '../../lib/keys/goPrefix';
import { installLatinKeys } from '../../lib/keys/layout';
import { hookGmailRefresh } from '../../lib/keys/inboxScan';
import { accountKey, loadAndPersist } from '../../lib/persist';
import { persistLabelLog } from '../../lib/labelLog';
import { bundlesOn, loadOnOff } from '../../lib/onoff';
import { homeOff } from '../../lib/home/view';
import { installOnOffButton } from '../../ui/topbar/onOffButton';
import { adoptBootSlot, dropBootSlot, rememberSlot } from '../../lib/gmail-dom/bootSlot';
import { activeKey, allKey, shownKey, autoRail, dark, dragWidth, installOrderHold, prefs, railMode, readerOpen, splitView, togglePanel, zone } from '../../lib/state';
import '../../ui/probe/probe.css';
import '../../ui/panel/panel.css';
import '../../ui/header/header.css';
import '../../ui/labels/labels.css';
import { LabelPicker } from '../../ui/labels/LabelPicker';
import { checkShortcuts, shortcutsOff } from '../../lib/gmail-dom/shortcuts';
import { installSortRunner } from '../../lib/sort/runner';
import { isGmailApp } from '../../lib/gmail-dom/gmailApp';
import { notesIn } from '../../lib/app/atHand';
import { noteErrand } from '../../lib/app/errand';
import { settled, tabMode } from '../../lib/app/flag';
import { startSwitched } from '../../lib/app/onOff';
import { startSorting } from '../../lib/app/sorting';
import type { Kept } from '../../lib/app/stored';
import { browserOutside } from '../../lib/app/outside';
import { browserEnv } from '../../lib/engine/browser';
import { storage, type StorageItemKey } from 'wxt/utils/storage';

const RAIL_W = 64;
const SLIDE_MS = 160;
const SLIDE = `flex-basis ${SLIDE_MS}ms cubic-bezier(.2,0,0,1), width ${SLIDE_MS}ms cubic-bezier(.2,0,0,1)`;
const TOGGLE_KEY = '\\';

/** The browser's storage, as the new structure reads the user's settings from it and keeps them there (lib/app/stored: the synced one; lib/app/onOff: this browser's own). */
const browserKept = (): Kept => ({
  // (It cannot be read any more once the extension was reloaded under this tab.)
  read: (key, fn) => void storage.getItem(key as StorageItemKey).then(fn, () => fn(undefined)),
  watch(key, fn) {
    try {
      const stop = storage.watch(key as StorageItemKey, (value) => fn(value));
      // (Cut off from the extension there is nothing to stop any more, and saying so must not keep the rest of ours from going.)
      return () => {
        try {
          stop();
        } catch {
          /* the extension was updated under this tab */
        }
      };
    } catch {
      return () => {};
    }
  },
  // (Refused, for too many in a minute or for the same reason: the tab goes on with what the user set, as the structure in use does.)
  write: (key, value, done) => void storage.setItem(key as StorageItemKey, value).then(done, done),
});

/** Our options page opens on this account (entrypoints/background.ts): a tab cannot open it by itself, nor ask for it once the extension was updated under it. */
const options = (account: string | null): void => {
  try {
    void browser.runtime.sendMessage({ type: 'gb:options', account }).catch(() => {});
  } catch {
    /* until this tab is loaded again */
  }
};

export default defineContentScript({
  matches: ['https://mail.google.com/*'],
  cssInjectionMode: 'ui',
  runAt: 'document_idle',

  async main(ctx) {
    // Gmail's app page only: not an email in its own window, print, Chat (lib/gmail-dom/gmailApp).
    if (!isGmailApp()) return;
    const mode = settled(window, () => tabMode(() => sessionStorage, () => localStorage));
    // A tab set to run nothing of ours (lib/app/flag) is Gmail as it is without us.
    if (mode === 'none') return;
    // A tab switched to the new structure runs that alone: nothing below starts in it.
    if (mode === 'new') {
      const env = browserEnv(window);
      const tab = startSwitched(env, browserOutside(window, options), browserKept(), notesIn(() => localStorage, () => sessionStorage));
      ctx.onInvalidated(() => tab.stop());
      ctx.addEventListener(window, 'pagehide', () => noteErrand(() => sessionStorage, tab.app?.engine.errand ?? null));
      // Sort existing mail runs here when the options page asks, bundles on or off.
      ctx.onInvalidated(startSorting(env, () => tab.app, installSortRunner));
      return;
    }
    // First of all our key listeners: shortcut letters by key in any input language (ㅣ = l),
    ctx.onInvalidated(installLatinKeys());
    // then, while the label picker is open, every key is its own.
    ctx.onInvalidated(installGoPrefix());
    ctx.onInvalidated(installAfterPaint());
    ctx.onInvalidated(installPickerGuard());
    // Gmail builds its UI after load; wait for the main area.
    await waitFor(() => document.querySelector('div[role="main"]'), 60000);
    await waitFor(() => (/@/.test(document.title) ? true : null), 5000);
    await loadAndPersist(accountKey());
    installOrderHold();
    await persistLabelLog(accountKey());
    await loadOnOff();
    // Sort existing mail runs here when the options page asks, bundles on or off.
    ctx.onInvalidated(installSortRunner(accountKey()));

    /* ---------- on/off ---------- */
    // The switch lives in Gmail's top bar whether bundles are on or off.
    ctx.onInvalidated(installOnOffButton());
    let stop: (() => Promise<void>) | null = null;
    // The page's first start paints at once; a turn-on from the button slides the panel in.
    let slide = false;
    let turning: Promise<void> = Promise.resolve();
    const apply = (on: boolean) => {
      turning = turning
        .then(async () => {
          if (on && !stop) {
            stop = await startBundles(ctx, slide);
            slide = true;
          } else if (!on && stop) {
            const s = stop;
            stop = null;
            await s(); // the fold ends before a turn-on can start again
            slide = true;
          }
        })
        .catch((e) => console.error('[gmail-bundles] on/off', e));
    };
    effect(() => {
      apply(bundlesOn.value);
      // The next load's boot script holds the search box only while bundles are on.
      try { localStorage.setItem(OFF_KEY, bundlesOn.value ? '0' : '1'); } catch { /* private mode */ }
      if (!bundlesOn.value) releaseHintHold();
    });
    // Bundles off: plain Gmail, nothing to wait for (entrypoints/gmail-boot.content),
    // and no place for the panel (turned off in another tab since the boot script ran).
    if (!bundlesOn.peek()) {
      dropBootSlot();
      markReady();
    }
    ctx.onInvalidated(() => {
      void stop?.();
      stop = null;
    });

    /* ---------- debug probe (dev only) ---------- */
    // Only with localStorage 'gb-debug' = '1' (then reload the page): an
    // invisible pill in every user's Gmail caught clicks in the bottom-right
    // corner (QA 2026-12-11). The install loop turns debug on to use its Reload.
    if (localStorage.getItem('gb-debug') !== '1') return;
    const probe = await createShadowRootUi(ctx, {
      name: 'gmail-bundles-probe',
      position: 'inline',
      anchor: 'body',
      append: 'last',
      onMount(container, _shadow, h) {
        h.dataset.gbHost = '';
        h.dataset.theme = gmailIsDark() ? 'dark' : 'light';
        h.dataset.debug = '';
        render(<ProbeCard />, container);
        return container;
      },
      onRemove(container) {
        if (container) render(null, container);
      },
    });
    probe.mount();
  },
});

type Ctx = Parameters<typeof createShadowRootUi>[0];

/**
 * Everything bundles add to Gmail: panel, header, page styles, watcher,
 * keys. Returns the way back to plain Gmail. `slide`: the panel grows in
 * from nothing (and shrinks away when turned off) instead of just appearing.
 */
async function startBundles(ctx: Ctx, slide: boolean): Promise<() => Promise<void>> {
  const undo: (() => void)[] = [];
  // Callbacks already queued (a frame, a timer) find bundles gone and do nothing.
  let live = true;
  const every = (fn: () => void, ms: number) => {
    const t = setInterval(fn, ms);
    undo.push(() => clearInterval(t));
  };
  const fx = (fn: () => void) => undo.push(effect(fn));

  /* ---------- bundles panel ---------- */
  // A plain wrapper in Gmail's layout row; the shadow host fills it. On a
  // page's first start the boot script has already put it there, with last
  // time's width (lib/gmail-dom/bootSlot): Gmail's column never moves for it.
  const booted = slide ? null : adoptBootSlot();
  const host = booted?.host ?? document.createElement('div');
  if (!booted) {
    host.dataset.gbHost = '';
    host.className = 'gmail-bundles-slot';
    // Out of sight until it has its place: a plain div in the page's body
    // stood one frame across the whole window while the panel was made (QA 2026-12-17).
    host.style.setProperty('display', 'none');
    document.body.append(host);
  }
  const panel = await createShadowRootUi(ctx, {
    name: 'gmail-bundles-panel',
    position: 'inline',
    anchor: host,
    append: 'first',
    onMount(container, _shadow, shadowHost) {
      shadowHost.dataset.gbPanel = '';
      render(<Panel />, container);
      return container;
    },
    onRemove(container) {
      if (container) render(null, container);
    },
  });
  panel.mount();
  // How far Gmail's toast moves right to clear the panel (lib/gmail-dom/skin).
  const panelWidth = new ResizeObserver(() => {
    if (live) document.documentElement.style.setProperty('--gb-panel-w', `${Math.round(host.getBoundingClientRect().width)}px`);
  });
  panelWidth.observe(host);
  undo.push(() => panelWidth.disconnect());
  const shadowHost = panel.shadowHost;

  let overlay = false;
  const place = () => {
    if (!live) return;
    const slot = findSlot();
    // Meet and Chat: Gmail shows no mail navigation there, and its column
    // holds no list. Our panel stood beside Meet's own after a click on Meet
    // in Gmail's rail (live 2026-12-21). It comes back with the mail.
    if (otherApp()) {
      host.style.setProperty('display', 'none');
      return;
    }
    if (slot) {
      overlay = false;
      if (host.parentElement !== slot.row || host.nextElementSibling !== slot.column) slot.row.insertBefore(host, slot.column);
    } else if (!overlay && host.isConnected && host.parentElement !== document.body) {
      // Gmail's main area is out of the page for a moment (it swaps the
      // list's container on every switch): keep our place in the row. Going
      // to the overlay then moved the panel and the list for up to 1.5s.
      return;
    } else {
      overlay = true;
      if (host.parentElement !== document.body) document.body.append(host);
      host.style.setProperty('display', 'block');
    }
    layout();
  };

  let lastW = -1;
  let lastGlideW = -1;
  let lastAuto = autoRail.peek();
  const layout = () => {
    if (!live) return;
    const dragged = dragWidth.value;
    const w = railMode.value ? RAIL_W : (dragged ?? prefs.value.width);
    const auto = autoRail.value;
    const s = host.style;
    // Opening or closing an email moves the panel in one step (Gmail lays
    // out once); glideSplit then moves it with transforms. Animating the
    // width made Gmail re-wrap the open email on every frame, which read as
    // lag. A manual collapse or resize animates the width.
    const instant = auto !== lastAuto;
    lastAuto = auto;
    // While the edge is dragged it follows the mouse: no easing behind it.
    s.setProperty('transition', instant || dragged !== null ? 'none' : SLIDE);
    if (w !== lastW) {
      // A transition runs after a manual change: Gmail measures again once it is done.
      if (lastW !== -1) nudgeGmailLayout(!instant);
      lastW = w;
    }
    const was = lastGlideW;
    lastGlideW = w;
    s.setProperty('flex', `0 0 ${w}px`);
    s.setProperty('width', `${w}px`);
    s.setProperty('overflow', 'hidden');
    if (overlay) {
      const main = gmailMain();
      const r = main?.getBoundingClientRect();
      s.setProperty('position', 'fixed');
      s.setProperty('z-index', '5');
      s.setProperty('left', `${Math.round(r?.left ?? 0) - w}px`);
      s.setProperty('top', `${Math.round(r?.top ?? 64)}px`);
      s.setProperty('height', `${Math.round(r?.height ?? innerHeight - 64)}px`);
    } else {
      for (const p of ['position', 'left', 'top']) s.removeProperty(p);
      // The overlay's; splitGlide's own (panel in front while the list slides) stays.
      if (s.getPropertyValue('z-index') === '5') s.removeProperty('z-index');
      s.setProperty('height', 'auto');
      s.setProperty('align-self', 'stretch');
      // Takes the row's height, never gives it: Gmail's row is as tall as its
      // tallest item, so more bundles than the window holds made the row (and
      // the panel's footer) run past the window instead of the list scrolling.
      s.setProperty('contain', 'size');
      s.setProperty('display', 'block');
      s.setProperty('position', 'relative');
      // Beside Gmail's list card (which keeps its own rounding): its bottom margin, our left rounding.
      const card = listCard();
      const cs = card ? getComputedStyle(card) : null;
      // Same card, panel side faintly tinted.
      const cardBg = cs?.backgroundColor || '#ffffff';
      const bg = `color-mix(in srgb, ${cardBg} 96%, #6f8fbf)`;
      const mb = cs?.marginBottom || '0px';
      s.setProperty('background', bg);
      s.setProperty('margin-bottom', mb);
      s.setProperty('border-radius', '16px 0 0 16px');
      // For the next load's boot script: the panel's place from the first frame.
      // Not the rail an open email folds it to, nor a width being dragged.
      if (!auto && dragged === null) rememberSlot({ w, bg, mb });
    }
    setBodyClass(SKIN, !overlay);
    // Opening or closing an email: the layout lands now, the motion follows
    // (splitGlide). Last, as it sets styles of its own on the slot.
    if (instant && !overlay && was > 0 && was !== w) {
      glideSplit(host, was, w, w < was ? emailPane() : null);
      snapshotFollows();
    }
    // A narrow list's rows wrap or unwrap as the pane shows or goes: the row opened stays where it was (QA Q63).
    if (instant && !overlay) keepListAnchor();
  };
  fx(layout);
  fx(() => {
    shadowHost.dataset.theme = dark.value ? 'dark' : 'light';
  });

  // Gmail keeps a 16px gutter left of its list card that goes when our slot
  // stands between them (a sibling rule). Opening and folding start and end
  // at that width, or the list jumped 16px at the edges (QA 2026-12-12).
  const mainLeft = () => gmailMain()?.getBoundingClientRect().left ?? null;
  const leftBefore = mainLeft();
  place();
  const gutter = booted ? booted.gutter : !overlay && leftBefore !== null ? Math.max(0, Math.round(leftBefore - host.getBoundingClientRect().left)) : 0;
  /*
   * Turned on (Jay's pick A, 12-17): the layout lands at once, at the panel's
   * full width, and Gmail's column is held where it was (under the panel, by a
   * transform) until the setup below has painted; then it slides right out
   * from under the panel, as when an email closes in the right split
   * (splitGlide). Only a transform moves, which the compositor runs: growing
   * the panel's width made Gmail lay its list out again in every frame, and
   * the first frame stood 100ms then jumped 135px (QA 2026-12-17).
   */
  let open: (() => void) | null = null;
  if (slide && !overlay) {
    const w = host.getBoundingClientRect().width;
    const column = host.nextElementSibling as HTMLElement | null;
    const d = Math.round(w - gutter);
    if (column && d > 0) {
      host.style.setProperty('transition', 'none');
      host.style.setProperty('z-index', '1');
      column.style.setProperty('transform', `translateX(${-d}px)`);
      nudgeGmailLayout(true); // and once more after the glide, as before
      open = () => {
        column.style.removeProperty('transform');
        if (!live) return;
        glideSplit(host, gutter, w, null);
      };
      undo.push(() => column.style.removeProperty('transform'));
    }
  }
  every(place, 1500);
  // Off to Meet or Chat in Gmail's rail: the panel goes with the mail at once.
  const onHash = () => otherApp() && place();
  addEventListener('hashchange', onHash);
  undo.push(() => removeEventListener('hashchange', onHash));
  window.addEventListener('resize', layout);
  undo.push(() => window.removeEventListener('resize', layout));

  installPageStyle();
  installSkin();
  installNoRowDrag();
  installHintStyle();
  watchSearchHint();
  undo.push(watchSearchFocus());
  undo.push(watchListAnchor());

  /* ---------- label picker (l on a mail) ---------- */
  const lpHost = document.createElement('div');
  lpHost.className = 'gmail-bundles-labels-slot';
  document.body.append(lpHost);
  const labels = await createShadowRootUi(ctx, {
    name: 'gmail-bundles-labels',
    position: 'inline',
    anchor: lpHost,
    append: 'first',
    onMount(container, _shadow, h) {
      h.dataset.gbLabels = '';
      h.dataset.gbHost = '';
      render(<LabelPicker />, container);
      return container;
    },
    onRemove(container) {
      if (container) render(null, container);
    },
  });
  labels.mount();
  fx(() => {
    labels.shadowHost.dataset.theme = dark.value ? 'dark' : 'light';
  });
  undo.push(() => {
    void closeLabelPicker();
    labels.remove();
    lpHost.remove();
  });

  /* ---------- bundle header above Gmail's list ---------- */
  const hdrHost = document.createElement('div');
  hdrHost.className = 'gmail-bundles-header-slot';
  document.body.append(hdrHost);
  const header = await createShadowRootUi(ctx, {
    name: 'gmail-bundles-header',
    position: 'inline',
    anchor: hdrHost,
    append: 'first',
    onMount(container, _shadow, h) {
      h.dataset.gbHeader = '';
      render(<BundleHeader />, container);
      return container;
    },
    onRemove(container) {
      if (container) render(null, container);
    },
  });
  header.mount();
  // Gmail hides, then drops, the old list's container before the new one
  // has a toolbar to sit on: hold the header where it was until it has.
  const parking = document.createElement('div');
  parking.className = 'gmail-bundles-header-parking';
  parking.style.cssText = 'position:fixed;z-index:4;margin:0;padding:0';
  // Where the header last sat on a bundle's toolbar (fixed coordinates).
  let lastBox: { off: number; right: number; top: number } | null = null;
  // By the panel's edge, at rest: the panel may have another width by the time it parks.
  const noteBox = () => {
    const b = hdrHost.getBoundingClientRect();
    const c = columnPlace();
    if (c) lastBox = { off: b.left - c.shift - c.rest, right: b.right - c.shift, top: b.top };
  };
  // Parked, it goes where the list goes: with an email closing it stood at the
  // folded panel's edge, over the unfolded one's bundles (Jay 2026-12-23).
  let riding: Animation | null = null;
  let stopRide: (() => void) | null = null;
  const putParking = () => {
    const c = columnPlace();
    if (!lastBox || !c) return false;
    const left = c.rest + lastBox.off;
    Object.assign(parking.style, { left: `${left}px`, top: `${lastBox.top}px`, width: `${lastBox.right - left}px` });
    return true;
  };
  const rideParked = () => {
    const a = columnGlide();
    if (a === riding) return;
    stopRide?.();
    stopRide = a ? rideGlide(parking, a) : null;
    riding = a;
  };
  const unpark = () => {
    stopRide?.();
    stopRide = riding = null;
  };
  /*
   * While parked, look for Gmail's toolbar in every frame, just before it is
   * painted (a ResizeObserver callback runs after all of the frame's other
   * callbacks): Gmail can show its new toolbar by a change our page watcher
   * doesn't see, and the toolbar then drew under the parked header for a
   * frame (QA 2026-12-13, live on 1.0.152).
   */
  let stopParkWatch: (() => void) | null = null;
  const watchParked = () => {
    if (stopParkWatch) return;
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;left:-9px;top:0;width:1px;height:1px;pointer-events:none';
    document.documentElement.append(probe);
    const until = Date.now() + 3000;
    let n = 0;
    let raf = 0;
    const ro = new ResizeObserver(() => {
      const parked = hdrHost.parentElement === parking;
      if (live && parked && Date.now() < until && toolbarAnchor()) placeHeader();
      // Not parked yet, but Gmail just hid the list's container: park in this
      // frame. Gmail hides it by a change above the part of the page our
      // watcher sees, and the header was gone for a frame at every bundle
      // switch (QA 2026-12-17, live 4 of 4).
      else if (live && !parked && hdrHost.offsetHeight === 0 && hdrHost.style.display !== 'none' && shownKey.peek() !== null && (snapshotUp() || toolbarCovered()) && !emailOpen()) park();
      // The panel folds or unfolds under it.
      if (live && hdrHost.parentElement === parking && columnGlide() !== riding) {
        putParking();
        rideParked();
      }
      const watching = hdrHost.parentElement === parking || snapshotUp() || toolbarCovered();
      if (!live || !watching || Date.now() >= until) stopParkWatch?.();
    });
    const tick = () => {
      probe.style.width = `${1 + (++n % 2)}px`;
      raf = requestAnimationFrame(tick);
    };
    stopParkWatch = () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      probe.remove();
      stopParkWatch = null;
    };
    ro.observe(probe);
    raf = requestAnimationFrame(tick);
  };
  const park = () => {
    if (!putParking()) return false;
    if (!parking.isConnected) document.body.append(parking);
    if (hdrHost.parentElement !== parking) parking.append(hdrHost);
    rideParked();
    watchParked();
    return true;
  };
  const placeHeader = () => {
    if (!live) return;
    const bar = toolbarAnchor();
    if (!bar && hdrHost.parentElement === parking && (snapshotUp() || toolbarCovered()) && !emailOpen()) return; // parked: wait for Gmail's new toolbar
    // No toolbar yet, but a snapshot already shows the bundle's rows (back from
    // a search, say): the header shows with them, where it sits on a bundle,
    // not a few frames later over an empty band (QA 2026-12-13).
    // Or a copy of the toolbar covers Gmail's while rows are ticked for e/d, and
    // Gmail hid its own under it: the header stays where it was, like the copy.
    if (!bar && shownKey.peek() !== null && (snapshotUp() || toolbarCovered()) && !emailOpen() && park()) {
      hdrHost.style.display = 'block';
      return;
    }
    // A pinned bundle's View all (allKey) keeps its header too.
    const show = !!bar && shownKey.peek() !== null && !(readerOpen.peek() && !splitView.peek());
    hdrHost.style.display = show ? 'block' : 'none';
    if (bar && hdrHost.parentElement === parking) unpark();
    if (bar && hdrHost.nextElementSibling !== bar) bar.parentElement?.insertBefore(hdrHost, bar);
    // Where it sits now, beside an open email too: it parks there when Gmail
    // takes its whole view out (Q85). Kept only from mutations, it was the
    // full list's spot, 130px right of where the new list came in (Q87).
    if (show && hdrHost.offsetHeight > 0 && hdrHost.parentElement !== parking) noteBox();
  };
  fx(() => {
    const b = shownBundle();
    // Full-view email: Gmail reuses the toolbar block, so leave its page alone.
    const fullEmail = readerOpen.value && !splitView.value;
    setBodyClass(IN_BUNDLE, !!b && !fullEmail);
    // The search box reads empty with the bundle's email open full view too.
    setBodyClass(HINT_BUNDLE, !!b);
    syncReadTop();
    syncSearchHint();
    if (b) releaseHintHold(); // the bundle's own hint rules take over
    setBundleLabel(b?.kind === 'label' ? (b.label ?? null) : null);
    placeHeader();
    // A switch over a snapshot: follow the header every frame until Gmail's list is in.
    if (b && snapshotUp()) watchParked();
  });
  fx(() => setBodyClass(PANEL_FOCUS, zone.value === 'panel'));
  fx(() => {
    header.shadowHost.dataset.theme = dark.value ? 'dark' : 'light';
    syncSearchHint(true); // Gmail's placeholder colour follows its theme
  });
  every(placeHeader, 700);
  // A toolbar copy just went up (e/d tick rows under it): watch every frame while it stays.
  // (Not measured here: where it sits is known, and a read right after the copy went in styled the whole page, 70ms on every e in a long bundle, live 2026-12-22, Q237.)
  const onCover = () => { if (live && shownKey.peek() !== null) watchParked(); };
  document.addEventListener(TOOLBAR_COVER_EVENT, onCover);
  undo.push(() => document.removeEventListener(TOOLBAR_COVER_EVENT, onCover));
  // The hint follows the input by itself (lib/gmail-dom/searchHint); this picks up an input Gmail makes anew.
  every(() => { if (live && document.body.classList.contains(HINT_BUNDLE)) watchSearchHint(); }, 700);
  // Follow Gmail's container swap in the same frame: only when the header has dropped out of view.
  const inRows = (r: MutationRecord) => r.target instanceof Element && !!r.target.closest('tr.zA, tbody');
  setOnMutation((recs) => {
    if (hdrHost.style.display === 'none') {
      // Hidden while Gmail had no toolbar for the bundle on screen: back in the
      // frame the toolbar shows, not at the next read (1 run in ~40, e2e back-header).
      if (shownKey.peek() !== null && toolbarAnchor()) placeHeader();
      return;
    }
    // Parked, and Gmail's new toolbar is in: back onto it in this same frame.
    // Left parked, the toolbar drew at the top of the list, under the parked
    // header, until the next timed check (Home showed the two overlapping, 12-13).
    if (hdrHost.parentElement === parking && toolbarAnchor()) return placeHeader();
    // Changes in the list's rows only (a tick, the cursor, a row out) don't move it: no measuring, that styles the page once more (Q237).
    if (recs?.every(inRows) && hdrHost.isConnected && hdrHost.parentElement !== parking) return;
    if (hdrHost.offsetHeight > 0) {
      if (hdrHost.parentElement !== parking) noteBox();
      return;
    }
    if (toolbarAnchor()) return placeHeader();
    // Only while a snapshot bridges a bundle switch. Opening an email also
    // hides the list, and the header must go then (it sat on the email's toolbar).
    if (shownKey.peek() !== null && (snapshotUp() || toolbarCovered()) && !emailOpen()) park();
  });
  const checkTheme = () => {
    const d = gmailIsDark();
    if (d !== dark.value) dark.value = d;
    if (document.body.classList.contains('gb-dark') !== d) {
      document.body.classList.toggle('gb-dark', d);
      try {
        localStorage.setItem('gb-dark', d ? '1' : '0'); // the first-load skeleton draws in this theme
      } catch {
        /* storage blocked */
      }
    }
  };
  const stopWatch = watchGmail(() => {
    if (!live) return;
    checkTheme();
    // Hidden for Meet or Chat: back as soon as the mail's list is.
    if (!host.isConnected || host.style.display === 'none') place();
    placeHeader();
  });
  undo.push(stopWatch);
  // Gmail changes its theme by swapping a style element in <head> (and a body
  // class): nothing in the list changes, so the check above never ran and the
  // panel kept the old theme (dark text on dark, or light on light) until the
  // next click in Gmail (live 2026-12-20).
  let themeFrame = 0;
  // Our own classes on the body come and go with every copy of the list. They
  // say nothing about Gmail's theme, and looking anyway laid the page out once
  // more in the very frame the copy shows (50ms live, 2026-12-22, Q199).
  const gmailClasses = () => [...document.body.classList].filter((c) => !c.startsWith('gb-')).join(' ');
  let bodyClasses = gmailClasses();
  const themeWatch = new MutationObserver((ms) => {
    const was = bodyClasses;
    bodyClasses = gmailClasses();
    if (bodyClasses === was && ms.every((m) => m.target === document.body)) return;
    if (themeFrame) return;
    themeFrame = requestAnimationFrame(() => {
      themeFrame = 0;
      if (live) checkTheme();
    });
  });
  themeWatch.observe(document.head, { childList: true, subtree: true, characterData: true });
  themeWatch.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  undo.push(() => {
    themeWatch.disconnect();
    cancelAnimationFrame(themeFrame);
  });
  // Gmail opens on its plain inbox; land on Home instead.
  // Turning bundles on from the plain inbox lands there too, once the panel has opened.
  if (open) {
    const opening = open;
    // Two frames: the setup above lays out and paints first.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        opening();
        setTimeout(() => {
          if (live) startOnHome();
        }, GLIDE_MS + 20);
      }),
    );
  } else startOnHome();
  // The panel has its place now (and Home's start keeps the list hidden as
  // long as it needs): let Gmail's main area show.
  markReady();
  // Gmail's keyboard shortcuts must be on for our keys: the panel says so if not.
  void checkShortcuts(() => live);
  undo.push(() => (shortcutsOff.value = false));

  /* ---------- keyboard layer ---------- */
  const stopKeys = installKeyLayer({
    toggleKey: TOGGLE_KEY,
    onToggle: togglePanel,
  });
  undo.push(stopKeys);
  undo.push(hookGmailRefresh());

  /*
   * Turned off: the panel folds away first, with the page as it is, and only
   * then does the page go back to plain Gmail and Gmail to its inbox. Started
   * in the same frame as Gmail's navigation, the fold stood still for 117ms
   * and jumped from 208px to 22px (QA 2026-12-13).
   */
  return () =>
    new Promise<void>((resolve) => {
      live = false;
      const inBundle = activeKey.peek() !== null;
      const finish = () => {
        // Newest first, then hand Gmail its plain page back.
        for (const fn of undo.reverse()) fn();
        dropSnapshot(false);
        homeOff();
        activeKey.value = null;
        allKey.value = null;
        setOnMutation(null);
        header.remove();
        panel.remove();
        host.remove();
        hdrHost.remove();
        stopParkWatch?.();
        parking.remove();
        removeReadTop();
        clearPageMarks();
        nudgeGmailLayout(true);
        // A bundle is a search Gmail can't name: plain Gmail starts from its inbox.
        if (inBundle && !emailOpen()) go('#inbox');
        resolve();
      };
      if (!host.isConnected || host.offsetWidth === 0 || overlay) return finish();
      const st = host.style;
      st.setProperty('transition', `${SLIDE}, opacity 120ms linear`);
      st.setProperty('flex', `0 0 ${gutter}px`);
      st.setProperty('width', `${gutter}px`);
      st.setProperty('opacity', '0');
      setTimeout(finish, SLIDE_MS + 20);
    });
}

function waitFor<T>(fn: () => T | null, timeout: number): Promise<T | null> {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const tick = () => {
      const v = fn();
      if (v || Date.now() - t0 > timeout) return resolve(v);
      setTimeout(tick, 250);
    };
    tick();
  });
}

/**
 * Gmail's main area is hidden from document_start until this (see
 * entrypoints/gmail-boot.content): an attribute, not a gb- class, so turning
 * bundles off (which clears our classes) never hides Gmail again.
 */
function markReady() {
  document.documentElement.setAttribute('data-gb-ready', '');
}
