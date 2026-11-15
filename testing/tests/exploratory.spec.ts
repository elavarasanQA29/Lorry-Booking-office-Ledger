import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import {
  TODAY,
  accounts,
  addExpense,
  booking,
  chooseReceiver,
  chooseTown,
  confirmDialog,
  createBooking,
  goToTab,
  nav,
  noteEntry,
  openApp,
  openSettings,
  readTable,
  setLanguage,
  toast,
  totalFigure,
} from './support/app';

// Exploratory suite: what the exploratory sessions turned up, kept as checks so it is
// not lost. Charters, session notes and the bugs are in
// test-cases/03-exploratory-test-cases.md. A test marked test.fail() is a known bug:
// it passes while the bug is there and will flag once the bug is fixed.

test.describe('Exploratory – booking form @exploratory', () => {
  test('EXP-01 tapping Save twice quickly saves the parcel only once', async ({ page }) => {
    await openApp(page);
    await chooseReceiver(page, 'Raja Agencies');

    await booking.saveButton(page).dblclick();

    await expect(toast(page, 'Saved to note successfully!')).toBeVisible();
    await expect.poll(async () => (await readTable(page, 'bookings')).length).toBe(1);
  });

  test('EXP-02 changing the town un-picks a shop that belongs to another town', async ({ page }) => {
    await openApp(page);
    await chooseReceiver(page, 'Raja Agencies'); // a Thanjavur shop

    await chooseTown(page, 'Vallam');

    await expect(booking.receiverField(page)).toHaveText('Choose the shop');
  });

  test('EXP-03 a typed (non-saved) shop name is kept when the town changes', async ({ page }) => {
    await openApp(page);
    await chooseReceiver(page, 'Walk-in Customer', { isNew: true });

    await chooseTown(page, 'Sengipatti');

    await expect(booking.receiverField(page)).toHaveText('Walk-in Customer');
  });

  test('EXP-04 switching language half-way keeps what was typed', async ({ page }) => {
    await openApp(page);
    await chooseReceiver(page, 'Raja Agencies');
    await booking.qty(page).fill('7');
    await booking.sender(page).fill('Kaveri Auto');

    await setLanguage(page, 'ta');

    await expect(page.locator('#booking-qty')).toHaveValue('7');
    await expect(page.locator('#booking-sender')).toHaveValue('Kaveri Auto');
    await expect(page.getByRole('button', { name: 'பெறும் கடை / நபர்' })).toContainText('ராஜா ஏஜென்சிஸ்');
  });

  test('EXP-05 the shop list finds an English name while the app is in Tamil', async ({ page }) => {
    await openApp(page, { lang: 'ta' });
    await page.getByRole('button', { name: 'பெறும் கடை / நபர்' }).click();
    const sheet = page.getByRole('dialog').last();

    await sheet.getByRole('textbox').fill('raja');

    await expect(sheet.getByRole('button', { name: /ராஜா ஏஜென்சிஸ்/ })).toBeVisible();
    await expect(sheet.getByRole('button', { name: /காவேரி/ })).toHaveCount(0);
  });

  test('EXP-06 the + and +10 buttons cannot push the quantity past the 5-digit field', async ({ page }) => {
    await openApp(page);
    await booking.qty(page).fill('99995');

    await page.getByRole('button', { name: '+10' }).click();

    await expect(booking.qty(page)).toHaveValue('99999');
  });

  test('EXP-07 a lump-sum load typed after a quantity still carries that hidden quantity', async ({ page }) => {
    // Observation OBS-02: switching to Lump Sum hides the quantity but keeps it.
    // The note then shows "50 load" and Total Items counts 50.
    await openApp(page);
    await chooseReceiver(page, 'Raja Agencies');
    await booking.qty(page).fill('50');
    await page.getByRole('radio', { name: 'Lump Sum' }).click();
    await booking.lump(page).fill('2500');
    await booking.saveButton(page).click();
    await expect(toast(page, 'Saved to note successfully!')).toBeVisible();

    await goToTab(page, 'Note');
    await expect(noteEntry(page, 'Raja Agencies')).toContainText('50 load');
    await expect(totalFigure(page, 'Total Items')).toHaveText('50');
  });
});

