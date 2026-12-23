/*
 * The label picker (l on a mail row or an open email). Jay's pick B,
 * 2026-12-14 (docs: /mnt/project-files/gmail-home-bundle/docs/labels-1214/B.png):
 * a search box over the list, the conversation's labels first with a check,
 * then the rest. Type to find, ↑ ↓ to move, Enter adds or takes off.
 *
 * Add one, take off another (Jay 2026-12-16, replacing "one pick, then
 * back" of 12-15): Enter or a click adds or takes off a label and the picker
 * stays open, the box keeps its text, selected, so the next name typed
 * replaces it. ← goes back: from a search to all the labels, then closes;
 * Esc closes at once. Focus returns to the row (or the email).
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { gmailMain } from '../../lib/gmail-dom/layout';
import { bundles } from '../../lib/state';
import { closeLabelPicker, labelsFor, picker, registerPickerInput, registerPickerKeys, pickSoon, toggleLabel, type PickLabel } from '../../lib/keys/labelPicker';

const CHECK = (
  <svg class="lp-chk" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
);
const SOME = (
  <svg class="lp-chk" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M6 12h12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" />
  </svg>
);
const TAG = (
  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h11l5 7-5 7h-11A1.5 1.5 0 0 1 3 17.5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" />
  </svg>
);

/** Where the box sits: over Gmail's list, near its top. */
function place(): { left: number; top: number } {
  const r = gmailMain()?.getBoundingClientRect();
  const w = 460;
  const left = r ? r.left + Math.max(16, (r.width - w) / 2) : Math.max(16, (innerWidth - w) / 2);
  const top = r ? r.top + 56 : 120;
  return { left: Math.round(left), top: Math.round(top) };
}

function Name({ name, q }: { name: string; q: string }) {
  // A nested label shows its path quietly: Projects/ Atlas.
  const cut = name.lastIndexOf('/');
  const parent = cut >= 0 ? name.slice(0, cut + 1) : '';
  const leaf = name.slice(cut + 1);
  const mark = (t: string) => {
    if (!q) return t;
    const i = t.toLowerCase().indexOf(q.toLowerCase());
    return i < 0 ? t : (
      <>
        {t.slice(0, i)}
        <b>{t.slice(i, i + q.length)}</b>
        {t.slice(i + q.length)}
      </>
    );
  };
  return (
    <span class="lp-n">
      {parent && <span class="lp-p">{mark(parent)}</span>}
      {mark(leaf)}
    </span>
  );
}

/** How tall the list of labels was the last time. */
let lastHeight = 0;
/**
 * Room for the labels while Gmail's menu is on its way (~0.2s): the picker
 * came up small and grew to three times its height once they were there (live
 * 2026-12-22, Q157). As tall as last time; the first time, as the bundles'
 * labels and Gmail's four categories would be, never more than the list's most.
 */
function loadingHeight(): string {
  const n = new Set(bundles.peek().map((b) => b.label).filter(Boolean)).size + 4;
  const h = (lastHeight || n * 36 + 60) - 6; // less the list's own 6px at the end
  return `min(${h}px, 354px, calc(100vh - 266px))`;
}

