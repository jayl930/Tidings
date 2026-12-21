import { bundles, shownAll, shownKey } from '../../lib/state';
import type { Bundle } from '../../lib/bundles/group';
import { toggleViewAll } from '../../lib/keys/viewAll';
import { keyOn } from '../../lib/keys/catalog';
import { archiveBundle, deleteBundle } from '../../lib/keys/bundleArchive';
import { ROW_STYLE } from '../../lib/gmail-dom/skin';
import { useLayoutEffect, useRef } from 'preact/hooks';

/**
 * Above Gmail's list while a bundle is open: label square, name, counts,
 * and the bundle actions (same as e / d on the bundle in the panel).
 */
/**
 * The bundle on screen. One just emptied (Shift+E, or e on its last mail)
 * leaves the bundle list while its search is still on screen for a frame or
 * two: keep showing it until the next list takes over, or the header blinked
 * out (QA 2026-12-12).
 */
let lastShown: Bundle | undefined;
export function shownBundle(): Bundle | undefined {
  const key = shownKey.value;
  const b = key ? bundles.value.find((x) => x.key === key) : undefined;
  if (b) lastShown = b;
  return b ?? (key && lastShown?.key === key ? lastShown : undefined);
}

/**
 * The header fades in once, the first time it shows. It used to be a CSS
 * animation on .bh, which restarts whenever the element is put back in the
 * page: the header moves to a parking box and back at every bundle switch,
 * so the title faded out and in at every switch, three times per Refresh
 * and on Back from an email (QA 2026-12-17, D1). Now it swaps in the same
 * frame as the rows.
 */
let fadedIn = false;

export function BundleHeader() {
  const all = shownAll.value;
  const b = shownBundle();
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (fadedIn || !ref.current) return;
    fadedIn = true;
    ref.current.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: 'cubic-bezier(0.2, 0, 0, 1)' });
  }, [!!b]);
  if (!b) return null;
  // Gmail already shows the total (1–11 of 11), so the header only says what is new.
  const fresh = all ? 'All mail' : b.done ? 'All clear' : b.unread ? `${b.unread} new` : '';
  const canViewAll = b.kind === 'label' && b.pinned && !!b.allQuery;
  const vKey = keyOn('viewAll') ? ' (v)' : '';
  const full = b.parent ? `${b.parent}/${b.name}` : b.name;
  return (
    <section ref={ref} class={ROW_STYLE === 'B' ? 'bh inset' : 'bh'} aria-label={`Bundle ${b.name}`}>
      {b.kind === 'home' ? (
        <svg class="bh-home" viewBox="0 0 16 16" width="17" height="17" aria-hidden="true">
          <path d="M2.5 7.2 8 2.8l5.5 4.4V13a.5.5 0 0 1-.5.5H9.5V10h-3v3.5H3a.5.5 0 0 1-.5-.5z" fill="currentColor" />
        </svg>
      ) : (
        <span class="bh-dot" style={b.color ? { '--sw': b.color } : undefined} aria-hidden="true" />
      )}
      <h1 title={full}>{b.name}</h1>
      {fresh && <span class="bh-new">{fresh}</span>}
      <span class="bh-fill" />
      {(canViewAll || (b.kind === 'label' && !b.done && !all)) && (
        <div class="bh-acts">
          {!b.done && !all && (
            <>
              <button class="bh-icon" aria-label="Archive all" data-tip="Archive all" onClick={() => void archiveBundle(b)}>
                {/* Material Symbols "archive" outline (Apache 2.0), as in Gmail's toolbar. */}
                <svg viewBox="0 -960 960 960" width="20" height="20" fill="currentColor" aria-hidden="true">
                  <path d="m480-276 144-144-51-51-57 57v-150h-72v150l-57-57-51 51 144 144ZM216-624v408h528v-408H216Zm0 480q-29.7 0-50.85-21.15Q144-186.3 144-216v-474q0-14 5.25-27T165-741l54-54q11-11 23.94-16 12.94-5 27.06-5h420q14.12 0 27.06 5T741-795l54 54q10.5 11 15.75 24t5.25 27v474q0 29.7-21.15 50.85Q773.7-144 744-144H216Zm6-552h516l-48-48H270l-48 48Zm258 276Z" />
                </svg>
              </button>
              <button class="bh-icon" aria-label="Trash all" data-tip="Trash all" onClick={() => void deleteBundle(b)}>
                {/* Material Symbols "delete" outline (Apache 2.0), as in Gmail's toolbar. */}
                <svg viewBox="0 -960 960 960" width="20" height="20" fill="currentColor" aria-hidden="true">
                  <path d="M312-144q-29.7 0-50.85-21.15Q240-186.3 240-216v-480h-48v-72h192v-48h192v48h192v72h-48v479.57Q720-186 698.85-165T648-144H312Zm336-552H312v480h336v-480ZM384-288h72v-336h-72v336Zm120 0h72v-336h-72v336ZM312-696v480-480Z" />
                </svg>
              </button>
            </>
          )}
          {/* Last, so it stays put: Archive all and Trash all go away in View all,
              and the button moved under the pointer; a second click landed on
              Trash all (live 2026-12-21, Q106). */}
          {canViewAll && (
            <button
              class={all ? 'bh-icon on' : 'bh-icon'}
              aria-label={all ? 'Inbox only' : 'View all'}
              aria-pressed={all}
              data-tip={(all ? 'Back to inbox mail' : 'View all') + vKey}
              onClick={() => toggleViewAll()}
            >
              {/* Material Symbols "stacked_email" outline (Apache 2.0). */}
              <svg viewBox="0 -960 960 960" width="20" height="20" fill="currentColor" aria-hidden="true">
                <path d="M264-288q-29.7 0-50.85-21.15Q192-330.3 192-360v-384q0-29.7 21.15-50.85Q234.3-816 264-816h528q29.7 0 50.85 21.15Q864-773.7 864-744v384q0 29.7-21.15 50.85Q821.7-288 792-288H264Zm264-192L264-656v296h528v-296L528-480Zm0-86 264-178H264l264 178ZM120-144q-29 0-50.5-21.5T48-216v-456h72v456h600v72H120Zm672-512v-88H264v88-88h528v88Z" />
              </svg>
            </button>
          )}
        </div>
      )}
    </section>
  );
}
