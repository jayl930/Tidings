# Tidings for Gmail™ – Privacy Policy

_Last updated: January 2, 2027_

Tidings is a browser extension that adds a bundles panel inside Gmail in your browser. This policy explains what the extension reads, what it keeps, and where.

## The short version

- Tidings runs entirely inside your browser.
- It never sends your email, or anything about it, to us or to anyone else.
- There are no accounts, no analytics, no ads and no tracking.

## What Tidings reads

To show your bundles, Tidings reads the Gmail page that is already open in your browser: label names, and the sender, subject, first words, date and labels of the conversations in your inbox and of the mail your Home shows. If you use "Sort existing mail" on the Settings page, or choose "Apply my label rules first" when you archive old mail, it reads the list of your Gmail filters too. If you open Labels on the Settings page, it reads the names and colors of all your labels in Gmail's own Labels settings, and what you change there it changes in Gmail. It does not use the Gmail API and it does not read your Google password or sign-in details.

## What Tidings stores, and where

All of it stays on your computer, in your browser. Most of it is in the extension's own storage:

- **Inbox snapshot:** for each conversation in your inbox, its senders, subject and labels, and whether it is unread or important. The Settings page knows your labels by it, and it is used to show your bundles sooner the next time you open Gmail. Once you have opened the label picker, the names of all your labels are in it too. Of your mail it only holds what is in your inbox now, and it is overwritten as that changes.
- **Label change log:** when you change a conversation's label, Tidings records the conversation link, subject, sender, and the labels before and after. It keeps the most recent 3,000 changes, or the number you choose. You can view, download or clear it on the Settings page.
- **Your Gmail filters:** only if you open "Sort existing mail" on the Settings page: the filters as Gmail lists them (what each looks for and what it does), and how far the sorting got. The list is overwritten each time it is read. If you choose "Apply my label rules first", only how far that got is kept, not the filters.
- **Your labels:** only if you open Labels on the Settings page: the name and color of each, as Gmail lists them, and what you asked for there, until a Gmail tab takes it up. The list is overwritten each time it is read.
- **Your settings:** which labels are pinned or hidden, your Home sections, your display options, that you answered the offer to archive old mail, whether bundles are switched on, and which account the Settings page showed last. If you have turned on Chrome sync, Chrome may sync the first four (not your email) between your own browsers through your Google account, as it does for any extension. These settings are stored under your Gmail address so each account keeps its own.

A few short notes are in the storage your browser keeps for mail.google.com itself, because only that can be read before Gmail draws its page. None of them has a sender, a subject or any text of your mail. They are at most:

- **How the screen looked:** whether bundles were switched off, whether Gmail was in a dark theme, the panel's width and color, how the list and an email shared the width, how much room an email's labels took, how many bundles there were, and the words Gmail shows in its empty search box. Overwritten as they change.
- **Your Home sections:** the name of each, how many conversations it had and how many of them were unread. Overwritten as they change.
- **What Gmail was not told yet:** what you changed a moment ago (archived, starred, marked as read or unread, labeled, or taken back with Undo; never what you deleted) and Gmail has not been told of, so that it is still done if the tab is closed or loaded again first. For each change: the numbers Gmail has for that conversation and its last message, whether it was unread or starred, what was changed (with the label's name, if it was a label) and when. Deleted once that is done; what is left for an account nobody opens again is deleted after 30 days.
- **What Gmail was just told:** the same for a change Gmail has made, for two minutes, because Gmail itself can lose it when its tab is loaded again in that time.
- **Which Gmail tabs are open:** a name made of random letters for each, so that two tabs do not do the same thing twice. Deleted once the tab is gone.
- **Where the tab was:** the last 50 screens you went to in the tab (a bundle, by its label's name, or Home) with the number Gmail has for the conversation you were on in each, so that the tab comes back to where you were when it is loaded again and your browser's Back leads there. And, if a tab is loaded again just as Tidings has Gmail look something up, the Gmail address of that search or conversation; that one is used once. All of it is for this tab alone, and gone when the tab is closed.

## What Tidings never does

- No data leaves your browser through Tidings. The extension makes no network requests of its own: no servers, no web fonts, no remote code.
- We do not sell, share or transfer any data, and we do not use it for advertising, credit checks or any purpose other than showing your bundles.
- No person, including the developer, can read your data.

## Welcome page

Once, right after you install it, Tidings opens its welcome page (https://get-tidings.vercel.app/welcome) in a new tab. It is a plain web page with no analytics, no cookies and no tracking, and Tidings sends it nothing. Like any website, its host (Vercel) keeps standard server logs of page requests.

## Permissions

- **Access to mail.google.com:** to add the panel to Gmail and read the page as described above. Tidings runs on no other website.
- **Storage:** to keep the snapshot, log, filters, labels and settings described above on your computer.

## Removing your data

Clear the label log on the Settings page at any time. Removing the extension from your browser deletes everything in the extension's own storage. The short notes in the storage of mail.google.com stay until you clear that site's data in your browser.

## Changes

If this policy changes, the new version will be posted here with a new date.

## Contact

Questions? Open an issue at https://github.com/jayl930/Tidings/issues.

Gmail is a trademark of Google LLC. Tidings is not affiliated with or endorsed by Google.
