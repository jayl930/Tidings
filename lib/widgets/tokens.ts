/**
 * The colours, type and measures everything we draw ourselves shares (the
 * values of the structure in use, ui/tokens.css). They are set on the
 * widget's own element, light or dark by its `data-theme`.
 */
export const TOKENS = `
:host {
  --font: "Google Sans Text", "Google Sans", Roboto, system-ui, -apple-system, "Segoe UI", sans-serif;
  --font-num: "Google Sans", Roboto, system-ui, sans-serif;
  --bg: #ffffff;
  --bg-sunk: #f6f8fc;
  --bg-hover: #f1f3f4;
  --bg-sel: #e8f0fe;
  --bg-cur: #e6ebf2;
  --bg-sel-cur: #d3e3fd;
  --ink: #1f1f1f;
  --ink-2: #444746;
  --ink-3: #747775;
  --line: #e3e6ea;
  --accent: #0b57d0;
  --accent-ink: #ffffff;
  --ok: #146c2e;
  --ok-bg: #e6f4ea;
  --bad: #b3261e;
  --focus: #0b57d0;
  --shadow: 0 1px 2px rgba(0, 0, 0, 0.08), 0 8px 24px rgba(0, 0, 0, 0.12);
  --r-s: 6px;
  --r-m: 10px;
  --r-l: 16px;
  --ease: cubic-bezier(0.2, 0, 0, 1);
  --t: 160ms;
  color-scheme: light;
}
:host([data-theme="dark"]) {
  --bg: #1f1f1f;
  --bg-sunk: #121212;
  --bg-hover: rgba(255, 255, 255, 0.06);
  --bg-sel: #253247;
  --bg-cur: rgba(255, 255, 255, 0.10);
  --bg-sel-cur: #2f4466;
  --ink: #e3e3e3;
  --ink-2: #c4c7c5;
  --ink-3: #8e918f;
  --line: #3c4043;
  --accent: #a8c7fa;
  --accent-ink: #062e6f;
  --ok: #6dd58c;
  --ok-bg: #0f3b1d;
  --bad: #f2b8b5;
  --focus: #a8c7fa;
  --shadow: 0 1px 2px rgba(0, 0, 0, 0.4), 0 8px 24px rgba(0, 0, 0, 0.5);
  color-scheme: dark;
}
@media (prefers-reduced-motion: reduce) {
  :host { --t: 0ms; }
}
* { box-sizing: border-box; }
`;
