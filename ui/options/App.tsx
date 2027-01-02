/**
 * The extension's options page: a left menu like Gmail's sidebar, the label
 * log as a table, opened from Settings in the panel footer. It shows the Gmail account it was opened
 * from, and names it; there is no account picker.
 */
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useSignal } from '@preact/signals';
import {
  account,
  askLabels,
  labels,
  clearLog,
  filterList,
  followPanel,
  runSort,
  sortJob,
  stopSort,
  unwatchSortState,
  watchSort,
  exportSettings,
  importSettings,
  init,
  knownLabels,
  log,
  prefs,
  resetSettings,
  setPrefs,
  setSettings,
  settings,
} from '../../lib/options/store';
import type { LabelChange } from '../../lib/app/labelLog';
import { GMAIL_VIEWS, MAX_VIEWS, type GmailView } from '../../lib/core/gmailViews';
import type { HomeSection } from '../../lib/core/home';
import { pinnedAs, pinnedBundles, pinnedWith } from '../../lib/core/panel';
import { download, labelLogCsv, labelLogJson } from '../../lib/options/logFile';
import { OURS } from '../../lib/screen/ours';
import { VIEW_BOX, VIEW_ICONS } from '../../lib/widgets/viewIcons';
import { COLORS, leafOf, outerOf, within, type Label } from '../../lib/labels/protocol';
import { STALE_MS, type FilterInfo, type SortJob } from '../../lib/sort/protocol';

const SECTIONS = [
  { id: 'general', name: 'General' },
  { id: 'bundles', name: 'Bundles' },
  { id: 'sidebar', name: 'Sidebar' },
  { id: 'labels', name: 'Labels' },
  { id: 'sort', name: 'Sort mail' },
  { id: 'home', name: 'Home' },
  { id: 'keys', name: 'Keys' },
  { id: 'log', name: 'Label log' },
  { id: 'data', name: 'Backup' },
] as const;
type SectionId = (typeof SECTIONS)[number]['id'];

const sectionFromHash = (): SectionId => {
  const h = location.hash.slice(1);
  return (SECTIONS.find((s) => s.id === h)?.id ?? 'general') as SectionId;
};

export function App() {
  const [section, setSection] = useState<SectionId>(sectionFromHash);
  const ready = useSignal(false);

  useEffect(() => {
    const off = followPanel();
    void init().then(() => (ready.value = true));
    const onHash = () => setSection(sectionFromHash());
    addEventListener('hashchange', onHash);
    // The hash may have changed between the first render and now.
    onHash();
    return () => {
      off();
      removeEventListener('hashchange', onHash);
    };
  }, []);

  useEffect(() => {
    document.title = `${SECTIONS.find((s) => s.id === section)!.name} - Tidings settings`;
    scrollTo(0, 0);
  }, [section]);

  return (
    <div class="page">
      <nav class="menu" aria-label="Settings">
        <h1>Settings</h1>
        {account.value && (
          <p class="who" title={account.value}>
            {account.value}
          </p>
        )}
        <div class="links">
          {SECTIONS.map((s) => (
            <a key={s.id} href={`#${s.id}`} class={s.id === section ? 'on' : ''} aria-current={s.id === section ? 'page' : undefined}>
              {s.name}
              {s.id === 'log' && log.value.length > 0 && <span class="n">{log.value.length}</span>}
            </a>
          ))}
        </div>
      </nav>
      <main class="card">
        {!ready.value ? null : !account.value ? (
          <Empty />
        ) : (
          <>
            {section === 'general' && <General />}
            {section === 'bundles' && <Bundles />}
            {section === 'sidebar' && <Sidebar />}
            {section === 'labels' && <Labels key={account.value} />}
            {section === 'sort' && <SortMail key={account.value} />}
            {section === 'home' && <Home />}
            {section === 'keys' && <Keys />}
            {section === 'log' && <Log />}
            {section === 'data' && <Data />}
          </>
        )}
      </main>
    </div>
  );
}

function Empty() {
  return (
    <section>
      <h2>Nothing here yet</h2>
      <p class="sub">Open Gmail once with the extension on. Its settings show up here after that.</p>
    </section>
  );
}

/* ---------- building blocks ---------- */

function Head({ title, sub, children }: { title: string; sub?: string; children?: ComponentChildren }) {
  return (
    <div class="head">
      <div class="grow">
        <h2>{title}</h2>
        {sub && <p class="sub">{sub}</p>}
      </div>
      {children}
    </div>
  );
}

function Switch(props: { label: string; note?: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <label class="row">
      <span class="grow">
        <span class="lbl">{props.label}</span>
        {props.note && <span class="note">{props.note}</span>}
      </span>
      <input
        type="checkbox"
        role="switch"
        class="switch"
        checked={props.on}
        onChange={(e) => props.onChange((e.currentTarget as HTMLInputElement).checked)}
      />
    </label>
  );
}

