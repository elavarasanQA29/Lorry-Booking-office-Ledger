import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  accounts,
  booking as form,
  chooseReceiver,
  confirmDialog,
  createBooking,
  goToTab,
  noteEntry,
  openApp,
  readTable,
  rupees,
  setLanguage,
  toast,
} from './support/app';
import {
  GOODS,
  SHOP,
  TODAY,
  YESTERDAY,
  booking,
  collectDue,
  figure,
  goToDay,
  openReport,
  downloadCsv,
  reopenApp,
  seedLedger,
  settle,
} from './support/ledger';

// State transitions: every arrow in the three state diagrams, including the ones that
// must not be possible. Diagrams and cases: test-cases/07-state-transition.md

const prevDay = (page: Page) => page.getByRole('button', { name: 'Prev Day' }).click();
const nextDay = (page: Page) => page.getByRole('button', { name: 'Next Day' }).click();

// ── A. The money of one To-Pay booking ──────────────────────────

// 14 Oct: Siva Traders To-Pay ₹300 and Balaji Stores To-Pay ₹150. Today is 15 Oct.
const siva = booking({ date: YESTERDAY, serialNo: 1, town: 'SENGIPATTI', shop: SHOP.siva, goods: GOODS.rice, qty: 10, rate: 30, payment: 'TO_PAY' });
const balaji = booking({ date: YESTERDAY, serialNo: 2, town: 'VALLAM', shop: SHOP.balaji, goods: GOODS.rice, qty: 5, rate: 30, payment: 'TO_PAY' });

/** Opens Accounts on 14 Oct with the two To-Pay bookings, both still counted as paid. */
async function openOn14Oct(page: Page) {
  await openApp(page);
  await seedLedger(page, { bookings: [siva, balaji] });
  await goToDay(page, YESTERDAY);
  await goToTab(page, 'Accounts');
}

/** ST-01 step: on 14 Oct's Accounts, tap a shop to "Not paid". */
async function markNotPaid(page: Page, shop: string) {
  const sw = settle.toPaySwitch(page, shop);
  await sw.click();
  await expect(sw).not.toBeChecked();
}

/** ST-04 state: Siva Traders not paid on 14 Oct, app now on 15 Oct. */
async function sivaPendingOn15Oct(page: Page) {
  await openOn14Oct(page);
  await markNotPaid(page, 'Siva Traders');
  await nextDay(page);
}

/** ST-05 state: the due collected on 15 Oct (Accounts open, sheet closed). */
async function sivaCollectedOn15Oct(page: Page) {
  await sivaPendingOn15Oct(page);
  await goToTab(page, 'Accounts');
  await collectDue(page, 'Siva Traders');
  await expect(toast(page, 'Due collected')).toBeVisible();
  await page.keyboard.press('Escape');
}

async function drawer(page: Page) {
  await goToTab(page, 'Accounts');
  return rupees(await accounts.expectedCash(page).textContent());
}

