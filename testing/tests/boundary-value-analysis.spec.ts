import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import {
  accounts,
  booking,
  chooseReceiver,
  createBooking,
  escapeRegExp,
  goToTab,
  nav,
  noteEntry,
  openApp,
  readTable,
  seedBookings,
  setLanguage,
  toast,
} from './support/app';

// Boundary Value Analysis: values just below, on and just above each edge
// (smallest allowed, largest allowed, day/month/year changes, timers, counters).
// The boundary tables are in test-cases/05-boundary-value-analysis.md

test.describe('BVA – quantity, rate and amounts @bva', () => {
  test('BVA-01 quantity lower edge: 0 → 1, 1 disables minus, 2 enables it', async ({ page }) => {
    await openApp(page);
    const minus = page.getByRole('button', { name: 'Decrease' });

    await booking.qty(page).fill('0');
    await booking.sender(page).click(); // leave the field
    await expect(booking.qty(page)).toHaveValue('1');
    await expect(minus).toBeDisabled();

    await page.getByRole('button', { name: 'Increase' }).click();
    await expect(booking.qty(page)).toHaveValue('2');
    await expect(minus).toBeEnabled();
    await minus.click();
    await expect(booking.qty(page)).toHaveValue('1');
  });

  test('BVA-02 quantity upper edge: 99999 (5 digits) fits, a 6th digit is dropped', async ({ page }) => {
    await openApp(page);

    await booking.qty(page).fill('99999');
    await expect(booking.qty(page)).toHaveValue('99999');
    await booking.qty(page).fill('123456');
    await expect(booking.qty(page)).toHaveValue('12345');
  });

  test('BVA-03 quick-add +50 across the upper edge (99950 + 50)', async ({ page }) => {
    await openApp(page);
    await booking.qty(page).fill('99950');

    await page.getByRole('button', { name: '+50' }).click();

    await expect(booking.qty(page)).toHaveValue('99999');
  });

  test('BVA-04 rate lower edge: ₹0 is refused, ₹1 is the smallest saved', async ({ page }) => {
    await openApp(page);
    await chooseReceiver(page, 'Walk-in', { isNew: true });

    await booking.rate(page).fill('0');
    await booking.saveButton(page).click();
    await expect(page.getByRole('alert')).toHaveText('Please enter a valid freight amount!');

    await booking.rate(page).fill('1');
    await expect(booking.sumLine(page)).toHaveText('= ₹1');
    await booking.saveButton(page).click();
    await expect(toast(page, 'Saved to note successfully!')).toContainText('₹1');
  });

  test('BVA-05 rate upper edge: ₹999999 (6 digits) fits, a 7th digit is dropped', async ({ page }) => {
    await openApp(page);

    await booking.rate(page).fill('999999');
    await expect(booking.rate(page)).toHaveValue('999999');
    await booking.rate(page).fill('1234567');
    await expect(booking.rate(page)).toHaveValue('123456');
  });

  test('BVA-06 lump sum edges: ₹0 refused, ₹1 saved, 7 digits fit, the 8th is dropped', async ({ page }) => {
    await openApp(page);
    await chooseReceiver(page, 'Steel Yard', { isNew: true });
    await page.getByRole('radio', { name: 'Lump Sum' }).click();

    await booking.lump(page).fill('0');
    await booking.saveButton(page).click();
    await expect(page.getByRole('alert')).toHaveText('Please enter a valid freight amount!');

    await booking.lump(page).fill('99999999');
    await expect(booking.lump(page)).toHaveValue('9999999');

    await booking.lump(page).fill('1');
    await booking.saveButton(page).click();
    await expect(toast(page, 'Saved to note successfully!')).toContainText('₹1');
  });

  test('BVA-07 the largest possible freight (99999 × ₹999999) is shown with Indian commas', async ({ page }) => {
    await openApp(page);
    await createBooking(page, { receiver: 'Big Load', newReceiver: true, qty: 99999, rate: 999999, payment: 'Paid' });

    await goToTab(page, 'Note');

    await expect(noteEntry(page, 'Big Load')).toContainText('₹99,99,89,00,001');
    const [row] = await readTable<{ amount: number }>(page, 'bookings');
    expect(row.amount).toBe(99_998_900_001);
  });

  test('BVA-08 expense amount edges: ₹0 refused, ₹1 saved, 7 digits fit, the 8th is dropped', async ({ page }) => {
    await openApp(page);
    await goToTab(page, 'Accounts');

    await accounts.amount(page).fill('0');
    await accounts.saveButton(page).click();
    await expect(accounts.amount(page)).toHaveAttribute('aria-invalid', 'true');

    await accounts.amount(page).fill('12345678');
    await expect(accounts.amount(page)).toHaveValue('1234567');

    await accounts.amount(page).fill('1');
    await accounts.saveButton(page).click();
    await expect(toast(page, 'Expense saved!')).toContainText('₹1');
  });

  const drawer = [
    { typed: '0', text: '₹500 short' },
    { typed: '499', text: '₹1 short' },
    { typed: '500', text: 'Accounts Balanced!' },
    { typed: '501', text: '₹1 extra' },
  ];
  for (const d of drawer) {
    test(`BVA-09 driver cash ₹${d.typed} against ₹500 To-Pay: "${d.text}"`, async ({ page }) => {
      await openApp(page);
      await createBooking(page, { receiver: 'Walk-in', newReceiver: true, lumpSum: 500, payment: 'To-Pay' });
      await goToTab(page, 'Accounts');

      await accounts.driverCash(page).fill(d.typed);

      await expect(page.getByText(d.text, { exact: true })).toBeVisible();
      await expect(accounts.expectedCash(page)).toHaveText(`₹${Number(d.typed)}`);
    });
  }

  test('BVA-10 a drawer that comes out negative shows a minus sign, not "₹-"', async ({ page }) => {
    await openApp(page);
    await goToTab(page, 'Accounts');
    await accounts.category(page, 'Diesel').click();
    await accounts.saveButton(page).click(); // ₹1000 diesel, no takings

    await expect(accounts.expectedCash(page)).toHaveText('−₹1,000');
  });
});

