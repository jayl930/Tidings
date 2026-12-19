/**
 * Gmail's attachment viewer (?projector=1, a full-window [role=dialog].aLF-aPX)
 * does nothing with j / k, but Gmail's own shortcut for them still ran behind
 * it: in the right split the next email opened under the viewer and was
 * marked read (live 2026-12-19). Gmail listens for them on window, capturing,
 * from its first script on, so this runs from document_start, ahead of it.
 * (↓ ↑ go to the viewer, which scrolls with them: lib/keys/controller.ts
 * stops those at the viewer instead.)
 */
export function bootViewerKeys() {
  window.addEventListener(
    'keydown',
    (e) => {
      if (!e.isTrusted || (e.key !== 'j' && e.key !== 'k') || e.ctrlKey || e.metaKey || e.altKey) return;
      if (!/[?&]projector=1/.test(location.hash)) return;
      const t = e.composedPath()[0];
      if (!(t instanceof Element) || !t.closest('[role="dialog"].aLF-aPX')) return;
      e.stopImmediatePropagation();
    },
    true,
  );
}
