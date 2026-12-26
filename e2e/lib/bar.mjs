// How the toolbar over Gmail's lists looks on the stand-in page (lib/fakepage/toolbar.ts has what is in it, and
// e2e/lib/v2.mjs where it stands): each button has a drawing that goes by a class of its icon, a round spot under the
// mouse, another while it is held down, a ring for the focus of the keyboard, and is pale where it leads nowhere. Its
// menus are lists of words. The drawings and the colours are made up: what counts is that Gmail's style sheet draws them,
// by its classes, and that ours has nothing to do with it.
// (Only the toolbar of a list: `.aqK`. The one over an email has no look of its own here.)

/** Each icon's class, and what is drawn for it. */
const ICONS = {
  ar8: 'M4 5h16v4H4zM6 11h12v8H6z',
  asl: 'M8 3h8l5 5v8l-5 5H8l-5-5V8z',
  ar9: 'M5 6h14v2H5zM7 10h10v10H7z',
  'fake-read': 'M3 10l9-6 9 6v10H3z',
  'fake-snooze': 'M12 3l8 9-8 9-8-9z',
  'fake-tasks': 'M4 4h7v7H4zM13 13h7v7h-7z',
  ase: 'M3 6h8l2 3h8v10H3zM10 12h6v3h-6z',
  asb: 'M3 6h12l6 6-6 6H3z',
  'fake-automate': 'M12 2l10 18H2z',
  asf: 'M12 4a8 8 0 1 0 8 8h-3a5 5 0 1 1-5-5v4l6-5-6-5z',
  'fake-more': 'M10 4h4v4h-4zM10 10h4v4h-4zM10 16h4v4h-4z',
  'fake-newer': 'M15 5v14l-8-7z',
  'fake-older': 'M9 5v14l8-7z',
  'fake-panes': 'M3 5h8v14H3zM13 5h8v14h-8z',
  'fake-arrow': 'M7 10l5 5 5-5z',
  'fake-input': 'M3 6h18v12H3zM6 9h2v2H6zM11 9h2v2h-2zM16 9h2v2h-2zM7 14h10v2H7z',
};
const svg = (d, colour) => `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='${colour.replace('#', '%23')}'%3E%3Cpath d='${d}'/%3E%3C/svg%3E")`;

/** The colours of Gmail's own two themes, as far as the toolbar goes. */
const LIGHT = { ink: '#444746', over: 'rgba(68, 71, 70, 0.08)', held: 'rgba(68, 71, 70, 0.2)', card: '#fff', words: '#1f1f1f', lit: '#eceff1' };
const DARK = { ink: '#c4c7c5', over: 'rgba(196, 199, 197, 0.1)', held: 'rgba(196, 199, 197, 0.25)', card: '#2d2e30', words: '#e3e3e3', lit: '#3c4043' };

/** Gmail's style sheet for the toolbar over a list, in its light theme or in its dark one. */
export const barLook = (dark = false) => {
  const c = dark ? DARK : LIGHT;
  return `
div.aqK { color: ${c.words}; font: 400 12px/20px sans-serif; }
div.aqK div.T-I, a.d-Na-JX-I { position: relative; flex: none; cursor: pointer; outline: none; }
div.aqK div.T-I::before { content: ""; position: absolute; top: -8px; left: -8px; right: -8px; bottom: -8px; border-radius: 18px; }
div.aqK div.T-I.T-I-JW::before { background: ${c.over}; }
div.aqK div.T-I.T-I-Zf-aw2::before { background: ${c.held}; }
div.aqK div.T-I.T-I-JO::before { box-shadow: inset 0 0 0 2px ${c.ink}; }
div.aqK div.T-I.T-I-JE { opacity: 0.4; cursor: default; }
div.aqK div.asa, div.aqK div.T-I-J3 { position: relative; width: 20px; height: 20px; }
div.aqK div.T-Pm > div.G-asx { background: ${svg('M7 10l5 5 5-5z', c.ink)} center / 20px no-repeat; }
div.T-Jo-auh { box-sizing: border-box; width: 16px; height: 16px; position: relative; top: 2px; left: 2px; border: 2px solid ${c.ink}; opacity: 0.7; }
span.T-Jo-JW div.T-Jo-auh { opacity: 1; }
span.T-Jo-Jp div.T-Jo-auh { background: ${c.ink}; }
span.T-Jo-ayH div.T-Jo-auh { background: linear-gradient(${c.ink}, ${c.ink}) center / 8px 2px no-repeat; }
${Object.entries(ICONS).map(([cls, d]) => `div.${cls}.T-I-J3 { background: ${svg(d, c.ink)} center / 20px no-repeat; }`).join('\n')}
svg.aoH { display: block; width: 20px; height: 20px; fill: ${c.ink}; }
div.amH { padding: 0 4px; white-space: nowrap; }
div.J-M.jQjAxd { width: 200px; background: ${c.card}; color: ${c.words}; font: 400 14px/28px sans-serif; }
div.J-M.jQjAxd div.J-N { height: 28px; padding: 0 16px; cursor: pointer; white-space: nowrap; overflow: hidden; }
div.J-M.jQjAxd div.J-N-JT, div.J-M.jQjAxd div.J-N:not(.J-N-JE):hover { background: ${c.lit}; }
div.J-M.jQjAxd div.J-N-JE { opacity: 0.4; cursor: default; }
ul.d-Na-JG-M { position: absolute; z-index: 100; box-sizing: border-box; width: 193px; margin: 0; padding: 8px 0; list-style: none; background: ${c.card}; color: ${c.words}; font: 400 14px/28px sans-serif; }
li.d-Na-N { height: 28px; padding: 0 16px; cursor: pointer; }
li.d-Na-N-JW, li.d-Na-N:hover { background: ${c.lit}; }
`;
};