test.describe('Exploratory – note, undo and reports @exploratory', () => {
  test('EXP-08 Undo brings a deleted entry back with its old serial number', async ({ page }) => {
    await openApp(page);
    await createBooking(page, { receiver: 'Raja Agencies' });
    await createBooking(page, { receiver: 'Cauvery Spares', qty: 2 });
    await goToTab(page, 'Note');

    await noteEntry(page, 'Raja Agencies').getByRole('button', { name: 'Delete' }).click();
    await confirmDialog(page, /delete this entry/).getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByText('#1 · Deleted from ledger')).toBeVisible();
    await page.getByRole('button', { name: 'Undo' }).click();

    await expect(toast(page, 'Restored successfully!')).toBeVisible();
    await expect(noteEntry(page, 'Raja Agencies').locator('span').first()).toHaveText('1');
  });

  test('EXP-09 Cancel on the delete question keeps the entry', async ({ page }) => {
    await openApp(page);
    await createBooking(page, { receiver: 'Raja Agencies' });
    await goToTab(page, 'Note');

    await noteEntry(page, 'Raja Agencies').getByRole('button', { name: 'Delete' }).click();
    await confirmDialog(page, /delete this entry/).getByRole('button', { name: 'Cancel' }).click();

    await expect(noteEntry(page, 'Raja Agencies')).toBeVisible();
  });

  test('EXP-10 editing an entry keeps its serial number and date', async ({ page }) => {
    await openApp(page);
    await createBooking(page, { receiver: 'Raja Agencies', qty: 2 });
    await goToTab(page, 'Note');

    await noteEntry(page, 'Raja Agencies').getByRole('button', { name: 'Edit' }).click();
    const edit = page.getByRole('dialog', { name: 'Edit Booking Entry' });
    await edit.getByRole('radio', { name: /^Paid/ }).click();
    await edit.locator('#booking-rate').fill('45');
    await edit.getByRole('button', { name: 'Save Changes' }).click();

    await expect(toast(page, 'Changes saved successfully!')).toBeVisible();
    const [row] = await readTable<{ serialNo: number; date: string; amount: number; paymentStatus: string }>(page, 'bookings');
    expect(row).toMatchObject({ serialNo: 1, date: TODAY, amount: 90, paymentStatus: 'PAID' });
  });

  test('EXP-11 a shop name that looks like a spreadsheet formula is made harmless in the CSV', async ({ page }) => {
    await openApp(page);
    await createBooking(page, { receiver: '=HYPERLINK("http://evil.test","Click")', newReceiver: true });
    await goToTab(page, 'Note');
    await page.getByRole('button', { name: 'Reports & Print' }).click();

    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download Excel/CSV' }).click();
    const csv = await readFile((await (await downloadPromise).path())!, 'utf8');

    expect(csv.charCodeAt(0)).toBe(0xfeff); // keeps Tamil readable in Excel
    expect(csv).toContain(`"'=HYPERLINK(""http://evil.test"",""Click"")"`);
  });

  test('EXP-12 Print opens the phone/browser print with the report on the page', async ({ page }) => {
    await openApp(page);
    await page.evaluate(() => {
      (window as unknown as { printed: number }).printed = 0;
      window.print = () => {
        (window as unknown as { printed: number }).printed++;
      };
    });
    await goToTab(page, 'Note');
    await page.getByRole('button', { name: 'Reports & Print' }).click();

    await page.getByRole('button', { name: 'Print / Save as PDF' }).click();

    expect(await page.evaluate(() => (window as unknown as { printed: number }).printed)).toBe(1);
    await expect(page.locator('#ledger-report')).toBeVisible();
  });

  test('EXP-13 a very long shop name does not make the Note page scroll sideways', async ({ page }) => {
    await openApp(page);
    const longName = 'Sri Murugan Wholesale Rice Mandi and General Merchants '.repeat(4).trim();
    await createBooking(page, { receiver: longName, newReceiver: true });
    await goToTab(page, 'Note');

    await expect(noteEntry(page, 'Sri Murugan')).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

test.describe('Exploratory – navigation, settings and data @exploratory', () => {
  test('EXP-14 the phone back gesture closes an open sheet and stays in the app', async ({ page }) => {
    await openApp(page);
    const sheet = await openSettings(page);

    await page.evaluate(() => history.back());

    await expect(sheet).toBeHidden();
    await expect(nav(page)).toBeVisible();
  });

  test('EXP-15 back from another tab returns to New Booking first', async ({ page }) => {
    await openApp(page);
    await goToTab(page, 'Masters');

    await page.evaluate(() => history.back());

    await expect(nav(page).getByRole('button', { name: /New Booking/ })).toHaveAttribute('aria-current', 'page');
  });

  test('EXP-16 dark mode is remembered after the app is reopened', async ({ page }) => {
    await openApp(page);
    const sheet = await openSettings(page);
    await sheet.getByRole('radio', { name: 'Dark Mode' }).click();
    await expect(page.locator('html')).toHaveClass(/dark/);

    await page.reload();

    await expect(page.locator('html')).toHaveClass(/dark/);
  });

  test('EXP-17 the language choice is remembered after reopening', async ({ page }) => {
    // Observation OBS-01 (fixed): the app used to open in Tamil every time
    await openApp(page, { lang: 'en' });
    await page.reload();
    await expect(nav(page).getByRole('button', { name: /New Booking/ })).toBeVisible();
  });

  test('EXP-18 a shop added twice with the same details is refused the second time and kept after reopening', async ({ page }) => {
    // BUG-03 (fixed): the second copy used to be accepted, then silently removed on start-up
    await openApp(page);
    await goToTab(page, 'Masters');
    const addTwinStores = async () => {
      await page.getByRole('button', { name: 'Add Receiver Shop' }).click();
      await page.locator('#master-shop-name').fill('Twin Stores');
      await page.getByRole('button', { name: 'Save to Masters' }).click();
    };

    await addTwinStores();
    await expect(toast(page, 'Shop added!')).toBeVisible();
    await expect(page.getByRole('dialog', { name: 'Add Receiver Shop' })).toBeHidden();

    await addTwinStores();
    await expect(toast(page, 'This shop is already in the list')).toBeVisible();
    // The form stays open so the details can be changed
    await expect(page.getByRole('dialog', { name: 'Add Receiver Shop' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('listitem').filter({ hasText: 'Twin Stores' })).toHaveCount(1);

    await page.reload();
    // The clean-up runs in the background on start-up and shows nothing on screen,
    // so give it time to finish before counting
    await page.waitForTimeout(2500);
    const twins = (await readTable<{ shopName: string }>(page, 'receivers')).filter((r) => r.shopName === 'Twin Stores');
    expect(twins).toHaveLength(1);
  });

  test('EXP-19 the expense amount starts at the loadmen\'s usual wage', async ({ page }) => {
    await openApp(page);
    await goToTab(page, 'Accounts');
    const firstShown = await accounts.amount(page).inputValue();

    await accounts.category(page, 'Diesel').click();
    await accounts.category(page, 'Loadmen Wages').click();

    await expect(accounts.amount(page)).toHaveValue(firstShown);
  });

  test('EXP-20 staff names in the 1-tap wages list follow the chosen language', async ({ page }) => {
    await openApp(page, { lang: 'en' });
    await goToTab(page, 'Accounts');

    const wages = page.locator('section').filter({ hasText: 'Staff Daily Wages' });
    await expect(wages.getByRole('button').first()).not.toContainText('(');
  });

  test('EXP-21 the Accounts page starts fresh when the date changes', async ({ page }) => {
    await openApp(page);
    await goToTab(page, 'Accounts');
    await addExpense(page, 'Diesel', 500, 'Today diesel');
    await accounts.note(page).fill('half typed');

    await page.getByRole('button', { name: 'Prev Day' }).click();

    await expect(page.getByText('No expenses yet.')).toBeVisible();
    await expect(accounts.note(page)).toHaveValue('');
    await expect(accounts.expectedCash(page)).toHaveText('₹0');
  });

  test('EXP-22 a booking saved on another date goes to that date\'s sheet', async ({ page }) => {
    await openApp(page);
    await page.getByRole('button', { name: 'Prev Day' }).click();
    await createBooking(page, { receiver: 'Raja Agencies' });

    await page.getByRole('button', { name: 'Today' }).click();
    await expect(nav(page).getByRole('button', { name: /Note/ })).toHaveText('Note');

    const [row] = await readTable<{ date: string }>(page, 'bookings');
    expect(row.date).toBe('2026-10-14');
  });
});