test.describe('State transition – To-Pay money: To-Pay → Not paid → Pending → Collected / Paid @st', () => {
  test('ST-01 To-Pay → Not paid: struck through, out of the driver cash, "Pending" on the Note', async ({ page }) => {
    await openOn14Oct(page);
    await expect(settle.shouldBring(page)).toHaveText('Driver should bring: ₹450');

    await markNotPaid(page, 'Siva Traders');

    const sw = settle.toPaySwitch(page, 'Siva Traders');
    await expect(sw).toContainText('Not paid');
    await expect(sw.getByText('₹300')).toHaveCSS('text-decoration-line', 'line-through');
    await expect(settle.shouldBring(page)).toHaveText('Driver should bring: ₹150');
    await goToTab(page, 'Note');
    await expect(noteEntry(page, 'Siva Traders').getByText('Pending', { exact: true })).toBeVisible();
  });

  test('ST-02 Not paid → To-Pay: tapping again puts it back', async ({ page }) => {
    await openOn14Oct(page);
    await markNotPaid(page, 'Siva Traders');

    await settle.toPaySwitch(page, 'Siva Traders').click();

    await expect(settle.toPaySwitch(page, 'Siva Traders')).toBeChecked();
    await expect(settle.toPaySwitch(page, 'Siva Traders')).toContainText('Paid');
    await expect(settle.shouldBring(page)).toHaveText('Driver should bring: ₹450');
    await goToTab(page, 'Note');
    await expect(noteEntry(page, 'Siva Traders').getByText('Pending', { exact: true })).toHaveCount(0);
  });

  test('ST-03 a Not-paid shop is not a pending due on its own day', async ({ page }) => {
    await openOn14Oct(page);
    await markNotPaid(page, 'Siva Traders');

    await expect(settle.pendingBar(page)).toHaveCount(0);
    await goToTab(page, 'Note');
    await expect(settle.pendingBar(page)).toHaveCount(0);
  });

  test('ST-04 Not paid → Pending due on the next day, on Note and Accounts', async ({ page }) => {
    await sivaPendingOn15Oct(page);

    for (const tab of ['Note', 'Accounts'] as const) {
      await goToTab(page, tab);
      await expect(settle.pendingBar(page)).toContainText(/Pending dues\s*· 1/);
      await expect(settle.pendingBar(page)).toContainText('₹300');
    }
    await settle.pendingBar(page).click();
    const due = page.getByRole('dialog', { name: 'Pending dues' }).getByRole('listitem');
    await expect(due).toHaveCount(1);
    await expect(due).toContainText('Siva Traders');
    await expect(due).toContainText('Sengipatti');
    await expect(due).toContainText('14 Oct · #1');
  });

  test('ST-05 Pending due → Collected: added to tonight\'s driver cash', async ({ page }) => {
    await sivaPendingOn15Oct(page);
    await goToTab(page, 'Accounts');

    const sheet = await collectDue(page, 'Siva Traders');

    await expect(toast(page, 'Due collected')).toBeVisible();
    await expect(sheet).toContainText('No pending dues');
    await page.keyboard.press('Escape');
    await expect(settle.oldDuesCollected(page)).toContainText('Siva Traders');
    await expect(settle.oldDuesCollected(page)).toContainText('+ ₹300');
    await expect(settle.oldDuesCollected(page)).toContainText('Booked 14 Oct');
    await expect(settle.shouldBring(page)).toHaveText('Driver should bring: ₹300');
  });

  test('ST-06 collecting does not change the old day', async ({ page }) => {
    await sivaCollectedOn15Oct(page);

    await prevDay(page);

    await expect(settle.toPaySwitch(page, 'Siva Traders')).toContainText('Not paid');
    await expect(accounts.expectedCash(page)).toHaveText('₹150');
  });

  test('ST-07 Collected → Pending due: the undo arrow puts it back', async ({ page }) => {
    await sivaCollectedOn15Oct(page);

    await settle.oldDuesCollected(page).getByRole('button', { name: 'Undo' }).click();

    await expect(toast(page, 'Moved back to pending dues')).toBeVisible();
    await expect(page.getByText('Old dues collected')).toHaveCount(0);
    await expect(settle.pendingBar(page)).toContainText(/Pending dues\s*· 1/);
    await expect(settle.shouldBring(page)).toHaveText('Driver should bring: ₹0');
  });

  test('ST-08 Pending due → Paid: "Mark Paid" on the old day clears it', async ({ page }) => {
    await sivaPendingOn15Oct(page);
    await prevDay(page);
    await goToTab(page, 'Note');

    await noteEntry(page, 'Siva Traders').getByRole('button', { name: 'Mark Paid' }).click();

    await expect(noteEntry(page, 'Siva Traders').getByText('Paid', { exact: true })).toBeVisible();
    await goToTab(page, 'Accounts');
    await expect(figure(page, 'Counter Cash')).toHaveText('+ ₹300');
    await nextDay(page);
    await expect(settle.pendingBar(page)).toHaveCount(0);
  });

  test('ST-09 two dues, one collected: the other stays pending', async ({ page }) => {
    await openOn14Oct(page);
    await markNotPaid(page, 'Siva Traders');
    await markNotPaid(page, 'Balaji Stores');
    await nextDay(page);

    await collectDue(page, 'Balaji Stores');
    await expect(toast(page, 'Due collected')).toBeVisible();
    await page.keyboard.press('Escape');

    await expect(settle.pendingBar(page)).toContainText(/Pending dues\s*· 1/);
    await expect(settle.pendingBar(page)).toContainText('₹300');
    await expect(settle.oldDuesCollected(page)).toContainText('Balaji Stores');
    await expect(settle.oldDuesCollected(page)).toContainText('+ ₹150');
    await expect(settle.oldDuesCollected(page)).not.toContainText('Siva Traders');
  });

  test('ST-10 a pending due whose booking is deleted leaves the list', async ({ page }) => {
    await sivaPendingOn15Oct(page);
    await prevDay(page);
    await goToTab(page, 'Note');

    await noteEntry(page, 'Siva Traders').getByRole('button', { name: 'Delete' }).click();
    await confirmDialog(page, 'Are you sure you want to delete this entry from note?').getByRole('button', { name: 'Delete' }).click();
    await expect(noteEntry(page, 'Siva Traders')).toHaveCount(0);

    await nextDay(page);
    await expect(settle.pendingBar(page)).toHaveCount(0);
  });

  test('ST-11 a pending due whose booking is edited shows the new amount', async ({ page }) => {
    await sivaPendingOn15Oct(page);
    await prevDay(page);
    await goToTab(page, 'Note');

    await noteEntry(page, 'Siva Traders').getByRole('button', { name: 'Edit' }).click();
    const edit = page.getByRole('dialog', { name: 'Edit Booking Entry' });
    await edit.getByLabel(/Rate per Item/).fill('50');
    await edit.getByRole('button', { name: 'Save Changes' }).click();
    await expect(toast(page, 'Changes saved successfully!')).toBeVisible();

    await nextDay(page);
    await expect(settle.pendingBar(page)).toContainText(/Pending dues\s*· 1/);
    await expect(settle.pendingBar(page)).toContainText('₹500');
  });

  // Negative transitions: the ₹300 must be counted on one night only.
  // 14 Oct + 15 Oct drawers together must be ₹450 (Siva ₹300 + Balaji ₹150), never ₹750.
  // Once collected on 15 Oct, 14 Oct shows "Collected 15 Oct" and cannot be ticked paid;
  // Undo on 15 Oct unlocks it again (BUG-07 and BUG-08, fixed 14 Nov 2026).
  async function undoCollectionOn15Oct(page: Page) {
    await nextDay(page);
    await goToTab(page, 'Accounts');
    await settle.oldDuesCollected(page).getByRole('button', { name: 'Undo' }).click();
    await expect(toast(page, 'Moved back to pending dues')).toBeVisible();
    await prevDay(page);
  }

  test('ST-12 not allowed: a collected due cannot be switched back to "Paid" on its own day', async ({ page }) => {
    await sivaCollectedOn15Oct(page);
    await prevDay(page);

    const sw = settle.toPaySwitch(page, 'Siva Traders');
    await expect(sw).toBeDisabled();
    await expect(sw).toContainText('Collected 15 Oct');
    await expect(sw).toContainText('Not paid');

    const on14 = await drawer(page);
    await nextDay(page);
    const on15 = await drawer(page);
    expect(on14 + on15, `14 Oct ₹${on14} + 15 Oct ₹${on15}`).toBe(450);

    await prevDay(page);
    await undoCollectionOn15Oct(page);
    await expect(settle.toPaySwitch(page, 'Siva Traders')).toBeEnabled();
  });

  test('ST-13 not allowed: a collected due cannot also be ticked "Mark Paid" on the Note', async ({ page }) => {
    await sivaCollectedOn15Oct(page);
    await prevDay(page);
    await goToTab(page, 'Note');

    const entry = noteEntry(page, 'Siva Traders');
    await expect(entry.getByRole('button', { name: 'Mark Paid' })).toHaveCount(0);
    await expect(entry).toContainText('Collected 15 Oct');

    const on14 = await drawer(page);
    await nextDay(page);
    const on15 = await drawer(page);
    expect(on14 + on15, `14 Oct ₹${on14} + 15 Oct ₹${on15}`).toBe(450);

    await prevDay(page);
    await undoCollectionOn15Oct(page);
    await goToTab(page, 'Note');
    await expect(entry.getByRole('button', { name: 'Mark Paid' })).toBeVisible();
  });

  test('ST-14 Not-paid marks, collected and pending dues survive a restart', async ({ page }) => {
    await openOn14Oct(page);
    await markNotPaid(page, 'Siva Traders');
    await markNotPaid(page, 'Balaji Stores');
    await nextDay(page);
    await collectDue(page, 'Balaji Stores');
    await expect(toast(page, 'Due collected')).toBeVisible();

    await reopenApp(page);
    await goToTab(page, 'Accounts');

    await expect(settle.pendingBar(page)).toContainText(/Pending dues\s*· 1/);
    await expect(settle.oldDuesCollected(page)).toContainText('Balaji Stores');
    await prevDay(page);
    await expect(settle.toPaySwitch(page, 'Siva Traders')).toContainText('Not paid');
    await expect(settle.toPaySwitch(page, 'Balaji Stores')).toContainText('Not paid');
  });
});

