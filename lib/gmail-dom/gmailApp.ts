/*
 * Gmail's own app page, the one the panel belongs on: mail.google.com/mail/
 * (u/N/), any hash. Not its other pages on the same host: an email in its own
 * window (popout, Cmd-click a row or "Open in new window"), print views,
 * attachments, Chat. In a popout the panel came up and sent the window to
 * Home: the email never showed, only Home's grey loading rows (QA Q75, live
 * 2026-12-19).
 */
export function isGmailApp(loc: Pick<Location, 'pathname' | 'search'> = location): boolean {
  if (!/^\/mail(\/u\/\d+)?\/?$/.test(loc.pathname)) return false;
  const view = new URLSearchParams(loc.search).get('view');
  // view=cm is a compose link: Gmail opens it in the app itself.
  return !view || view === 'cm';
}
