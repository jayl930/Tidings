/**
 * The bundles on/off button in Gmail's top bar, left of Support (?).
 * A round icon button like Gmail's own there:
 * filled and tinted while bundles are on, an outline while they are off.
 * It stays when bundles are off: it is how they come back.
 *
 * Plain DOM, not Preact: it sits among Gmail's own buttons, so Gmail's
 * tooltip (data-tooltip) and hover look apply to it as to theirs.
 */
import { effect } from '@preact/signals';
import { bundlesOn, setBundlesOn } from '../../lib/onoff';
import { gmailIsDark } from '../../lib/gmail-dom/theme';
import { isTypingTarget } from '../../lib/keys/controller';
import { BOOT_BUTTON_ATTR, installOnOffStyle, makeOnOffButton, onOffAnchor, paintOnOff } from './onOffLook';

/** Shift+\ flips bundles on and off (\ alone collapses the panel). */
export const ONOFF_KEY = '|';

export function installOnOffButton(): () => void {
  installOnOffStyle();
  // The boot script already drew it in Gmail's top bar: take that one over.
  const booted = document.querySelector<HTMLElement>(`.gbt-onoff[${BOOT_BUTTON_ATTR}]`);
  booted?.removeAttribute(BOOT_BUTTON_ATTR);
  const btn = booted ?? makeOnOffButton();

  const flip = () => setBundlesOn(!bundlesOn.peek());
  btn.addEventListener('click', flip);
  btn.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    e.stopPropagation();
    flip();
  });

  const paint = () => paintOnOff(btn, bundlesOn.value, gmailIsDark());
  const stopPaint = effect(paint);

  // Gmail builds its top bar late and may rebuild it: keep the button in place.
  const place = () => {
    const a = onOffAnchor();
    if (a && btn.nextElementSibling !== a) a.parentElement?.insertBefore(btn, a);
  };
  place();
  const poll = setInterval(() => {
    place();
    btn.classList.toggle('gbt-dark', gmailIsDark());
  }, 1500);

  const onKey = (e: KeyboardEvent) => {
    if (e.key !== ONOFF_KEY || !e.isTrusted || e.ctrlKey || e.metaKey || e.altKey) return;
    if (isTypingTarget(e)) return;
    // Our panel's own keys (the panel is a shadow host) count too.
    e.preventDefault();
    e.stopPropagation();
    flip();
  };
  window.addEventListener('keydown', onKey, true);

  return () => {
    stopPaint();
    clearInterval(poll);
    window.removeEventListener('keydown', onKey, true);
    btn.remove();
  };
}
