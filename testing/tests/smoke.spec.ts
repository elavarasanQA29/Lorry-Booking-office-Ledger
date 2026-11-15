import { expect, test } from '@playwright/test';
import {
  TODAY,
  accounts,
  addExpense,
  booking,
  chooseGoods,
  chooseReceiver,
  createBooking,
  goToTab,
  nav,
  noteEntry,
  openApp,
  openSettings,
  toast,
  totalFigure,
} from './support/app';

// Smoke suite: one quick pass over every screen the owner uses in a day.
// If any of these fail, the build is not fit to put on the office phone.
// Test case details: test-cases/01-smoke-test-cases.md

test.describe('Smoke @smoke', () => {
  test('SMK-01 app opens in Tamil with the header, date strip and four tabs', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));

    await openApp(page, { lang: 'ta' });

    await expect(page).toHaveTitle(/LorryLedger|லாரி லெட்ஜர்/);
    await expect(page.getByText('லாரி லெட்ஜர்').first()).toBeVisible();
    await expect(page.locator('input[type="date"]')).toHaveValue(TODAY);
    for (const tab of ['புதிய பதிவு', 'நோட்டு', 'கணக்கு', 'மாஸ்டர்ஸ்']) {
      await expect(nav(page).getByRole('button', { name: new RegExp(tab) })).toBeVisible();
    }
    expect(errors, 'no JavaScript errors on load').toEqual([]);
  });

  test('SMK-02 language can be switched to English from Settings', async ({ page }) => {
    await openApp(page, { lang: 'en' });

    await expect(page.getByText('LorryLedger').first()).toBeVisible();
    await expect(nav(page).getByRole('button', { name: /New Booking/ })).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  });

  test('SMK-03 a booking for a saved shop is saved and counted on the Note tab', async ({ page }) => {
    await openApp(page);

    await chooseReceiver(page, 'Raja Agencies');
    // The shop brings no goods or rate; picking Carton Box fills that goods' usual ₹40
    await chooseGoods(page, 'Carton Box');
    await expect(booking.rate(page)).toHaveValue('40');
    await booking.qty(page).fill('5');
    await expect(booking.sumLine(page)).toHaveText('= ₹200');
    await booking.saveButton(page).click();

    await expect(toast(page, 'Saved to note successfully!')).toContainText('#1');
    await expect(nav(page).getByRole('button', { name: /Note/ })).toContainText('1');

    await goToTab(page, 'Note');
    const entry = noteEntry(page, 'Raja Agencies');
    await expect(entry).toContainText('₹200');
    await expect(entry).toContainText('5 × ₹40');
    await expect(totalFigure(page, 'To-Pay Due')).toHaveText('₹200');
  });

  test('SMK-04 a To-Pay entry can be ticked as Paid and moves to counter cash', async ({ page }) => {
    await openApp(page);
    await createBooking(page, { receiver: 'Raja Agencies', goods: 'Carton Box', qty: 2, payment: 'To-Pay' });
    await goToTab(page, 'Note');

    await noteEntry(page, 'Raja Agencies').getByRole('button', { name: 'Mark Paid' }).click();

    await expect(toast(page, 'Updated to Paid successfully!')).toBeVisible();
    await expect(totalFigure(page, 'Counter Cash')).toHaveText('₹80');
    await expect(totalFigure(page, 'To-Pay Due')).toHaveText('₹0');
  });

  test('SMK-05 an expense is recorded and the cash drawer settles', async ({ page }) => {
    await openApp(page);
    await createBooking(page, { receiver: 'Raja Agencies', goods: 'Carton Box', qty: 10, payment: 'Paid' }); // ₹400 paid
    await goToTab(page, 'Accounts');

    await addExpense(page, 'Diesel', 150, 'Bunk');

    await expect(page.getByRole('listitem').filter({ hasText: 'Bunk' })).toContainText('₹150');
    await expect(accounts.expectedCash(page)).toHaveText('₹250');
    await expect(page.getByText('Accounts Balanced!')).toBeVisible();
  });

  test('SMK-06 a new shop added in Masters can be picked when booking', async ({ page }) => {
    await openApp(page);
    await goToTab(page, 'Masters');

    await page.getByRole('button', { name: 'Add Receiver Shop' }).click();
    const sheet = page.getByRole('dialog', { name: 'Add Receiver Shop' });
    await sheet.locator('#master-shop-name').fill('Smoke Test Stores');
    await sheet.getByRole('radio', { name: 'Vallam' }).click();
    await sheet.getByRole('button', { name: 'Save to Masters' }).click();
    await expect(toast(page, 'Shop added!')).toBeVisible();
    await expect(page.getByRole('listitem').filter({ hasText: 'Smoke Test Stores' })).toBeVisible();

    await goToTab(page, 'New Booking');
    await page.getByRole('radio', { name: /Vallam/ }).click();
    await chooseReceiver(page, 'Smoke Test Stores');
    await expect(booking.receiverField(page)).toContainText('Smoke Test Stores');
  });

  test('SMK-07 the daily report opens and downloads as a CSV file', async ({ page }) => {
    await openApp(page);
    await createBooking(page, { receiver: 'Raja Agencies', qty: 1 });
    await goToTab(page, 'Note');

    await page.getByRole('button', { name: 'Reports & Print' }).click();
    const report = page.getByRole('dialog', { name: 'Reports & Print' });
    await expect(report.getByRole('heading', { name: 'Daily Report' })).toBeVisible();
    await expect(report.locator('#ledger-report')).toContainText('Raja Agencies');

    const downloadPromise = page.waitForEvent('download');
    await report.getByRole('button', { name: 'Download Excel/CSV' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe(`ALS_Daily_en_${TODAY}.csv`);
  });

  test('SMK-08 saved data is still there after the app is closed and opened again', async ({ page }) => {
    await openApp(page);
    await createBooking(page, { receiver: 'Raja Agencies', goods: 'Carton Box', qty: 3 });
    await goToTab(page, 'Accounts');
    await addExpense(page, 'Toll / Other', 40, 'Toll gate');

    await page.reload();
    // The app reopens in the language chosen last
    await goToTab(page, 'Note');

    await expect(noteEntry(page, 'Raja Agencies')).toContainText('₹120');
  });

  test('SMK-09 the date strip moves a day back, forward and returns to today', async ({ page }) => {
    await openApp(page);
    const dateInput = page.getByLabel('Change Date');

    await page.getByRole('button', { name: 'Prev Day' }).click();
    await expect(dateInput).toHaveValue('2026-10-14');
    await page.getByRole('button', { name: 'Today' }).click();
    await expect(dateInput).toHaveValue(TODAY);
    await page.getByRole('button', { name: 'Next Day' }).click();
    await expect(dateInput).toHaveValue('2026-10-16');
  });

  test('SMK-10 every tab and sheet opens without a JavaScript error', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

    await openApp(page);
    for (const tab of ['Note', 'Accounts', 'Masters', 'New Booking'] as const) {
      await goToTab(page, tab);
      await expect(nav(page).getByRole('button', { name: new RegExp(tab) })).toHaveAttribute('aria-current', 'page');
    }
    const settings = await openSettings(page);
    await settings.getByRole('button', { name: 'About Us' }).click();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');

    expect(errors).toEqual([]);
  });
});
