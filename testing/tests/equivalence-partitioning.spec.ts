import { expect, test } from '@playwright/test';
import {
  accounts,
  addExpense,
  booking,
  chooseGoods,
  chooseReceiver,
  chooseTown,
  createBooking,
  goToTab,
  noteEntry,
  openApp,
  readTable,
  toast,
  totalFigure,
  type Town,
} from './support/app';

// Equivalence Partitioning: each input's values are split into classes the app should
// treat alike, and one representative of every valid and invalid class is tried.
// The class tables are in test-cases/04-equivalence-partitioning.md

test.describe('EP – booking form @ep', () => {
  test('EP-01 receiver: empty (invalid) blocks the save and says why', async ({ page }) => {
    await openApp(page);

    await booking.saveButton(page).click();

    await expect(page.getByRole('alert')).toHaveText('Please enter receiver shop name!');
    await expect(booking.receiverField(page)).toHaveAttribute('aria-invalid', 'true');
    expect(await readTable(page, 'bookings')).toHaveLength(0);
  });

  test('EP-02 receiver: spaces only (invalid) is not taken as a name', async ({ page }) => {
    await openApp(page);
    await booking.receiverField(page).click();
    const sheet = page.getByRole('dialog', { name: /saved shops/ });

    await sheet.getByRole('textbox', { name: 'Type the shop name' }).fill('     ');
    await sheet.getByRole('button', { name: 'Another shop or person' }).click();

    // The row only puts the cursor back in the type line; the list stays open
    await expect(sheet).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(booking.receiverField(page)).toHaveText('Choose the shop');
  });

  test('EP-03 receiver: a saved shop (valid) fills in only the shop, no goods or rate', async ({ page }) => {
    await openApp(page);

    // Cauvery Spares still has an old "usual goods" (Iron & Steel, ₹250) stored with it.
    // A shop sends different goods and amounts every day, so none of it is filled in.
    await chooseReceiver(page, 'Cauvery Spares');

    await expect(booking.receiverField(page)).toHaveText('Cauvery Spares & Steel');
    await expect(booking.goodsField(page)).toHaveText('Rice Bag');
    await expect(booking.rate(page)).toHaveValue('30');
  });

  test('EP-04 receiver: a new English name (valid) is saved as typed', async ({ page }) => {
    await openApp(page);
    await booking.rate(page).fill('35');

    await createBooking(page, { receiver: 'Lakshmi Textiles', newReceiver: true });

    const [row] = await readTable<{ receiverShop: string; ratePerUnit: number }>(page, 'bookings');
    expect(row).toMatchObject({ receiverShop: 'Lakshmi Textiles', ratePerUnit: 35 });
  });

  test('EP-05 receiver: a new Tamil name (valid) is saved and shown as typed', async ({ page }) => {
    await openApp(page);

    await createBooking(page, { receiver: 'முருகன் ஸ்டோர்ஸ்', newReceiver: true });

    await goToTab(page, 'Note');
    await expect(noteEntry(page, 'முருகன் ஸ்டோர்ஸ்')).toBeVisible();
  });

  const townShops: Record<Town, string[]> = {
    Sengipatti: ['Siva Traders', 'Sengipatti Hardware'],
    Vallam: ['Balaji Stores', 'Vallam Agencies'],
    Thanjavur: ['Raja Agencies', 'Cauvery Spares & Steel'],
  };
  for (const [town, shops] of Object.entries(townShops) as [Town, string[]][]) {
    test(`EP-06 destination ${town}: the shop list holds only ${town}'s shops`, async ({ page }) => {
      await openApp(page);
      await chooseTown(page, town);

      await booking.receiverField(page).click();
      const sheet = page.getByRole('dialog', { name: `${town} · 2 saved shops` });
      await expect(sheet).toBeVisible();
      const others = Object.values(townShops).flat().filter((s) => !shops.includes(s));
      for (const shop of shops) await expect(sheet.getByRole('button', { name: new RegExp(shop) })).toBeVisible();
      for (const shop of others) await expect(sheet.getByRole('button', { name: new RegExp(shop) })).toHaveCount(0);
    });
  }

  test('EP-07 quantity: letters and symbols (invalid) are ignored, digits (valid) kept', async ({ page }) => {
    await openApp(page);

    await booking.qty(page).fill('');
    await booking.qty(page).pressSequentially('a1-b2.c');

    await expect(booking.qty(page)).toHaveValue('12');
  });

  test('EP-08 quantity: left empty (invalid) goes back to 1 when leaving the field', async ({ page }) => {
    await openApp(page);

    await booking.qty(page).fill('');
    await booking.sender(page).click();

    await expect(booking.qty(page)).toHaveValue('1');
  });

  test('EP-09 rate: zero (invalid) gives an amount error; a positive rate (valid) saves', async ({ page }) => {
    await openApp(page);
    await chooseReceiver(page, 'Walk-in', { isNew: true });

    await booking.rate(page).fill('0');
    await booking.saveButton(page).click();
    await expect(page.getByRole('alert')).toHaveText('Please enter a valid freight amount!');
    await expect(booking.rate(page)).toHaveAttribute('aria-invalid', 'true');

    await booking.rate(page).fill('20');
    await expect(page.getByRole('alert')).toHaveCount(0);
    await booking.saveButton(page).click();
    await expect(toast(page, 'Saved to note successfully!')).toBeVisible();
  });

  test('EP-10 amount mode: Qty × Rate stores the product, Lump Sum stores the flat amount', async ({ page }) => {
    await openApp(page);
    await createBooking(page, { receiver: 'Raja Agencies', qty: 4, rate: 25 });
    await createBooking(page, { receiver: 'Cauvery Spares', lumpSum: 1800 });

    const rows = await readTable<{ isLumpSum: boolean; amount: number }>(page, 'bookings');
    expect(rows.map((r) => [r.isLumpSum, r.amount])).toEqual([
      [false, 100],
      [true, 1800],
    ]);
    await goToTab(page, 'Note');
    await expect(noteEntry(page, 'Cauvery')).toContainText('1 load');
  });

  test('EP-11 payment: Paid goes to counter cash, To-Pay goes to the driver\'s due', async ({ page }) => {
    await openApp(page);
    await createBooking(page, { receiver: 'Raja Agencies', goods: 'Carton Box', qty: 1, payment: 'Paid' }); // ₹40
    await createBooking(page, { receiver: 'Cauvery Spares', goods: 'Iron & Steel', qty: 1, payment: 'To-Pay' }); // ₹250

    await goToTab(page, 'Note');

    await expect(totalFigure(page, 'Counter Cash')).toHaveText('₹40');
    await expect(totalFigure(page, 'To-Pay Due')).toHaveText('₹250');
    await expect(noteEntry(page, 'Raja Agencies').getByRole('button', { name: 'Paid' })).toBeVisible();
    await expect(noteEntry(page, 'Cauvery').getByRole('button', { name: 'Mark Paid' })).toBeVisible();
  });

  test('EP-12 goods: a saved type (valid) brings its rate; a new type (valid) keeps the rate', async ({ page }) => {
    await openApp(page);

    await chooseGoods(page, 'Electrical Goods');
    await expect(booking.rate(page)).toHaveValue('50');

    await chooseGoods(page, 'Bicycle', { isNew: true });
    await expect(booking.goodsField(page)).toHaveText('Bicycle');
    await expect(booking.rate(page)).toHaveValue('50');
  });

  test('EP-13 sender: left empty is saved as "Counter Booking"', async ({ page }) => {
    await openApp(page);
    await createBooking(page, { receiver: 'Raja Agencies' });
    await createBooking(page, { receiver: 'Raja Agencies', sender: 'Kaveri Auto' });

    const rows = await readTable<{ senderShop: string }>(page, 'bookings');
    expect(rows.map((r) => r.senderShop)).toEqual(['Counter Booking', 'Kaveri Auto']);
  });
});

