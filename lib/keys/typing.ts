const TYPING_ROLES = new Set(['textbox', 'combobox', 'searchbox', 'menu', 'menuitem', 'spinbutton', 'slider']);

/** The user is typing somewhere (a box, a menu, a dialog, the reply): its keys are not shortcuts. */
export function isTypingTarget(e: Event): boolean {
  for (const n of e.composedPath()) {
    if (!(n instanceof HTMLElement)) continue;
    const tag = n.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || n.isContentEditable) return true;
    const role = n.getAttribute('role');
    if (role && (TYPING_ROLES.has(role) || role === 'dialog' || role === 'alertdialog')) return true;
    // Gmail's reply box under the open email (div.M9), its buttons too: ↓ from the last line moves focus to its
    // "…" (trimmed content) button, and ← there closed the email with the reply half written (live 2026-12-18, Q49).
    if (n.classList.contains('M9')) return true;
  }
  return false;
}

/**
 * Focus on nothing of the user's: the page, or an empty stop Gmail keeps at its end (a div in a div on the
 * body, no class, no role). Gmail puts it there when the row that had it is archived, and keeps it until
 * the next key: that key, an e or an ↑, did nothing (live 2026-12-23, 3 of 24, Q313).
 */
export function onPage(t: EventTarget | null | undefined): boolean {
  if (!t || t === document.body || t === document.documentElement) return true;
  if (!(t instanceof HTMLElement) || t.tagName !== 'DIV' || t.className || t.getAttribute('role') || t.isContentEditable) return false;
  return t.parentElement?.parentElement === document.body && (!t.textContent?.trim() || t.getBoundingClientRect().height < 2);
}