test.describe('BVA – dates and the business day @bva', () => {
  const times = [
    { at: '00:00:00', expect: '2026-10-14' },
    { at: '04:59:59', expect: '2026-10-14' },
    { at: '05:00:00', expect: '2026-10-15' },
    { at: '23:59:59', expect: '2026-10-15' },
  ];
  for (const t of times) {
    test(`BVA-11 at ${t.at} the app opens on ${t.expect}`, async ({ page }) => {
      await openApp(page, { now: new Date(`2026-10-15T${t.at}+05:30`) });
      await expect(page.getByLabel('Change Date')).toHaveValue(t.expect);
    });
  }

  const steps = [
    { name: 'month end', from: '2026-10-31', to: '2026-11-01' },
    { name: 'year end', from: '2026-12-31', to: '2027-01-01' },
    { name: 'leap day', from: '2028-02-28', to: '2028-02-29' },
    { name: 'after leap day', from: '2028-02-29', to: '2028-03-01' },
    { name: 'non-leap February', from: '2027-02-28', to: '2027-03-01' },
  ];
  for (const s of steps) {
    test(`BVA-12 Next Day across ${s.name}: ${s.from} → ${s.to}`, async ({ page }) => {
      await openApp(page);
      await page.getByLabel('Change Date').fill(s.from);

      await page.getByRole('button', { name: 'Next Day' }).click();
      await expect(page.getByLabel('Change Date')).toHaveValue(s.to);
      await page.getByRole('button', { name: 'Prev Day' }).click();
      await expect(page.getByLabel('Change Date')).toHaveValue(s.from);
    });
  }

  test('BVA-13 the year is shown only for a date outside this year', async ({ page }) => {
    await openApp(page);
    const strip = page.locator('.sticky').first();

    await page.getByLabel('Change Date').fill('2026-12-31');
    await expect(strip).not.toContainText('2026');
    await page.getByRole('button', { name: 'Next Day' }).click();
    await expect(strip).toContainText('2027');
  });

  test('BVA-14 monthly report includes the 1st and last day of the month, not the days either side', async ({ page }) => {
    await openApp(page);
    await seedBookings(page, [
      { date: '2026-09-30', amount: 1, paymentStatus: 'PAID' },
      { date: '2026-10-01', amount: 10, paymentStatus: 'PAID' },
      { date: '2026-10-31', amount: 100, paymentStatus: 'PAID' },
      { date: '2026-11-01', amount: 1000, paymentStatus: 'PAID' },
    ]);
    await setLanguage(page, 'en'); // the app reopens in Tamil
    await goToTab(page, 'Note');
    await page.getByRole('button', { name: 'Reports & Print' }).click();
    const report = page.getByRole('dialog', { name: 'Reports & Print' });
    await report.getByRole('radio', { name: 'Monthly Report' }).click();
    await expect(report.getByLabel('Month')).toHaveValue('2026-10');

    const downloadPromise = page.waitForEvent('download');
    await report.getByRole('button', { name: 'Download Excel/CSV' }).click();
    const csv = await readFile((await (await downloadPromise).path())!, 'utf8');

    expect(csv).toContain('"2026-10-01"');
    expect(csv).toContain('"2026-10-31"');
    expect(csv).not.toContain('"2026-09-30"');
    expect(csv).not.toContain('"2026-11-01"');
    expect(csv).toContain('"Counter Cash","110"');
  });
});