test.describe('EP – accounts @ep', () => {
  test('EP-14 expense amount: empty or zero (invalid) is refused, a positive amount (valid) saves', async ({ page }) => {
    await openApp(page);
    await goToTab(page, 'Accounts');

    await accounts.amount(page).fill('');
    await accounts.saveButton(page).click();
    await expect(accounts.amount(page)).toHaveAttribute('aria-invalid', 'true');
    await accounts.amount(page).fill('0');
    await accounts.saveButton(page).click();
    await expect(accounts.amount(page)).toHaveAttribute('aria-invalid', 'true');
    expect(await readTable(page, 'expenses')).toHaveLength(0);

    await accounts.amount(page).fill('250');
    await expect(accounts.amount(page)).not.toHaveAttribute('aria-invalid');
    await accounts.saveButton(page).click();
    await expect(toast(page, 'Expense saved!')).toBeVisible();
  });

  const categories = [
    { label: 'Office Assistant Daily Wage', amount: '450', note: /Assistant/, key: 'OFFICE_ASSISTANT' },
    { label: 'Loadmen Wages', amount: '700', note: /Loadman/, key: 'LOADMAN_WAGE' },
    { label: 'Driver Batta', amount: '600', note: /Driver/, key: 'DRIVER_BATTA' },
    { label: 'Diesel', amount: '1000', note: /^$/, key: 'DIESEL' },
    { label: 'Toll / Other', amount: '100', note: /^$/, key: 'TOLL_OTHER' },
  ];
  for (const c of categories) {
    test(`EP-15 category ${c.label}: fills its usual amount and is stored as ${c.key}`, async ({ page }) => {
      await openApp(page);
      await goToTab(page, 'Accounts');

      await accounts.category(page, c.label).click();
      await expect(accounts.amount(page)).toHaveValue(c.amount);
      await expect(accounts.note(page)).toHaveValue(c.note);
      await accounts.saveButton(page).click();

      await expect(toast(page, 'Expense saved!')).toBeVisible();
      const [row] = await readTable<{ category: string }>(page, 'expenses');
      expect(row.category).toBe(c.key);
    });
  }

  const drawer = [
    { name: 'less than To-Pay', typed: '300', text: '₹100 short', net: '₹300' },
    { name: 'equal to To-Pay', typed: '400', text: 'Accounts Balanced!', net: '₹400' },
    { name: 'more than To-Pay', typed: '450', text: '₹50 extra', net: '₹450' },
  ];
  for (const d of drawer) {
    test(`EP-16 driver cash ${d.name}: the slip says "${d.text}"`, async ({ page }) => {
      await openApp(page);
      await createBooking(page, { receiver: 'Raja Agencies', goods: 'Carton Box', qty: 10, payment: 'To-Pay' }); // ₹400 due
      await goToTab(page, 'Accounts');

      await accounts.driverCash(page).fill(d.typed);

      await expect(page.getByText(d.text)).toBeVisible();
      await expect(accounts.expectedCash(page)).toHaveText(d.net);
    });
  }
});

