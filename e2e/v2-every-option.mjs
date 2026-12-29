// The options page, one control after the other, as the user works it with the mouse, beside a tab of Gmail's
// (e2e/lib/optioned.mjs): General, Bundles and Home. Each does what it says, in the tab that is open, at once and
// without a reload. (lib/app/options.test.ts has the same for each value in the storage. Here it is about the way from
// the page to it. Keys, the label log and the backup: v2-option-keys.mjs. The filters under "Sort mail" and the way in
// from the panel: v2-options.mjs.)
import { b, cards, choose, flip, inbox, names, options, page, press, section, shows } from './lib/optioned.mjs';
import { check, clickBundle, idOf, report, stageIs, until } from './lib/v2.mjs';

const ALL = 'Home,Work,News,Acme,Bolt,Pay,No label';
const shown = () => page.evaluate(() => document.querySelector('#tidings-list > .tidings-head').shadowRoot.querySelector('h1').textContent);

// ---- General ----
// (Real Gmail marks an email as read as it comes up, 18 of 18, live 2026-12-25. By itself the pretend one does so up to 3s
// later, and not at all where the email was left before that: then its bundle was not done, now and then on a busy machine.)
await page.evaluate(() => void (window.gmail.newAfter = [500, 600]));
await flip('Hide the reading pane');
await shows('the reading pane is there with no email open', () => document.documentElement.getAttribute('data-tidings-stage') === 'list-split');
await flip('Hide the reading pane');
await shows('and gone', () => document.documentElement.getAttribute('data-tidings-stage') === 'list');
await options.locator('input[type="range"]').fill('320');
await shows('the panel is as wide as the slider says', () => Math.round(document.getElementById('tidings-panel').getBoundingClientRect().width) === 320);
await flip('Mark read as soon');
await options.waitForTimeout(500);
await page.bringToFront();
await clickBundle(page, 'label:Work');
await until(page, (id) => document.querySelector('#tidings-list [data-tidings-row]')?.getAttribute('data-tidings-row') === id, idOf(9));
await press('Enter');
await stageIs(page, 'read-split');
await shows('the panel folds for an email', () => document.documentElement.getAttribute('data-tidings-panel') === 'rail');
check('off: an email that is up is unread still', await page.evaluate((id) => document.querySelector(`#tidings-list [data-tidings-row="${id}"]`).classList.contains('zE'), idOf(9)), true);
await flip('Collapse the panel');
await shows('and does not where it is not to', () => document.documentElement.getAttribute('data-tidings-panel') === 'wide');
await flip('Collapse the panel');
await flip('Mark read as soon');
await options.waitForTimeout(500);
await press('j');
await shows('on: it is read as it comes up', (id) => document.querySelector(`#tidings-list [data-tidings-row="${id}"]`)?.classList.contains('zE') === false, idOf(7));
await press('Escape');
await stageIs(page, 'list');
await flip('After a bundle is emptied');
await options.waitForTimeout(500);
await page.bringToFront();
await clickBundle(page, 'label:Pay');
await until(page, (id) => document.querySelector('#tidings-list [data-tidings-row]')?.getAttribute('data-tidings-row') === id, idOf(4));
await press('e');
await page.waitForTimeout(1500);
check('off: an emptied bundle stays on screen', [await shown(), await inbox()], ['Pay', 8]);
await press('z');
await page.waitForTimeout(800);
await flip('After a bundle is emptied');
await options.waitForTimeout(500);
await press('e');
await page.waitForTimeout(1500);
check('on: the next one comes up', [(await shown()) !== 'Pay', await inbox()], [true, 8]);
await press('z');
await until(page, () => window.gmail.order.filter((id) => window.gmail.box.get(id).inbox).length === 9);

// ---- Bundles ----
await section('Bundles');
await names('before anything about the bundles is changed', ALL);
await choose('No unread left');
await names('a bundle is done with no unread mail left', 'Home');
await flip('Hide bundles that are done');
await names('those that are done stay in the panel', ALL);
await flip('Hide bundles that are done');
await choose('No mail left');
await names('a bundle is done with no mail left', ALL);
await flip('Show a No label bundle');
await names('no bundle for mail without a label', 'Home,Work,News,Acme,Bolt,Pay');
await flip('Show a No label bundle');
await choose('One per top label');
// (It is new, and comes in where the order of today has it, among those that keep theirs.)
await names('one bundle for each top label', 'Home,Clients,Work,News,Pay,No label');
await choose('A bundle each');
await names('and one for each label again', ALL);
await options.getByLabel('Pin a label').selectOption('Pay');
await options.getByLabel('Pin a label').selectOption('Clients/Bolt');
await names('pinned ones are at the top', 'Home,Pay,Bolt,Work,News,Acme,No label');
await options.getByLabel('Move Bolt up').click();
await names('in the order they are put in', 'Home,Bolt,Pay,Work,News,Acme,No label');
await options.getByLabel('Remove Bolt').click();
await options.getByLabel('Remove Pay').click();
await options.getByLabel('Hide a label').selectOption('News');
await names('a hidden label has no bundle', 'Home,Work,Acme,Bolt,Pay,No label');
await options.getByLabel('Remove News').click();
await names('and has one again', ALL);

// ---- Home ----
await section('Home');
await page.bringToFront();
await clickBundle(page, 'home');
await cards("Home's cards", 'Starred1,Important1');
await flip('Show sections as separate cards');
await shows('Home is one list', () => document.querySelectorAll('#tidings-list .tidings-card').length === 0 && document.querySelectorAll('#tidings-list [data-tidings-row]').length === 2);
await flip('Show sections as separate cards');
await options.locator('.items.home .name').first().fill('Stars');
await options.locator('.items.home .name').first().blur();
await cards('a section with another name', 'Stars1,Important1');
await options.getByLabel('Move Important up').click();
await cards('in another order', 'Important1,Stars1');
await options.getByRole('button', { name: 'Add section' }).click();
await options.locator('.items.home .q').nth(2).fill('label:News');
await options.locator('.items.home .q').nth(2).blur();
await cards('one more, with its mail', 'Important1,Stars1,New section2');
await options.getByLabel('Remove New section').click();
await cards('one less', 'Important1,Stars1');

report(b.errs);
await b.close();