export function LabelPicker() {
  const p = picker.value?.shut ? null : picker.value;
  const [q, setQ] = useState('');
  const [hi, setHi] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState(place);
  const open = !!p;

  // Clean as it closes: emptied only once open, the next one showed the last
  // search and its few labels for ~0.2s first (live 2026-12-22, Q247).
  useLayoutEffect(() => {
    if (open) return;
    setQ('');
    setHi(0);
  }, [open]);
  useEffect(() => {
    if (!open) return;
    setQ('');
    setHi(0);
    setPos(place());
    const focus = () => input.current?.focus({ preventScroll: true });
    focus();
    // Focus that went to Gmail comes back here, and every key typed while
    // the picker is open comes to onKey (lib/keys/labelPicker installPickerGuard).
    registerPickerInput(focus);
    registerPickerKeys((e, inside) => keyRef.current?.(e, inside));
    // Anything of Gmail's drawn above the dim (the scrim takes the rest): a press there closes.
    const onDown = (e: PointerEvent) => {
      if (!e.composedPath().some((n) => n instanceof HTMLElement && n.dataset?.gbLabels !== undefined)) void closeLabelPicker();
    };
    document.addEventListener('pointerdown', onDown, true);
    const onResize = () => setPos(place());
    addEventListener('resize', onResize);
    return () => {
      registerPickerInput(null);
      registerPickerKeys(null);
      document.removeEventListener('pointerdown', onDown, true);
      removeEventListener('resize', onResize);
    };
  }, [open]);

  const shown = useMemo(() => {
    const all = p?.labels ?? p?.soon ?? [];
    if (q) {
      return { flat: labelsFor(all, q), on: [] as PickLabel[], rest: [] as PickLabel[] };
    }
    return { flat: null, on: all.filter((l) => l.was !== 'off'), rest: all.filter((l) => l.was === 'off') };
  }, [p?.labels, p?.soon, q]);
  const order = shown.flat ?? [...shown.on, ...shown.rest];

  useEffect(() => {
    if (hi >= order.length) setHi(Math.max(0, order.length - 1));
  }, [order.length]);
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-i="${hi}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [hi]);

  // The whole list takes over from the labels known so far: the highlight stays on its label.
  const lit = useRef('');
  useLayoutEffect(() => {
    if (!p?.labels || !lit.current || (!q && !hi)) return;
    const i = order.findIndex((l) => l.name === lit.current);
    if (i >= 0 && i !== hi) setHi(i);
  }, [p?.labels]);
  useLayoutEffect(() => {
    lit.current = order[hi]?.name ?? '';
  });

  // The next one opens at this height (see loadingHeight).
  useLayoutEffect(() => {
    if (p?.labels && !q && listRef.current) lastHeight = listRef.current.offsetHeight;
  }, [p?.labels, q]);

  // Enter typed before the labels were there: it goes on what it means then.
  // Before anything else can happen: an Esc right behind it closed the picker with nothing done.
  const enter = useRef(false);
  const [entered, setEntered] = useState(0);
  useLayoutEffect(() => {
    if (!open) enter.current = false;
    if (!(p?.labels || p?.soon) || !enter.current) return;
    // Not among the labels known so far: it may be in the whole list.
    if (!p.labels && !order[hi]) return;
    enter.current = false;
    if ((!q && p.labels) || !order[hi]) return;
    if (p.labels) toggleLabel(order[hi].name);
    else pickSoon(order[hi].name);
    input.current?.select();
  }, [open, p?.labels, entered]);

  const keyRef = useRef<((e: KeyboardEvent, inside: boolean) => void) | null>(null);
  keyRef.current = p ? (e: KeyboardEvent, inside: boolean) => onKey(e, inside) : null;
  if (!p) return null;

  const onKey = (e: KeyboardEvent, inside: boolean) => {
    if (e.isComposing) return; // Korean input: Enter ends the syllable, not a pick
    if (!inside) {
      // Focus was somewhere else for a moment (it is on its way back): the
      // key still belongs here, never to the list behind.
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key.length === 1) {
        e.preventDefault();
        setQ((v) => v + e.key);
        setHi(0);
        return;
      }
      if (e.key === 'Backspace') {
        e.preventDefault();
        setQ((v) => v.slice(0, -1));
        setHi(0);
        return;
      }
      if (!['ArrowDown', 'ArrowUp', 'ArrowLeft', 'Enter', 'Escape', 'Tab'].includes(e.key)) {
        e.preventDefault();
        return;
      }
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHi((h) => Math.min(order.length - 1, h + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHi((h) => Math.max(0, h - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (!p.labels) {
        enter.current = true;
        setEntered((n) => n + 1);
      } else pick(order[hi]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      // Enter, then Esc before any label was there: still done.
      const typed = enter.current && q ? { q, at: hi } : undefined;
      // Once: done here as well when the labels came, it went on and off again (a label no email in the inbox has, QA 2026-12-23, Q319).
      enter.current = false;
      void closeLabelPicker(typed);
    } else if (e.key === 'ArrowLeft') {
      // ← is "back" everywhere in Tidings (an open email to its list, the list
      // to the panel): here one step at a time. After a search it goes back to
      // all the labels; with nothing typed it closes the picker (Jay
      // 2026-12-17: it closed at once, the same as Esc).
      e.preventDefault();
      if (q) {
        setQ('');
        setHi(0);
      } else void closeLabelPicker();
    } else if (e.key === 'Tab') {
      e.preventDefault();
    }
  };

  /** Add or take off. The picker stays for the next one. */
  const pick = (l: PickLabel | undefined) => {
    if (!l) return;
    if (p.labels) toggleLabel(l.name);
    else pickSoon(l.name);
    const el = input.current;
    if (el) {
      el.focus({ preventScroll: true });
      el.select();
    }
  };

  const row = (l: PickLabel, i: number) => (
    <div
      key={l.name}
      data-i={i}
      class={`lp-i${i === hi ? ' hi' : ''}${l.state !== 'off' ? ' on' : ''}${l.pending ? ' pending' : ''}${l.failed ? ' failed' : ''}`}
      role="option"
      aria-selected={i === hi}
      aria-checked={l.state === 'on' ? 'true' : l.state === 'some' ? 'mixed' : 'false'}
      title={l.failed ? 'Gmail didn’t take this change. Try again.' : l.name}
      onPointerMove={() => i !== hi && setHi(i)}
      onClick={() => pick(l)}
    >
      <span class="lp-sq" style={l.color ? { background: l.color } : undefined} />
      <Name name={l.name} q={q} />
      {l.state === 'on' ? CHECK : l.state === 'some' ? SOME : null}
    </div>
  );

  let i = 0;
  const listed = p.labels ?? p.soon;
  const ctx = p.many > 1 ? `${p.many} conversations` : p.subject;
  return (
    <div class="lp-wrap">
      {/* The dim takes the pointer: a click on it closes the picker and never reaches the mail behind. */}
      <div class="lp-scrim" onClick={() => void closeLabelPicker()} />
      <div class="lp" role="dialog" aria-label="Labels" style={{ left: `${pos.left}px`, top: `${pos.top}px` }}>
        <div class="lp-h">
          {TAG}
          <input
            ref={input}
            value={q}
            placeholder="Add or remove labels"
            spellcheck={false}
            autocomplete="off"
            aria-label="Find a label"
            onInput={(e) => {
              setQ((e.target as HTMLInputElement).value);
              setHi(0);
            }}
          />
        </div>
        {(ctx || p.from) && (
          <div class="lp-ctx">
            {ctx}
            {p.from && <span> · {p.from}</span>}
          </div>
        )}
        <div class="lp-list" ref={listRef} role="listbox">
          {p.error && <div class="lp-empty">{p.error}</div>}
          {!listed && !p.error && <div class="lp-loading" style={{ height: loadingHeight() }} />}
          {shown.flat && listed && (shown.flat.length ? shown.flat.map((l) => row(l, i++)) : p.labels && <div class="lp-empty">No label named “{q}”</div>)}
          {!shown.flat && listed && (
            <>
              {shown.on.length > 0 && <div class="lp-sec">On this {p.many > 1 ? 'selection' : 'conversation'}</div>}
              {shown.on.map((l) => row(l, i++))}
              {shown.rest.length > 0 && <div class="lp-sec">{shown.on.length ? 'Add' : 'Labels'}</div>}
              {shown.rest.map((l) => row(l, i++))}
            </>
          )}
        </div>
        <div class="lp-f">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd> move
          </span>
          <span>
            <kbd>Enter</kbd> add / remove
          </span>
          <span>
            <kbd>←</kbd> back
          </span>
          <span>
            <kbd>Esc</kbd> done
          </span>
        </div>
      </div>
    </div>
  );
}