test.describe('EP – masters, note and dates @ep', () => {
  test('EP-17 shop name: empty (invalid) keeps the sheet open; name only (valid) saves without a rate', async ({ page }) => {
    await openApp(page);
    await goToTab(page, 'Masters');
    await page.getByRole('button', { name: 'Add Receiver Shop' }).click();
    const sheet = page.getByRole('dialog', { name: 'Add Receiver Shop' });

    await sheet.getByRole('button', { name: 'Save to Masters' }).click();
    await expect(sheet.locator('#master-shop-name')).toHaveAttribute('aria-invalid', 'true');
    await expect(sheet).toBeVisible();

    await sheet.locator('#master-shop-name').fill('Name Only Stores');
    await sheet.getByRole('button', { name: 'Save to Masters' }).click();
    await expect(sheet).toBeHidden();
    const item = page.getByRole('listitem').filter({ hasText: 'Name Only Stores' });
    await expect(item).toBeVisible();
    await expect(item).not.toContainText('Usual Rate');
  });

  test('EP-18 phone number: letters are accepted (no check on the phone field)', async ({ page }) => {
    // Observation OBS-03: the phone field takes any text
    await openApp(page);
    await goToTab(page, 'Masters');
    await page.getByRole('button', { name: 'Add Receiver Shop' }).click();
    await page.locator('#master-shop-name').fill('Phone Check Stores');
    await page.locator('#master-shop-phone').fill('call me');
    await page.getByRole('button', { name: 'Save to Masters' }).click();

    await expect(page.getByRole('listitem').filter({ hasText: 'Phone Check Stores' })).toContainText('call me');
  });

  test('EP-19 staff: empty name or zero wage (invalid) is refused; both filled (valid) saves', async ({ page }) => {
    await openApp(page);
    await goToTab(page, 'Masters');
    await page.getByRole('radio', { name: 'Staff' }).click();
    await page.getByRole('button', { name: 'Add Staff Member' }).click();
    const sheet = page.getByRole('dialog', { name: 'Add Staff Member' });

    await sheet.locator('#staff-wage').fill('0');
    await sheet.getByRole('button', { name: 'Save to Masters' }).click();
    await expect(sheet.locator('#staff-name')).toHaveAttribute('aria-invalid', 'true');
    await expect(sheet.locator('#staff-wage')).toHaveAttribute('aria-invalid', 'true');

    await sheet.locator('#staff-name').fill('Raju');
    await sheet.locator('#staff-wage').fill('550');
    await sheet.getByRole('button', { name: 'Save to Masters' }).click();
    await expect(toast(page, 'Staff member added!')).toBeVisible();
  });

  const searches = [
    { cls: 'receiver name', term: 'raja', shows: ['Raja Agencies'], hides: ['Balaji Stores'] },
    { cls: 'sender name', term: 'kaveri', shows: ['Balaji Stores'], hides: ['Raja Agencies'] },
    // Goods are searched by their Tamil name too (அரிசி மூட்டை = rice bag)
    { cls: 'goods', term: 'அரிசி', shows: ['Balaji Stores'], hides: ['Raja Agencies'] },
    { cls: 'no match', term: 'zzz', shows: [], hides: ['Raja Agencies', 'Balaji Stores'] },
  ];
  for (const s of searches) {
    test(`EP-20 note search by ${s.cls}`, async ({ page }) => {
      await openApp(page);
      await createBooking(page, { receiver: 'Raja Agencies', goods: 'Carton Box' }); // பெட்டி
      await createBooking(page, { town: 'Vallam', receiver: 'Balaji Stores', sender: 'Kaveri Auto', goods: 'Rice Bag' }); // அரிசி மூட்டை
      await goToTab(page, 'Note');

      await page.getByRole('textbox', { name: 'Search receiver shop or goods...' }).fill(s.term);

      for (const shop of s.shows) await expect(noteEntry(page, shop)).toBeVisible();
      for (const shop of s.hides) await expect(noteEntry(page, shop)).toHaveCount(0);
      if (!s.shows.length) await expect(page.getByText('No matching entries.')).toBeVisible();
    });
  }

  test('EP-21 note town filter: each town shows only its own entries with the right counts', async ({ page }) => {
    await openApp(page);
    await createBooking(page, { town: 'Sengipatti', receiver: 'Siva Traders' });
    await createBooking(page, { town: 'Vallam', receiver: 'Balaji Stores' });
    await createBooking(page, { town: 'Vallam', receiver: 'Vallam Agencies' });
    await goToTab(page, 'Note');
    const filter = page.getByRole('radiogroup', { name: 'Town' });

    await expect(filter.getByRole('radio', { name: 'All 3' })).toBeChecked();
    await expect(filter.getByRole('radio', { name: 'Thanjavur 0' })).toBeVisible();
    await filter.getByRole('radio', { name: 'Vallam 2' }).click();
    await expect(page.locator('article')).toHaveCount(2);
    await filter.getByRole('radio', { name: 'Thanjavur 0' }).click();
    await expect(page.getByText('No matching entries.')).toBeVisible();
  });

  const hours = [
    { cls: 'night (before 5 AM) → yesterday\'s sheet', time: '2026-10-15T02:30:00+05:30', date: '2026-10-14' },
    { cls: 'day (5 AM onwards) → today\'s sheet', time: '2026-10-15T14:00:00+05:30', date: '2026-10-15' },
  ];
  for (const h of hours) {
    test(`EP-22 business day: ${h.cls}`, async ({ page }) => {
      await openApp(page, { now: new Date(h.time) });
      await expect(page.getByLabel('Change Date')).toHaveValue(h.date);
      await expect(page.getByText('Today', { exact: true })).toBeVisible();
    });
  }

  test('EP-23 language: master names show their Tamil part in Tamil and English part in English', async ({ page }) => {
    await openApp(page, { lang: 'ta' });
    await expect(page.getByRole('button', { name: 'சரக்கு விபரம்' })).toHaveText('அரிசி மூட்டை');

    await openApp(page, { lang: 'en' });
    await expect(booking.goodsField(page)).toHaveText('Rice Bag');
  });
});