const STEP: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/** One of a few, as radio buttons are: Tab goes to the chosen one, the arrows choose. */
function Choice<T extends string>(props: { label: string; note?: string; value: T; options: { v: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div class="row">
      <span class="grow">
        <span class="lbl">{props.label}</span>
        {props.note && <span class="note">{props.note}</span>}
      </span>
      <div
        class="seg"
        role="radiogroup"
        aria-label={props.label}
        onKeyDown={(e) => {
          const by = STEP[e.key];
          if (!by || e.altKey || e.ctrlKey || e.metaKey) return;
          e.preventDefault();
          const n = props.options.length;
          const to = (props.options.findIndex((o) => o.v === props.value) + by + n) % n;
          props.onChange(props.options[to]!.v);
          (e.currentTarget as HTMLElement).querySelectorAll('button')[to]!.focus();
        }}
      >
        {props.options.map((o) => (
          <button key={o.v} role="radio" aria-checked={o.v === props.value} tabIndex={o.v === props.value ? 0 : -1} class={o.v === props.value ? 'on' : ''} onClick={() => props.onChange(o.v)}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function Sq({ label }: { label: string }) {
  const c = knownLabels.value.get(label);
  return <span class="sq" style={c ? { background: c } : undefined} aria-hidden="true" />;
}

const leaf = (l: string) => l.split('/').pop() ?? l;

/* ---------- General ---------- */

function General() {
  const p = prefs.value;
  /** A key is down on the width. It is kept once, on letting go, as with the mouse: each step of a held arrow says that it was changed, and the browser refuses more than 120 writes a minute. */
  const keyed = useRef(false);
  const keep = () => {
    keyed.current = false;
    setPrefs({ width: prefs.peek().width });
  };
  return (
    <section>
      <Head title="General" />
      <Switch label="After a bundle is emptied, go to the next one" on={p.autoAdvance} onChange={(v) => setPrefs({ autoAdvance: v })} />
      <h3>Split view</h3>
      <Switch label="Collapse the panel while an email is open" note="Gives the email more room. \ brings the panel back." on={p.autoCollapse} onChange={(v) => setPrefs({ autoCollapse: v })} />
      <Switch label="Hide the reading pane until an email is open" on={p.hideEmptyPane} onChange={(v) => setPrefs({ hideEmptyPane: v })} />
      <Switch label="Mark read as soon as an email opens" note="It stays read, also if you move on at once. Off: Gmail decides, by its own setting." on={p.markReadOnOpen} onChange={(v) => setPrefs({ markReadOnOpen: v })} />
      <h3>Panel</h3>
      <div class="row">
        <span class="grow">
          <span class="lbl">Width</span>
          <span class="note">Same as dragging the panel's edge</span>
        </span>
        <input
          type="range"
          class="range"
          min={208}
          max={440}
          step={4}
          value={p.width}
          onInput={(e) => (prefs.value = { ...p, width: +(e.currentTarget as HTMLInputElement).value })}
          onKeyDown={() => (keyed.current = true)}
          onChange={() => !keyed.current && keep()}
          onKeyUp={keep}
          onBlur={() => keyed.current && keep()}
          aria-label="Panel width"
        />
        <span class="val">{p.width} px</span>
      </div>
    </section>
  );
}

/* ---------- Bundles ---------- */

function Bundles() {
  const s = settings.value;
  // With a bundle per top label those are what there is to pin or hide.
  const known = [...new Set([...knownLabels.value.keys()].map((l) => (s.nested === 'parent' ? l.split('/')[0]! : l)))].sort((a, b) => a.localeCompare(b));
  const pinned = pinnedBundles(s);
  const taken = [...pinned, ...s.hidden];
  return (
    <section>
      <Head title="Bundles" />
      <Choice
        label="A bundle is done when"
        value={s.countMode}
        options={[
          { v: 'all', label: 'No mail left' },
          { v: 'unread', label: 'No unread left' },
        ]}
        onChange={(v) => setSettings({ countMode: v })}
      />
      <Switch label="Hide bundles that are done" note="Pinned bundles always stay." on={s.hideDone} onChange={(v) => setSettings({ hideDone: v })} />
      <Switch label="Show a No label bundle" note="Inbox mail with no label of yours." on={s.showNoLabel} onChange={(v) => setSettings({ showNoLabel: v })} />
      <Choice
        label="Nested labels"
        note={'For labels like "Clients/Acme"'}
        value={s.nested}
        options={[
          { v: 'leaf', label: 'A bundle each' },
          { v: 'parent', label: 'One per top label' },
        ]}
        onChange={(v) => setSettings({ nested: v })}
      />

      <h3>Pinned</h3>
      <p class="note top">Pinned bundles stay at the top, in this order, even when done. Drag to reorder.</p>
      <OrderedList items={pinned} onOrder={(order) => setSettings({ pinned: pinnedAs(s, order) })} onRemove={(l) => setSettings({ pinned: pinnedWith(s, l, false) })} />
      <AddLabel exclude={taken} known={known} verb="Pin" onAdd={(l) => setSettings({ pinned: pinnedWith(s, l, true) })} />

      <h3>Hidden</h3>
      <p class="note top">Labels that never become a bundle. Their mail goes to its other labels, or No label.</p>
      <OrderedList items={s.hidden} onRemove={(l) => setSettings({ hidden: s.hidden.filter((x) => x !== l) })} />
      <AddLabel exclude={taken} known={known} verb="Hide" onAdd={(l) => setSettings({ hidden: [...s.hidden, l] })} />
    </section>
  );
}

/* ---------- Sidebar ---------- */

const viewName = (id: string) => GMAIL_VIEWS.find((v) => v.id === id)!.name;

function ViewIcon({ id }: { id: string }) {
  return (
    <svg class="vi" viewBox={VIEW_BOX} width="18" height="18" aria-hidden="true">
      <path fill="currentColor" d={VIEW_ICONS[id as GmailView]} />
    </svg>
  );
}

function Sidebar() {
  const views = prefs.value.views;
  const full = views.length >= MAX_VIEWS;
  /** The switch that was pressed goes over to the other list: the focus goes with it. */
  const pressed = useRef<GmailView | null>(null);
  const here = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (pressed.current) here.current?.querySelector<HTMLElement>(`.switch[aria-label="${viewName(pressed.current)}"]`)?.focus();
    pressed.current = null;
  }, [views]);
  const flip = (id: GmailView, on: boolean) => ((pressed.current = id), setPrefs({ views: on ? [...views, id] : views.filter((v) => v !== id) }));
  const flips = (id: GmailView) => <input type="checkbox" role="switch" class="switch" aria-label={viewName(id)} checked={views.includes(id)} disabled={full && !views.includes(id)} onChange={(e) => flip(id, e.currentTarget.checked)} />;
  return (
    <section ref={here}>
      <Head title="Sidebar" sub={`Gmail's own views. Up to ${MAX_VIEWS} stand as icons at the bottom of the sidebar.`} />
      <h3 class="of">
        In the sidebar
        <span class="note always">
          {views.length} of {MAX_VIEWS}
        </span>
      </h3>
      <p class="note top">{views.length ? 'Drag to reorder.' : 'None. Turn one on below.'}</p>
      <OrderedList items={views} onOrder={(v) => setPrefs({ views: v as GmailView[] })} draw={(v) => [<ViewIcon id={v} />, viewName(v)]} end={(v) => flips(v as GmailView)} />

      <h3>In the ··· menu</h3>
      {full && <p class="note top">Turn one off above to add another.</p>}
      <ul class="items views">
        {GMAIL_VIEWS.filter((v) => !views.includes(v.id)).map((v) => (
          <li key={v.id} class={full ? 'off' : ''}>
            <ViewIcon id={v.id} />
            <span class="grow">{v.name}</span>
            {flips(v.id)}
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ---------- Labels ---------- */

/** What is open: a label, or one that is new (`from` null), and what of it is to be another way. Left out: that is as Gmail has it. */
interface Draft {
  from: string | null;
  name?: string;
  /** The label it is inside of, '' at the top. */
  outer?: string;
  color?: string | null;
}

const joined = (outer: string, name: string): string => (outer ? `${outer}/${name}` : name);
const deep = (path: string): number => path.split('/').length - 1;

function Labels() {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [shut, setShut] = useState<readonly string[]>([]);
  /** They are being read, and apart from that one of them is being changed. */
  const [reading, setReading] = useState(true);
  const [busy, setBusy] = useState<'save' | 'remove' | null>(null);
  const [error, setError] = useState('');
  /** No tab of Gmail answered. */
  const [none, setNone] = useState(false);
  /** The user is asked whether these go: one, and those inside it. */
  const [asking, setAsking] = useState<string[] | null>(null);
  const here = useRef<HTMLElement>(null);

  const list = async () => {
    setReading(true);
    const came = await askLabels({ kind: 'list' });
    setReading(false);
    setNone(!came);
    if (came?.error) setError(came.error);
  };
  /** Gmail is to change one. Null: no tab of it answered. */
  const change = async (what: Parameters<typeof askLabels>[0] & { kind: 'save' | 'remove' }) => {
    setBusy(what.kind);
    setError('');
    const came = await askLabels(what);
    setBusy(null);
    setNone(!came);
    setError(came ? (came.error ?? '') : 'Gmail did not answer.');
    // (It is done, and how they are now is not known.)
    if (came && !came.labels && (came.saved || !came.error)) void list();
    return came;
  };
  useEffect(() => void list(), []);
  // The user was sent to Gmail and comes back: its tab is asked again.
  const lacks = none || !labels.value;
  useEffect(() => {
    if (!lacks || reading || busy) return;
    const back = () => document.visibilityState === 'visible' && (setError(''), void list());
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [lacks, reading, busy]);

  /** The form is gone: the focus goes to this label, or to the button for a new one. */
  const goes = useRef<string | null>(null);
  const shuts = (to: string | null = '') => ((goes.current = to ?? ''), setDraft(null));
  useLayoutEffect(() => {
    if (goes.current === null || draft) return;
    const to = [...here.current!.querySelectorAll<HTMLElement>('.nm')].find((b) => b.title === goes.current);
    goes.current = null;
    (to ?? here.current!.querySelector<HTMLElement>('.new'))?.focus();
  });

  const all = labels.value ?? [];
  const paths = all.map((l) => l.path);
  const has = (path: string) => paths.some((p) => p !== path && within(p, path));
  const shown = all.filter((l) => !shut.some((s) => s !== l.path && within(l.path, s)));
  const was = all.find((l) => l.path === draft?.from);
  const open = (path: string | null) => {
    setError('');
    setDraft(path !== null && draft?.from === path ? null : { from: path });
  };

  const save = async () => {
    if (!draft || busy) return;
    const { from } = draft;
    const name = (draft.name ?? leafOf(from ?? '')).trim();
    const path = joined(draft.outer ?? outerOf(from ?? ''), name);
    if (!name) return setError('Give the label a name.');
    if (name.includes('/')) return setError('A name cannot have a “/” in it. To put a label in another one, use Inside.');
    if (path !== from && paths.some((p) => p.toLowerCase() === path.toLowerCase() && p !== from)) return setError('There is a label with this name already.');
    const color = draft.color === (was?.color ?? null) ? undefined : draft.color;
    if (path === from && color === undefined) return shuts(from);
    const came = await change({ kind: 'save', from, path, color });
    if (!came) return;
    // (What it is in is unfolded: it is to be seen where it went.)
    if (came.saved) setShut((s) => s.map((p) => (from !== null && within(p, from) ? path + p.slice(from.length) : p)).filter((p) => p === path || !within(path, p)));
    if (!came.error) shuts(path);
    else if (came.saved) setDraft({ from: path });
  };
  const remove = async (gone: string[]) => {
    const at = shown.findIndex((l) => l.path === gone[0]);
    const next = shown.slice(at).find((l) => !within(l.path, gone[0]!)) ?? shown[at - 1];
    const came = await change({ kind: 'remove', all: gone });
    if (came && !came.error) shuts(next?.path);
  };

  const gmail = `https://mail.google.com/mail/u/?authuser=${encodeURIComponent(account.value ?? '')}`;
  const form = draft && (
    <LabelForm
      key={draft.from ?? ''}
      draft={draft}
      onDraft={setDraft}
      outers={paths.filter((p) => draft.from === null || !within(p, draft.from))}
      own={was?.color ?? null}
      paints={draft.from === null || !!was?.listed}
      busy={busy}
      error={error}
      onSave={() => void save()}
      onCancel={() => (setError(''), shuts(draft.from))}
      onDelete={() => (setError(''), setAsking(paths.filter((p) => within(p, draft.from!))))}
    />
  );
  return (
    <section class="labels" ref={here}>
      <Head title="Labels" sub="Your Gmail labels. Changes here change them in Gmail.">
        <button class="btn tonal new" disabled={!labels.value || !!busy} onClick={() => open(null)}>
          <svg viewBox="0 -960 960 960" width="18" height="18" aria-hidden="true">
            <path fill="currentColor" d="M450-450H200v-60h250v-250h60v250h250v60H510v250h-60v-250Z" />
          </svg>
          New label
        </button>
      </Head>
      {none && !reading && !busy && (
        <p class="empty">
          Open <a href={gmail} target="_blank" rel="noreferrer">Gmail for {account.value}</a> in a tab, then come back here.
        </p>
      )}
      {error && !none && !(draft && (draft.from === null || shown.some((l) => l.path === draft.from))) && <p class="wrong" role="alert">{error}</p>}
      {!labels.value && reading && <p class="empty">Reading your labels from Gmail…</p>}
      {labels.value && !all.length && !draft && !none && <p class="empty">You have no labels yet.</p>}
      {draft?.from === null && form}
      <ul class="tree">
        {shown.map((l) => {
          const on = draft?.from === l.path;
          const folded = shut.includes(l.path);
          return (
            <li key={l.path} style={{ '--deep': deep(l.path) }}>
              <div class={on ? 'lr on' : 'lr'}>
                {has(l.path) ? (
                  <button class="ic fold" aria-label={`Labels in ${leafOf(l.path)}`} aria-expanded={!folded} onClick={() => setShut(folded ? shut.filter((p) => p !== l.path) : [...shut, l.path])}>
                    <svg viewBox="0 -960 960 960" width="18" height="18" aria-hidden="true">
                      <path fill="currentColor" d="M480-360 280-559h400L480-360Z" />
                    </svg>
                  </button>
                ) : (
                  <span class="fold" />
                )}
                <span class="sq" style={{ background: l.color ?? ((!l.listed && knownLabels.value.get(l.path)) || undefined) }} aria-hidden="true" />
                <button class="nm" title={l.path} aria-expanded={on} disabled={!!busy} onClick={() => open(l.path)}>
                  {leafOf(l.path)}
                </button>
              </div>
              {on && form}
            </li>
          );
        })}
      </ul>
      {asking && <AskDelete all={asking} onAnswer={(yes) => (setAsking(null), yes && void remove(asking))} />}
    </section>
  );
}

function LabelForm(props: { draft: Draft; onDraft: (d: Draft) => void; outers: string[]; own: string | null; paints: boolean; busy: 'save' | 'remove' | null; error: string; onSave: () => void; onCancel: () => void; onDelete: () => void }) {
  const { draft, onDraft, busy, own } = props;
  const color = draft.color === undefined ? own : draft.color;
  const field = useRef<HTMLInputElement>(null);
  // (Gmail had the say meanwhile, and nothing of the form the focus.)
  useLayoutEffect(() => void (!busy && field.current?.focus()), [busy]);
  return (
    <form
      class="edit"
      aria-label={draft.from === null ? 'New label' : `Label ${draft.from}`}
      onSubmit={(e) => (e.preventDefault(), props.onSave())}
      onKeyDown={(e) => e.key === 'Escape' && !e.isComposing && !busy && props.onCancel()}
    >
      <fieldset disabled={!!busy}>
        <label>
          Name
          <input ref={field} class="field" maxLength={225} autocomplete="off" value={draft.name ?? leafOf(draft.from ?? '')} onInput={(e) => onDraft({ ...draft, name: e.currentTarget.value })} />
        </label>
        <label>
          Inside
          <select class="field" value={draft.outer ?? outerOf(draft.from ?? '')} onChange={(e) => onDraft({ ...draft, outer: e.currentTarget.value })}>
            <option value="">Nothing (top level)</option>
            {props.outers.map((p) => (
              <option key={p} value={p}>
                {'\u00a0\u00a0\u00a0'.repeat(deep(p)) + leafOf(p)}
              </option>
            ))}
          </select>
        </label>
        <div class="cap">
          Color
          {props.paints && color && (
            <button type="button" class="plain" onClick={() => onDraft({ ...draft, color: null })}>
              Remove color
            </button>
          )}
        </div>
        {props.paints ? (
          <div class="tints" role="group" aria-label="Color">
            {/* (A colour of the account's own, or an older one of Gmail's, stands after those there are for every label.) */}
            {(own && !COLORS.includes(own) ? [...COLORS, own] : COLORS).map((c) => (
              <button type="button" key={c} aria-label={c} aria-pressed={c === color} style={{ background: c }} onClick={() => onDraft({ ...draft, color: c })} />
            ))}
          </div>
        ) : (
          <p class="note always">Gmail does not show this label in its list, and lets its color be set only there.</p>
        )}
        {props.error && (
          <p class="wrong" role="alert">
            {props.error}
          </p>
        )}
        <div class="acts">
          <button class="btn filled">{busy === 'save' ? 'Saving…' : 'Save'}</button>
          <button type="button" class="btn tonal" onClick={props.onCancel}>
            Cancel
          </button>
          <span class="grow" />
          {draft.from !== null && (
            <button type="button" class="btn danger" onClick={props.onDelete}>
              {busy === 'remove' ? 'Deleting…' : 'Delete'}
            </button>
          )}
        </div>
      </fieldset>
    </form>
  );
}

/** Asks once more: a label that is gone does not come back. `all`: it, and the labels inside it, which go with it. */
function AskDelete({ all, onAnswer }: { all: string[]; onAnswer: (yes: boolean) => void }) {
  const box = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => box.current?.showModal(), []);
  const [top, ...inner] = all;
  return (
    <dialog ref={box} class="ask" aria-label="Delete label" onClose={(e) => onAnswer(e.currentTarget.returnValue === 'yes')}>
      <h2>Delete “{leafOf(top!)}”?</h2>
      {inner.length > 0 && (
        <>
          <p>{inner.length === 1 ? 'The label inside it goes too:' : `The ${inner.length} labels inside it go too:`}</p>
          <ul>
            {inner.map((p) => (
              <li key={p}>{p.slice(top!.length + 1)}</li>
            ))}
          </ul>
        </>
      )}
      <p>{inner.length ? "The mail stays, but the labels come off all of it. This can't be undone." : "The mail stays, but the label comes off all of it. This can't be undone."}</p>
      <div class="acts">
        <button class="btn text" onClick={() => box.current!.close()}>
          Cancel
        </button>
        <button class="btn gone" onClick={() => box.current!.close('yes')}>
          Delete
        </button>
      </div>
    </dialog>
  );
}

/* ---------- Sort mail ---------- */

/** How it is with a filter in a run, or what came of it. */
function How({ st }: { st?: SortJob['items'][number] }) {
  if (!st) return <span class="st">Off</span>;
  if (st.status === 'waiting') return <span class="st">Waiting</span>;
  if (st.status === 'failed') return <span class="st bad">Not run</span>;
  if (st.status === 'done') return <span class="st ok">{st.count != null ? `${st.count.toLocaleString()} sorted` : 'Done'}</span>;
  return (
    <span class="st">
      <span class="spin" aria-hidden="true" />
      Sorting
    </span>
  );
}

function SortMail() {
  const [asked, setAsked] = useState(Date.now);
  /** No tab of Gmail answered. */
  const [none, setNone] = useState(false);
  /** The switches as they were pressed. The others stand as they do by themselves (`isOn`). */
  const [on, setOn] = useState<Record<string, boolean>>({});
  const ask = () => {
    setAsked(Date.now());
    setNone(false);
    void watchSort().then((came) => setNone(!came));
  };
  useEffect(() => {
    ask();
    return unwatchSortState;
  }, []);

  const list = filterList.value;
  const job = sortJob.value;
  const fresh = !!list && list.at >= asked;
  const running = job?.state === 'running' && Date.now() - job.at < STALE_MS;
  const ran = !!job && !running && job.at >= asked;
  const filters = list?.filters ?? [];
  const status = new Map((running || ran ? job!.items : []).map((i) => [i.id, i]));
  // After a run: what was not in it was off, and what was done is. What failed or never had its turn is on for the next one, but for a filter that deletes.
  const isOn = (f: FilterInfo) => on[f.id] ?? (!f.deletes && (!ran || (status.has(f.id) && status.get(f.id)!.status !== 'done')));
  const chosen = filters.filter(isOn);
  useEffect(() => {
    if (running) setOn({});
  }, [running]);
  // The user was sent to Gmail for want of filters and comes back: the tab is asked again.
  const wants = !running && !ran && !(fresh && filters.length);
  useEffect(() => {
    if (!wants) return;
    const back = () => document.visibilityState === 'visible' && ask();
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [wants]);
  const gmail = `https://mail.google.com/mail/u/?authuser=${encodeURIComponent(account.value ?? '')}#settings/filters`;
  const total = job?.items.length ?? 0;
  const finished = job?.items.filter((i) => i.status === 'done' || i.status === 'failed').length ?? 0;
  const sorted = job?.items.reduce((n, i) => n + (i.count ?? 0), 0) ?? 0;

  let body: ComponentChildren;
  if (!fresh && !running && !ran) {
    body = none ? (
      <p class="empty">
        Open <a href={gmail} target="_blank" rel="noreferrer">Gmail for {account.value}</a> in a tab, then come back here.
      </p>
    ) : (
      <p class="empty">Reading your filters from Gmail…</p>
    );
  } else if (list?.error) {
    body = <p class="empty">{list.error}</p>;
  } else if (!filters.length) {
    body = (
      <p class="empty">
        You have no Gmail filters yet. Make them in <a href={gmail} target="_blank" rel="noreferrer">Gmail's Filters settings</a>, then come back here.
      </p>
    );
  } else {
    body = (
      <>
        <ul class={running ? 'fl runs' : 'fl'}>
          {filters.map((f) => {
            const st = status.get(f.id);
            return (
              <li key={f.id}>
                <span class="grow">
                  <span class="m">{f.match}</span>
                  <span class={`a ${f.deletes ? 'x' : ''}`}>{f.action}</span>
                  {f.deletes && <span class="note">Moves every match to Trash. Off unless you turn it on.</span>}
                  {st?.note && <span class="note">{st.note}</span>}
                </span>
                {(running || st?.status === 'done' || st?.status === 'failed') && <How st={st} />}
                {!running && (
                  <input
                    type="checkbox"
                    role="switch"
                    class="switch"
                    aria-label={`${f.match}: ${f.action}`}
                    checked={isOn(f)}
                    onChange={(e) => setOn({ ...on, [f.id]: (e.currentTarget as HTMLInputElement).checked })}
                  />
                )}
              </li>
            );
          })}
        </ul>
        {running ? (
          <div class="bar">
            <div class="prog" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={finished}>
              <i style={{ width: `${total ? (finished / total) * 100 : 0}%` }} />
            </div>
            <span class="note always">
              {finished} of {total} {total === 1 ? 'filter' : 'filters'}
            </span>
            <button class="btn text" onClick={stopSort}>
              Stop
            </button>
          </div>
        ) : (
          <div class="bar">
            <span class="note always grow">
              {ran
                ? job!.state === 'done'
                  ? `Done. ${sorted.toLocaleString()} ${sorted === 1 ? 'conversation' : 'conversations'} sorted.`
                  : job!.state === 'stopped'
                    ? 'Stopped. Filters already run stay applied.'
                    : (job!.error ?? 'Gmail stopped answering. Filters already run stay applied.')
                : 'Gmail does the work on its side, so thousands of mails are fine. Keep the Gmail tab open while it runs.'}
            </span>
            <button class="btn filled" disabled={!chosen.length} onClick={() => runSort(chosen.map((f) => f.id))}>
              {chosen.length ? `Sort with ${chosen.length} ${chosen.length === 1 ? 'filter' : 'filters'}` : 'Sort'}
            </button>
          </div>
        )}
      </>
    );
  }

  return (
    <section>
      <Head
        title="Sort existing mail"
        sub={'Runs your Gmail filters once on mail you already have, the same as Gmail\'s "Also apply filter to matching conversations". New mail is sorted by Gmail as before.'}
      />
      {body}
    </section>
  );
}

/**
 * The focus stays in a list whose rows move or go: on the row that was
 * moved, or on the one that is in the place of the one removed; there on the
 * same button, or where that is off now on the one nearest to it.
 */
function useFocusIn() {
  const list = useRef<HTMLUListElement>(null);
  const due = useRef<{ row: number; at: number } | null>(null);
  const buttons = (li?: Element | null) => [...(li?.querySelectorAll('button') ?? [])];
  useLayoutEffect(() => {
    if (!due.current) return;
    const { row, at } = due.current;
    due.current = null;
    const rows = list.current?.children;
    const li = rows?.[Math.min(row, rows.length - 1)];
    const all = buttons(li);
    const far = (b: HTMLButtonElement) => Math.abs(all.indexOf(b) - at);
    // (The only section of Home has no button that is on: its search.)
    (all.filter((b) => !b.disabled).sort((a, b) => far(a) - far(b))[0] ?? li?.querySelector<HTMLInputElement>('.q'))?.focus();
  });
  /** The row whose button was pressed is about to be, or to make room for, the one at `row`. */
  const goesTo = (row: number) => {
    const here = document.activeElement;
    const at = buttons(here?.closest('li')).findIndex((b) => b === here);
    if (at >= 0) due.current = { row, at };
  };
  return { list, goesTo };
}

/** `items` with the one at `from` moved to `to`. */
function moved<T>(items: readonly T[], from: number, to: number): T[] {
  const next = [...items];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

/** What a row of a list says: a mark, a name, and what is said behind that. */
type Drawn = readonly [mark: ComponentChildren, name: string, path?: string];
const asLabel = (l: string): Drawn => [<Sq label={l} />, leaf(l), l.includes('/') ? l.slice(0, l.lastIndexOf('/')) : undefined];

/** Labels, each to be taken out again. With `onOrder` they can be moved. (Or other things: `draw` says what a row of one shows, `end` what stands at its end in place of the button that takes it out.) */
function OrderedList({ items, onOrder, onRemove, draw = asLabel, end }: { items: readonly string[]; onOrder?: (v: string[]) => void; onRemove?: (l: string) => void; draw?: (item: string) => Drawn; end?: (item: string) => ComponentChildren }) {
  const sortable = !!onOrder;
  const { list, goesTo } = useFocusIn();
  /** What is being dragged, and the order the rows stand in meanwhile. It is kept once, on letting go: the browser refuses more than 120 writes a minute. */
  const [drag, setDrag] = useState<{ label: string; order: string[] } | null>(null);
  const dragging = drag !== null;
  useEffect(() => {
    if (!dragging) return;
    // Let go of anywhere on the page, the row stays where it is. Only Escape calls the drag off.
    // (The row that has just come under the mouse has only been entered.)
    const takes = (e: DragEvent) => e.preventDefault();
    const words = ['dragenter', 'dragover'] as const;
    for (const w of words) document.addEventListener(w, takes);
    return () => words.forEach((w) => document.removeEventListener(w, takes));
  }, [dragging]);
  if (!items.length) return null;
  const move = (from: number, to: number) => {
    if (to < 0 || to >= items.length) return;
    goesTo(to);
    onOrder?.(moved(items, from, to));
  };
  return (
    <ul class="items" ref={list}>
      {(drag?.order ?? items).map((l, i) => {
        const [mark, name, path] = draw(l);
        return (
          <li
            key={l}
            class={drag?.label === l ? 'dragging' : ''}
            draggable={sortable}
            onDragStart={(e) => {
              setDrag({ label: l, order: [...items] });
              e.dataTransfer?.setData('text/plain', l);
            }}
            onDragOver={() => {
              if (drag && drag.label !== l) setDrag({ ...drag, order: moved(drag.order, drag.order.indexOf(drag.label), i) });
            }}
            onDragEnd={(e) => {
              if (drag && e.dataTransfer?.dropEffect !== 'none' && drag.order.join('\n') !== items.join('\n')) onOrder?.(drag.order);
              setDrag(null);
            }}
            onKeyDown={(e) => {
              if (!sortable || !e.altKey) return;
              if (e.key === 'ArrowUp') move(i, i - 1);
              if (e.key === 'ArrowDown') move(i, i + 1);
            }}
          >
            {sortable && (
              <span class="grip" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><circle cx="9" cy="6" r="1.6" /><circle cx="15" cy="6" r="1.6" /><circle cx="9" cy="12" r="1.6" /><circle cx="15" cy="12" r="1.6" /><circle cx="9" cy="18" r="1.6" /><circle cx="15" cy="18" r="1.6" /></svg>
              </span>
            )}
            {mark}
            <span class="grow" title={path ? l : name}>
              {name}
              {path !== undefined && <span class="path"> {path}</span>}
            </span>
            {sortable && (
              <>
                <button class="ic" aria-label={`Move ${name} up`} disabled={i === 0} onClick={() => move(i, i - 1)}>
                  <svg viewBox="0 0 24 24" width="18" height="18"><path d="m7 14 5-5 5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>
                </button>
                <button class="ic" aria-label={`Move ${name} down`} disabled={i === items.length - 1} onClick={() => move(i, i + 1)}>
                  <svg viewBox="0 0 24 24" width="18" height="18"><path d="m7 10 5 5 5-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>
                </button>
              </>
            )}
            {end?.(l)}
            {onRemove && (
              <button class="ic" aria-label={`Remove ${name}`} onClick={() => (goesTo(i), onRemove(l))}>
                <svg viewBox="0 0 24 24" width="18" height="18"><path d="M7 7l10 10M17 7 7 17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg>
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function AddLabel({ exclude, known, verb, onAdd }: { exclude: string[]; known: string[]; verb: string; onAdd: (l: string) => void }) {
  const opts = known.filter((l) => !exclude.includes(l));
  if (!known.length) return <p class="note">No labels to {verb.toLowerCase()} yet. They show up here once Tidings has seen them in Gmail.</p>;
  if (!opts.length) return null;
  return (
    <div class="add">
      <select
        class="field"
        aria-label={`${verb} a label`}
        value=""
        onChange={(e) => {
          const v = (e.currentTarget as HTMLSelectElement).value;
          if (v) onAdd(v);
          (e.currentTarget as HTMLSelectElement).value = '';
        }}
      >
        <option value="">{verb} a label…</option>
        {opts.map((l) => (
          <option key={l} value={l}>
            {l}
          </option>
        ))}
      </select>
    </div>
  );
}

/* ---------- Home ---------- */

/** A text that is kept on leaving it, or with Enter. What is being typed stays, whatever is changed elsewhere meanwhile. */
function Text({ value, onKeep, ...rest }: { value: string; onKeep: (v: string) => void; class: string; 'aria-label': string; placeholder?: string; spellcheck?: boolean }) {
  const [typed, setTyped] = useState<string | null>(null);
  const now = (e: Event) => (e.currentTarget as HTMLInputElement).value;
  return <input {...rest} value={typed ?? value} onInput={(e) => setTyped(now(e))} onChange={(e) => onKeep(now(e))} onBlur={() => setTyped(null)} />;
}

function Home() {
  const home = settings.value.home;
  const { list, goesTo } = useFocusIn();
  const set = (h: HomeSection[]) => setSettings({ home: h });
  const edit = (i: number, patch: Partial<HomeSection>) => set(home.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const move = (i: number, d: number) => {
    goesTo(i + d);
    set(moved(home, i, i + d));
  };
  return (
    <section>
      <Head title="Home" sub="Your to-do list at the top of the panel: one Gmail search per section. Mail stays in Home until it no longer matches." />
      <Switch
        label="Show sections as separate cards"
        note="Each section gets its own card, like Multiple Inboxes. Sections are sorted by what a row shows: label:, is:starred, is:important, is:unread, in:inbox. Mail a section's search can't be told apart by goes under Other."
        on={settings.value.homeLayout !== 'list'}
        onChange={(v) => setSettings({ homeLayout: v ? 'sections' : 'list' })}
      />
      <div class="homehead">
        <span>Name</span>
        <span>Gmail search</span>
      </div>
      <ul class="items home" ref={list}>
        {home.map((h, i) => (
          <li key={h.id}>
            <Text class="field name" value={h.name} aria-label="Section name" onKeep={(name) => edit(i, { name })} />
            <Text class="field q" value={h.query} aria-label="Gmail search" placeholder="is:starred" spellcheck={false} onKeep={(query) => edit(i, { query })} />
            <button class="ic" aria-label={`Move ${h.name} up`} disabled={i === 0} onClick={() => move(i, -1)}>
              <svg viewBox="0 0 24 24" width="18" height="18"><path d="m7 14 5-5 5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>
            </button>
            <button class="ic" aria-label={`Move ${h.name} down`} disabled={i === home.length - 1} onClick={() => move(i, 1)}>
              <svg viewBox="0 0 24 24" width="18" height="18"><path d="m7 10 5 5 5-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>
            </button>
            <button class="ic" aria-label={`Remove ${h.name}`} disabled={home.length === 1} onClick={() => (goesTo(i), set(home.filter((_, j) => j !== i)))}>
              <svg viewBox="0 0 24 24" width="18" height="18"><path d="M7 7l10 10M17 7 7 17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg>
            </button>
          </li>
        ))}
      </ul>
      <div class="examples" aria-label="Example searches">
        <span>Examples</span>
        {['is:starred', 'label:to-reply', 'from:boss@acme.com'].map((q) => (
          <code key={q}>{q}</code>
        ))}
      </div>
      <button class="btn tonal" onClick={() => set([...home, { id: `s${Date.now().toString(36)}`, name: 'New section', query: '' }])}>
        Add section
      </button>
    </section>
  );
}

/* ---------- Keys ---------- */

function Keys() {
  const off = prefs.value.keysOff;
  return (
    <section>
      <Head title="Keys" sub="Shortcuts the extension adds to Gmail. Turn one off if it clashes with something you use." />
      <ul class="keys">
        {OURS.map((k) => (
          <li key={k.what}>
            <span class="kk">
              {k.keys.map((c) => (
                <kbd key={c}>{c}</kbd>
              ))}
            </span>
            <span class="grow">
              <span class="lbl">{k.what}</span>
              {k.note && <span class="note">{k.note}</span>}
            </span>
            {k.off ? (
              <input
                type="checkbox"
                role="switch"
                class="switch"
                aria-label={`${k.what} on`}
                checked={!off.includes(k.off)}
                onChange={(e) => {
                  const on = (e.currentTarget as HTMLInputElement).checked;
                  setPrefs({ keysOff: on ? off.filter((x) => x !== k.off) : [...off, k.off!] });
                }}
              />
            ) : (
              <span class="note always">Always on</span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ---------- Label log ---------- */

const DAY = 86400000;

function Log() {
  const all = log.value;
  const p = prefs.value;
  const [q, setQ] = useState('');
  const [days, setDays] = useState(0);
  const [picked, setLab] = useState('');
  const [copied, setCopied] = useState(false);
  const [sure, setSure] = useState(false);
  const labels = useMemo(() => [...new Set(all.flatMap((e) => [...e.before, ...e.after]))].sort((a, b) => a.localeCompare(b)), [all]);
  // (Once the label is gone from the log, any is meant again.)
  const lab = labels.includes(picked) ? picked : '';
  const shown = useMemo(() => {
    const ql = q.trim().toLowerCase();
    // (Today is since midnight; the others are so many times 24 hours.)
    const since = days === 1 ? new Date().setHours(0, 0, 0, 0) : days ? Date.now() - days * DAY : 0;
    return all.filter(
      (e) =>
        (!since || Date.parse(e.at) >= since) &&
        (!lab || e.before.includes(lab) || e.after.includes(lab)) &&
        (!ql || [e.subject, e.from, ...e.before, ...e.after].some((x) => x.toLowerCase().includes(ql))),
    );
  }, [all, q, days, lab]);
  const stamp = new Date().toISOString().slice(0, 10);
  const filtered = shown.length !== all.length;

  return (
    <section class="log">
      <Head title={`${all.length} label ${all.length === 1 ? 'change' : 'changes'}`} sub="Every time you change a mail's labels by hand. Material for improving your label rules.">
        <button class="btn tonal" disabled={!shown.length} onClick={() => download(`label-changes-${stamp}.csv`, labelLogCsv(shown), 'text/csv')}>
          Download CSV
        </button>
        <button class="btn tonal" disabled={!shown.length} onClick={() => download(`label-changes-${stamp}.json`, labelLogJson(shown), 'application/json')}>
          JSON
        </button>
        <button
          class="btn tonal"
          disabled={!shown.length}
          onClick={() =>
            void navigator.clipboard.writeText(labelLogJson(shown)).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            })
          }
        >
          {copied ? 'Copied' : 'Copy'}
        </button>
      </Head>
      {filtered && <p class="note top">Downloads and Copy take the {shown.length} shown.</p>}

      <div class="filters">
        <input class="field search" type="search" placeholder="Search subject, sender, label" value={q} onInput={(e) => setQ((e.currentTarget as HTMLInputElement).value)} aria-label="Search the log" />
        <select class="field" value={String(days)} onChange={(e) => setDays(+(e.currentTarget as HTMLSelectElement).value)} aria-label="Time">
          <option value="0">All time</option>
          <option value="1">Today</option>
          <option value="7">Last 7 days</option>
          <option value="30">Last 30 days</option>
        </select>
        <select class="field" value={lab} onChange={(e) => setLab((e.currentTarget as HTMLSelectElement).value)} aria-label="Label">
          <option value="">Any label</option>
          {labels.map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </select>
      </div>

      {shown.length ? (
        <div class="tablewrap">
          <table class="t">
            <colgroup>
              <col class="c-date" />
              <col class="c-from" />
              <col />
              <col class="c-chg" />
            </colgroup>
            <thead>
              <tr>
                <th>Date</th>
                <th>From</th>
                <th>Subject</th>
                <th>Change</th>
              </tr>
            </thead>
            <tbody>
              {shown.slice(0, 500).map((e) => (
                <LogRow key={e.thread + e.at} e={e} />
              ))}
            </tbody>
          </table>
          {shown.length > 500 && <p class="note top">Showing the newest 500. Downloads have all {shown.length}.</p>}
        </div>
      ) : (
        <p class="empty">{all.length ? 'No changes match.' : 'No label changes yet. Change a mail’s labels in Gmail and it shows up here.'}</p>
      )}

      <div class="narrow">
      <h3>Recording</h3>
      <Switch label="Record label changes" on={p.logOn} onChange={(v) => setPrefs({ logOn: v })} />
      <div class="row">
        <span class="grow">
          <span class="lbl">Keep the newest</span>
          <span class="note">Older changes drop off.</span>
        </span>
        <select class="field" value={String(p.logMax)} onChange={(e) => setPrefs({ logMax: +(e.currentTarget as HTMLSelectElement).value })} aria-label="Keep the newest">
          {[500, 1000, 3000, 10000].map((n) => (
            <option key={n} value={n}>
              {n.toLocaleString()} changes
            </option>
          ))}
        </select>
      </div>
      <div class="row">
        <span class="grow">
          <span class="lbl">Clear the log</span>
          <span class="note">Download it first if you want to keep it.</span>
        </span>
        <button
          class={`btn text ${sure ? 'danger' : ''}`}
          disabled={!all.length}
          onClick={() => {
            if (!sure) {
              setSure(true);
              setTimeout(() => setSure(false), 3000);
              return;
            }
            clearLog();
            setSure(false);
          }}
        >
          {sure ? `Clear all ${all.length}?` : 'Clear'}
        </button>
      </div>
      </div>
    </section>
  );
}

function Chip({ l, old }: { l: string; old?: boolean }) {
  return (
    <span class={`chip ${old ? 'old' : ''}`} title={l}>
      <Sq label={l} />
      {leaf(l)}
    </span>
  );
}

function LogRow({ e }: { e: LabelChange }) {
  const d = new Date(e.at);
  const date = d.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  return (
    <tr>
      <td class="dim" title={d.toLocaleString()}>
        {date}
      </td>
      <td title={e.from}>{e.from}</td>
      <td title={e.subject}>
        {e.link ? (
          <a href={e.link} target="_blank" rel="noreferrer">
            {e.subject || '(no subject)'}
          </a>
        ) : (
          e.subject || '(no subject)'
        )}
      </td>
      <td class="chg">
        {e.removed.map((l) => (
          <Chip key={'r' + l} l={l} old />
        ))}
        {e.before.length === 0 && <span class="dim">No label</span>}
        <span class="arrow" aria-label="to">
          →
        </span>
        {e.added.map((l) => (
          <Chip key={'a' + l} l={l} />
        ))}
        {e.after.length === 0 && <span class="dim">No label</span>}
        {e.added.length === 0 && e.after.length > 0 && <span class="dim">(removed)</span>}
      </td>
    </tr>
  );
}

/* ---------- Backup ---------- */

function Data() {
  const [msg, setMsg] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const stamp = new Date().toISOString().slice(0, 10);
  return (
    <section>
      <Head title="Backup" sub="With Chrome sync on, settings sync to your other browsers. A file is for keeping a copy, or setting up someone else." />
      <div class="row">
        <span class="grow">
          <span class="lbl">Export settings</span>
          <span class="note">Bundles, Home, keys and the options on this page</span>
        </span>
        <button class="btn tonal" onClick={() => download(`tidings-settings-${stamp}.json`, exportSettings(), 'application/json')}>
          Export
        </button>
      </div>
      <div class="row">
        <span class="grow">
          <span class="lbl">Import settings</span>
          <span class="note">{msg ?? 'Replaces what is set now'}</span>
        </span>
        <input
          ref={file}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={async (e) => {
            // (Kept: once the file has been read the event has no element any more.)
            const input = e.currentTarget as HTMLInputElement;
            const f = input.files?.[0];
            if (!f) return;
            const err = await importSettings(await f.text());
            setMsg(err ?? `Imported ${f.name}`);
            // The same file can be picked again: the browser says nothing of a file that is picked already.
            input.value = '';
          }}
        />
        <button class="btn tonal" onClick={() => file.current?.click()}>
          Import
        </button>
      </div>
      <div class="row">
        <span class="grow">
          <span class="lbl">Reset to defaults</span>
          <span class="note">The label log and the panel's width are kept</span>
        </span>
        <button
          class={`btn text ${sure ? 'danger' : ''}`}
          onClick={() => {
            if (!sure) {
              setSure(true);
              setTimeout(() => setSure(false), 3000);
              return;
            }
            resetSettings();
            setSure(false);
            setMsg(null);
          }}
        >
          {sure ? 'Reset everything?' : 'Reset'}
        </button>
      </div>
    </section>
  );
}
