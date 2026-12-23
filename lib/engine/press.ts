/**
 * The one place that makes Gmail believe the user did something. Gmail's
 * own buttons (div.T-I[role=button]: Refresh, Archive, Back, ...) do
 * nothing on a click alone: they take the mouse going down and up on them
 * (live 2026-12-23, also while the list is hidden).
 */
export function press(el: Element): void {
  const view = el.ownerDocument.defaultView;
  if (!view) return;
  for (const type of ['mousedown', 'mouseup']) el.dispatchEvent(new view.MouseEvent(type, { bubbles: true, cancelable: true, view }));
}