// ── B. The business day: Open ⇄ Closed ─────────────────────────

// 15 Oct: Raja Agencies Paid ₹400, Cauvery To-Pay ₹250, Toll ₹100; and Siva Traders' ₹300
// from 14 Oct still pending. Drawer = 400 + 250 − 100 = ₹550.
const dayBookings = [
  booking({ date: YESTERDAY, serialNo: 1, town: 'SENGIPATTI', shop: SHOP.siva, goods: GOODS.rice, qty: 10, rate: 30, payment: 'TO_PAY' }),
  booking({ date: TODAY, serialNo: 1, town: 'THANJAVUR', shop: SHOP.raja, goods: GOODS.carton, qty: 10, rate: 40, payment: 'PAID' }),
  booking({ date: TODAY, serialNo: 2, town: 'THANJAVUR', shop: SHOP.cauvery, goods: GOODS.iron, lumpSum: 250, payment: 'TO_PAY' }),
];

async function openBusinessDay(page: Page) {
  await openApp(page);
  await seedLedger(page, {
    bookings: dayBookings,
    expenses: [{ date: TODAY, category: 'TOLL_OTHER', amount: 100, notes: 'Toll gate' }],
    notPaid: { [YESTERDAY]: [dayBookings[0].uuid] },
  });
  await goToTab(page, 'Accounts');
}

