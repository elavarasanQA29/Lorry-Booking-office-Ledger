import { expect, test, type Page } from '@playwright/test';
import { booking, chooseReceiver, createBooking, goToTab, noteEntry, openApp, readTable, toast } from './support/app';

// A phone can run out of space while remembering a new shop, after the booking
// write has succeeded. Fail exactly that write and allow the user's next attempt.
async function failNextShopWrite(page: Page) {
  await page.evaluate(() => {
    const add = IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add = function (value, key) {
      if (this.name === 'receivers') {
        IDBObjectStore.prototype.add = add;
        throw new DOMException('No space for shop', 'QuotaExceededError');
      }
      return add.call(this, value, key);
    };
  });
}

test.describe('Booking write recovery @exploratory', () => {
  test('RECOVERY-01 retrying a failed shop write saves exactly one booking', async ({ page }) => {
    await openApp(page, { masters: null });
    await chooseReceiver(page, 'Testshop', { isNew: true });
    await booking.qty(page).fill('7');
    await booking.rate(page).fill('40');
    await failNextShopWrite(page);
    await booking.saveButton(page).click();

    await expect(toast(page, 'Could not save. Please try again.')).toBeVisible();
    expect(await readTable(page, 'bookings')).toHaveLength(0);
    await booking.saveButton(page).click();
    await expect(toast(page, 'Saved to note successfully!')).toBeVisible();
    expect(await readTable(page, 'bookings')).toMatchObject([
      { serialNo: 1, receiverShop: 'Testshop', amount: 280 },
    ]);
    expect(await readTable(page, 'receivers')).toHaveLength(1);
  });

  test('RECOVERY-02 failed edit keeps the original booking until retry', async ({ page }) => {
    await openApp(page);
    await createBooking(page, { receiver: 'Raja Agencies' });
    await goToTab(page, 'Note');
    await noteEntry(page, 'Raja Agencies').getByRole('button', { name: 'Edit' }).click();
    const edit = page.getByRole('dialog', { name: 'Edit Booking Entry' });
    await chooseReceiver(page, 'Testshop', { isNew: true });
    await failNextShopWrite(page);
    const save = edit.getByRole('button', { name: 'Save Changes' });
    await save.click();

    await expect(toast(page, 'Could not save. Please try again.')).toBeVisible();
    expect(await readTable(page, 'bookings')).toMatchObject([
      { serialNo: 1, receiverShop: expect.stringContaining('Raja Agencies') },
    ]);
    await save.click();
    await expect(edit).toBeHidden();
    expect(await readTable(page, 'bookings')).toMatchObject([{ serialNo: 1, receiverShop: 'Testshop' }]);
  });
});