test.describe('BVA – counters and timers @bva', () => {
  test('BVA-15 serial numbers start at 1 on each date and count up', async ({ page }) => {
    await openApp(page);
    await createBooking(page, { receiver: 'Raja Agencies' });
    await createBooking(page, { receiver: 'Raja Agencies' });
    await page.getByRole('button', { name: 'Next Day' }).click();
    await createBooking(page, { receiver: 'Raja Agencies' });

    const rows = await readTable<{ date: string; serialNo: number }>(page, 'bookings');
    expect(rows.map((r) => `${r.date}#${r.serialNo}`)).toEqual(['2026-10-15#1', '2026-10-15#2', '2026-10-16#1']);
  });

  test('BVA-16 after deleting #1, the next booking takes #3 (one above the highest left)', async ({ page }) => {
    await openApp(page);
    await createBooking(page, { receiver: 'Raja Agencies' });
    await createBooking(page, { receiver: 'Cauvery Spares' });
    await goToTab(page, 'Note');
    await noteEntry(page, 'Raja Agencies').getByRole('button', { name: 'Delete' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();

    await goToTab(page, 'New Booking');
    await createBooking(page, { receiver: 'Raja Agencies' });

    const serials = (await readTable<{ serialNo: number }>(page, 'bookings')).map((r) => r.serialNo).sort();
    expect(serials).toEqual([2, 3]);
  });

  const badges = [
    { count: 1, shows: '1' },
    { count: 99, shows: '99' },
    { count: 100, shows: '99+' },
  ];
  for (const b of badges) {
    test(`BVA-17 Note badge with ${b.count} entries shows "${b.shows}"`, async ({ page }) => {
      await openApp(page, { lang: 'ta' });
      await seedBookings(page, Array.from({ length: b.count }, () => ({})));

      const noteTab = nav(page).getByRole('button', { name: /நோட்டு/ });
      await expect(noteTab).toHaveText(new RegExp(`^${escapeRegExp(b.shows)}\\s*நோட்டு$`));
    });
  }

  test('BVA-18 Undo is offered right after a delete and disappears after 6 seconds', async ({ page }) => {
    await openApp(page);
    await createBooking(page, { receiver: 'Raja Agencies' });
    await goToTab(page, 'Note');
    await noteEntry(page, 'Raja Agencies').getByRole('button', { name: 'Delete' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();

    const undo = page.getByRole('button', { name: 'Undo' });
    await expect(undo).toBeVisible();
    await page.waitForTimeout(5000);
    await expect(undo).toBeVisible(); // still there just before the edge
    await expect(undo).toBeHidden({ timeout: 2500 }); // gone at 6 s
  });
});