const closeDayButton = (page: Page) => page.getByRole('main').getByRole('button', { name: 'Close the Day' });
const openAgainButton = (page: Page) => page.getByRole('main').getByRole('button', { name: 'Open Again' });
const closedBanner = (page: Page) => page.getByRole('main').getByText('Entries of this day are locked.');
const wagesHeading = (page: Page) => page.getByRole('heading', { name: 'Staff Daily Wages (1-Tap Pay)' });

async function closeDay(page: Page) {
  await goToTab(page, 'Accounts');
  await closeDayButton(page).click();
  await confirmDialog(page, "Close this day's accounts?").getByRole('button', { name: 'Close the Day' }).click();
  await expect(toast(page, 'Day closed')).toBeVisible();
}

test.describe('State transition – the business day: Open ⇄ Closed @st', () => {
  test('ST-15 Open → Closed: "Day closed" on Accounts and Note', async ({ page }) => {
    await openBusinessDay(page);

    await closeDay(page);

    await expect(closedBanner(page)).toBeVisible();
    await goToTab(page, 'Note');
    await expect(page.getByRole('main').getByText('Day closed · Entries of this day are locked.')).toBeVisible();
  });

  test('ST-16 Open → Cancel → still Open', async ({ page }) => {
    await openBusinessDay(page);

    await closeDayButton(page).click();
    await confirmDialog(page, "Close this day's accounts?").getByRole('button', { name: 'Cancel' }).click();

    await expect(closedBanner(page)).toHaveCount(0);
    await expect(accounts.saveButton(page)).toBeVisible();
    await expect(closeDayButton(page)).toBeVisible();
  });

  test('ST-17 Closed: Accounts is read-only', async ({ page }) => {
    await openBusinessDay(page);

    await closeDay(page);

    await expect(accounts.saveButton(page)).toHaveCount(0);
    await expect(wagesHeading(page)).toHaveCount(0);
    await expect(closeDayButton(page)).toHaveCount(0);
    await expect(page.getByRole('main').getByRole('button', { name: 'Delete' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Toll \/ Other/ })).toBeDisabled();
    await expect(settle.toPaySwitch(page, 'Cauvery Spares & Steel')).toBeDisabled();
    // The driver's cash is shown as a figure, not a field that can be typed in
    await expect(page.getByRole('textbox', { name: 'Driver Returned Cash' })).toHaveCount(0);
    await expect(page.getByLabel('Driver Returned Cash')).toHaveJSProperty('tagName', 'OUTPUT');
    await expect(page.getByLabel('Driver Returned Cash')).toHaveText('250');
  });

  test('ST-18 Closed: Note is read-only', async ({ page }) => {
    await openBusinessDay(page);
    await closeDay(page);

    await goToTab(page, 'Note');

    const main = page.getByRole('main');
    for (const name of ['Mark Paid', 'Edit', 'Delete']) await expect(main.getByRole('button', { name })).toHaveCount(0);
    await expect(noteEntry(page, 'Cauvery Spares & Steel').getByText('To-Pay', { exact: true })).toBeVisible();
  });

  test('ST-19 Closed: a new booking is refused and nothing is saved', async ({ page }) => {
    await openBusinessDay(page);
    await closeDay(page);
    await goToTab(page, 'New Booking');
    const refusal = 'This day is closed. Open it again on the Accounts page to add to it.';

    // The warning on the form, before anything is typed
    await expect(page.getByRole('main').getByRole('status')).toHaveText(refusal);
    await chooseReceiver(page, 'Raja Agencies');
    await form.saveButton(page).click();

    // …and the same message as a toast once Save is tapped
    await expect(page.getByRole('status').filter({ hasText: refusal })).toHaveCount(2);
    expect(await readTable(page, 'bookings')).toHaveLength(dayBookings.length);
  });

  test('ST-20 Closed: an old due cannot be collected into the day', async ({ page }) => {
    await openBusinessDay(page);
    await closeDay(page);

    const sheet = await collectDue(page, 'Siva Traders');

    await expect(toast(page, 'This day is closed. Open it again on the Accounts page to add to it.')).toBeVisible();
    await expect(sheet.getByRole('listitem').filter({ hasText: 'Siva Traders' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(settle.pendingBar(page)).toContainText(/Pending dues\s*· 1/);
  });

  test('ST-21 closing keeps the figures', async ({ page }) => {
    await openBusinessDay(page);
    const before = {
      drawer: await accounts.expectedCash(page).textContent(),
      driver: await page.getByLabel('Driver Returned Cash').inputValue(),
      expenses: await figure(page, 'Total Expenses').textContent(),
    };

    await closeDay(page);

    await expect(accounts.expectedCash(page)).toHaveText(before.drawer!);
    await expect(page.getByLabel('Driver Returned Cash')).toHaveText(before.driver);
    await expect(figure(page, 'Total Expenses')).toHaveText(before.expenses!);
    expect(before).toEqual({ drawer: '₹550', driver: '250', expenses: '− ₹100' });
  });

  test('ST-22 Closed → Open: everything can be changed again', async ({ page }) => {
    await openBusinessDay(page);
    await closeDay(page);

    await openAgainButton(page).click();
    await confirmDialog(page, 'Open this day again?').getByRole('button', { name: 'Open Again' }).click();

    await expect(toast(page, 'Day opened again')).toBeVisible();
    await expect(accounts.saveButton(page)).toBeVisible();
    await expect(wagesHeading(page)).toBeVisible();
    await expect(closeDayButton(page)).toBeVisible();
    await goToTab(page, 'Note');
    await expect(noteEntry(page, 'Raja Agencies').getByRole('button', { name: 'Edit' })).toBeVisible();
    await expect(noteEntry(page, 'Raja Agencies').getByRole('button', { name: 'Delete' })).toBeVisible();
  });

  test('ST-23 Closed → Cancel → still Closed', async ({ page }) => {
    await openBusinessDay(page);
    await closeDay(page);

    await openAgainButton(page).click();
    await confirmDialog(page, 'Open this day again?').getByRole('button', { name: 'Cancel' }).click();

    await expect(closedBanner(page)).toBeVisible();
    await expect(accounts.saveButton(page)).toHaveCount(0);
  });

  test('ST-24 closing is per day', async ({ page }) => {
    await openBusinessDay(page);
    await prevDay(page);
    await closeDay(page);

    await nextDay(page);
    await expect(closedBanner(page)).toHaveCount(0);
    await goToTab(page, 'New Booking');
    await createBooking(page, { receiver: 'Raja Agencies' });

    await prevDay(page);
    await goToTab(page, 'Accounts');
    await expect(closedBanner(page)).toBeVisible();
  });

  test('ST-25 a closed day stays closed after a restart', async ({ page }) => {
    await openBusinessDay(page);
    await closeDay(page);

    await reopenApp(page);
    await goToTab(page, 'Accounts');

    await expect(closedBanner(page)).toBeVisible();
  });

  test('ST-26 reports still open and download on a closed day', async ({ page }) => {
    await openBusinessDay(page);
    await closeDay(page);

    const report = await openReport(page);

    await expect(figure(report, 'Total Items')).toHaveText('11');
    await expect(figure(report, 'Counter Cash')).toHaveText('₹400');
    await expect(figure(report, 'To-Pay Due')).toHaveText('₹250');
    const csv = await downloadCsv(report);
    expect(csv.name).toBe(`ALS_Daily_en_${TODAY}.csv`);
  });
});

// ── C. A staff member's wage for the day ────────────────────────

const wages = (page: Page) => page.locator('section').filter({ has: wagesHeading(page) });
const driverWage = (page: Page) => wages(page).getByRole('button', { name: /Driver/ });
const battaExpenses = (page: Page) => page.getByRole('main').getByRole('listitem').filter({ hasText: 'Driver Batta' });

async function payDriver(page: Page) {
  await driverWage(page).click();
  await expect(toast(page, 'Expense saved!')).toBeVisible();
  await expect(driverWage(page)).toContainText('Paid');
}

async function tapDriverAgain(page: Page): Promise<Locator> {
  await driverWage(page).click();
  const ask = confirmDialog(page, 'Already paid today. Pay again?');
  await expect(ask).toBeVisible();
  return ask;
}

test.describe('State transition – a staff wage: Not paid ⇄ Paid @st', () => {
  test.beforeEach(async ({ page }) => {
    await openApp(page);
    await goToTab(page, 'Accounts');
  });

  test('ST-27 Not paid → Paid: one tap adds the expense and the "Paid" mark', async ({ page }) => {
    await expect(driverWage(page)).not.toContainText('Paid');

    await payDriver(page);

    await expect(battaExpenses(page)).toHaveCount(1);
    await expect(battaExpenses(page)).toContainText('− ₹600');
  });

  test('ST-28 Paid → a second tap asks before paying again', async ({ page }) => {
    await payDriver(page);

    const ask = await tapDriverAgain(page);

    await expect(ask).toContainText('Driver · ₹600');
    await expect(battaExpenses(page)).toHaveCount(1);
  });

  test('ST-29 Paid → Cancel → still one payment', async ({ page }) => {
    await payDriver(page);

    await (await tapDriverAgain(page)).getByRole('button', { name: 'Cancel' }).click();

    await expect(battaExpenses(page)).toHaveCount(1);
  });

  test('ST-30 Paid → Pay again → two payments', async ({ page }) => {
    await payDriver(page);

    await (await tapDriverAgain(page)).getByRole('button', { name: 'Pay again' }).click();

    await expect(battaExpenses(page)).toHaveCount(2);
    await expect(figure(page, 'Total Expenses')).toHaveText('− ₹1,200');
  });

  test('ST-31 Paid → Not paid: deleting the expense removes the mark', async ({ page }) => {
    await payDriver(page);

    await battaExpenses(page).getByRole('button', { name: 'Delete' }).click();
    await confirmDialog(page, 'Delete this expense?').getByRole('button', { name: 'Delete' }).click();

    await expect(battaExpenses(page)).toHaveCount(0);
    await expect(driverWage(page)).not.toContainText('Paid');
  });

  test('ST-32 Paid is per day', async ({ page }) => {
    await payDriver(page);

    await nextDay(page);

    await expect(driverWage(page)).not.toContainText('Paid');
  });

  test('ST-33 the Paid mark follows the language', async ({ page }) => {
    await payDriver(page);

    await setLanguage(page, 'ta');

    const tamilWages = page.locator('section').filter({ has: page.getByRole('heading', { name: 'பணியாளர்கள் தினக்கூலி (1-தட்டலில் வழங்க)' }) });
    await expect(tamilWages.getByRole('button', { name: /செல்வம்/ })).toContainText('கொடுத்தாச்சு');
  });
});

// Cross-day collection locks: one payment cannot be rewritten via another route.
test.describe('State transition – collection and close-day edge cases @st @exploratory', () => {
  test('ST-34 a collected booking cannot be edited or deleted until the collection is undone', async ({ page }) => {
    await sivaCollectedOn15Oct(page);
    await prevDay(page);
    await goToTab(page, 'Note');
    const entry = noteEntry(page, 'Siva Traders');
    await expect(entry).toContainText('Collected 15 Oct');
    for (const name of ['Edit', 'Delete', 'Mark Paid']) {
      await expect(entry.getByRole('button', { name })).toHaveCount(0);
    }
    // A different booking on this open day remains editable.
    await expect(noteEntry(page, 'Balaji Stores').getByRole('button', { name: 'Edit' })).toBeVisible();
    await nextDay(page);
    await goToTab(page, 'Accounts');
    await settle.oldDuesCollected(page).getByRole('button', { name: 'Undo' }).click();
    await expect(toast(page, 'Moved back to pending dues')).toBeVisible();
    await prevDay(page);
    await goToTab(page, 'Note');
    for (const name of ['Edit', 'Delete', 'Mark Paid']) {
      await expect(entry.getByRole('button', { name })).toBeVisible();
    }
  });

  test('ST-35 closing the booking day does not hide the later collection date', async ({ page }) => {
    await openOn14Oct(page);
    await markNotPaid(page, 'Siva Traders');
    await closeDay(page);
    await nextDay(page);
    await collectDue(page, 'Siva Traders');
    await expect(toast(page, 'Due collected')).toBeVisible();
    await page.keyboard.press('Escape');
    await prevDay(page);
    await goToTab(page, 'Note');
    const entry = noteEntry(page, 'Siva Traders');
    await expect(entry).toContainText('Collected 15 Oct');
    await expect(entry.getByText('To-Pay', { exact: true })).toHaveCount(0);
    await expect(noteEntry(page, 'Balaji Stores').getByText('To-Pay', { exact: true })).toBeVisible();
  });

  test('ST-36 closing the day ends the chance to undo a deleted expense', async ({ page }) => {
    await openBusinessDay(page);
    await page.getByRole('listitem').filter({ hasText: 'Toll gate' }).getByRole('button', { name: 'Delete' }).click();
    await confirmDialog(page, 'Delete this expense?').getByRole('button', { name: 'Delete' }).click();
    const undo = page.getByRole('status').getByRole('button', { name: 'Undo' });
    await expect(undo).toBeVisible();
    await closeDay(page);
    await expect(closedBanner(page)).toBeVisible();
    // Check immediately, not after the undo bar's normal six-second timeout.
    expect(await undo.count()).toBe(0);
    await expect(accounts.expectedCash(page)).toHaveText('₹650');
    expect(await readTable(page, 'expenses')).toHaveLength(0);
  });
});
