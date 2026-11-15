import { expect, test, type Page } from '@playwright/test';
import { accounts, goToTab, openApp, readTable, toast } from './support/app';
import {
  GOODS,
  SHOP,
  TODAY,
  YESTERDAY,
  booking,
  collectDue,
  figure,
  reopenApp,
  seedLedger,
  settle,
  typeDriverCash,
} from './support/ledger';

// Decision table for the night cash drawer settlement: one test per rule (R1–R12).
// The table and the test data are in test-cases/06-decision-table-settlement.md

// ── Test data (same for every rule) ─────────────────────────────
const sivaOldDue = booking({ date: YESTERDAY, serialNo: 1, town: 'SENGIPATTI', shop: SHOP.siva, goods: GOODS.rice, qty: 10, rate: 30, payment: 'TO_PAY' }); // ₹300
const rajaPaid = booking({ date: TODAY, serialNo: 1, town: 'THANJAVUR', shop: SHOP.raja, goods: GOODS.carton, qty: 10, rate: 40, payment: 'PAID' }); // ₹400
const cauveryToPay = booking({ date: TODAY, serialNo: 2, town: 'THANJAVUR', shop: SHOP.cauvery, goods: GOODS.iron, lumpSum: 250, payment: 'TO_PAY' }); // ₹250
const balajiToPay = booking({ date: TODAY, serialNo: 3, town: 'VALLAM', shop: SHOP.balaji, goods: GOODS.rice, qty: 5, rate: 30, payment: 'TO_PAY' }); // ₹150

/** Sets up conditions C1, C2, C4 (old due exists) and C6, then opens Accounts on 15 Oct. */
async function openRule(page: Page, c: { paid?: boolean; toPay?: boolean; oldDue?: boolean; expense?: boolean }) {
  await openApp(page);
  await seedLedger(page, {
    bookings: [
      ...(c.oldDue ? [sivaOldDue] : []),
      ...(c.paid ? [rajaPaid] : []),
      ...(c.toPay ? [cauveryToPay, balajiToPay] : []),
    ],
    expenses: c.expense ? [{ date: TODAY, category: 'TOLL_OTHER', amount: 100 }] : [],
    notPaid: c.oldDue ? { [YESTERDAY]: [sivaOldDue.uuid] } : {},
  });
  await goToTab(page, 'Accounts');
}

/** R4: all three of today's bookings and the ₹100 toll. */
const openR4 = (page: Page) => openRule(page, { paid: true, toPay: true, expense: true });

async function expectSettlement(page: Page, e: { shouldBring: string; message: string; drawer: string }) {
  await expect(settle.shouldBring(page)).toHaveText(`Driver should bring: ${e.shouldBring}`);
  await expect(page.getByText(e.message, { exact: true })).toBeVisible();
  await expect(accounts.expectedCash(page)).toHaveText(e.drawer);
}

test.describe('Decision table – night cash drawer settlement @dt', () => {
  test('DT-01 R1 empty day: everything ₹0 and balanced', async ({ page }) => {
    await openRule(page, {});

    await expect(figure(page, 'Counter Cash')).toHaveText('+ ₹0');
    await expect(page.getByText("Today's To-Pay")).toHaveCount(0);
    await expectSettlement(page, { shouldBring: '₹0', message: 'Accounts Balanced!', drawer: '₹0' });
  });

  test('DT-02 R2 only a Paid booking: counter cash goes straight to the drawer', async ({ page }) => {
    await openRule(page, { paid: true });

    await expect(figure(page, 'Counter Cash')).toHaveText('+ ₹400');
    await expect(page.getByText("Today's To-Pay")).toHaveCount(0);
    await expectSettlement(page, { shouldBring: '₹0', message: 'Accounts Balanced!', drawer: '₹400' });
  });

  test('DT-03 R3 only To-Pay bookings: every shop counts as paid until marked', async ({ page }) => {
    await openRule(page, { toPay: true });

    for (const shop of ['Cauvery Spares & Steel', 'Balaji Stores']) {
      await expect(settle.toPaySwitch(page, shop)).toBeChecked();
      await expect(settle.toPaySwitch(page, shop)).toContainText('Paid');
    }
    await expectSettlement(page, { shouldBring: '₹400', message: 'Accounts Balanced!', drawer: '₹400' });
  });

  test('DT-04 R4 Paid + To-Pay + expense: drawer = 400 + 400 − 100', async ({ page }) => {
    await openR4(page);

    await expect(figure(page, 'Counter Cash')).toHaveText('+ ₹400');
    await expect(figure(page, 'Total Expenses')).toHaveText('− ₹100');
    await expectSettlement(page, { shouldBring: '₹400', message: 'Accounts Balanced!', drawer: '₹700' });
  });

  test('DT-05 R5 one shop not paid: its amount is struck through and left out', async ({ page }) => {
    await openR4(page);

    const balaji = settle.toPaySwitch(page, 'Balaji Stores');
    await balaji.click();

    await expect(balaji).not.toBeChecked();
    await expect(balaji).toContainText('Not paid');
    await expect(balaji.getByText('₹150')).toHaveCSS('text-decoration-line', 'line-through');
    await expectSettlement(page, { shouldBring: '₹250', message: 'Accounts Balanced!', drawer: '₹550' });
  });

  test('DT-06 R6 R5 + an old due collected tonight: it is added to the driver cash', async ({ page }) => {
    await openRule(page, { paid: true, toPay: true, expense: true, oldDue: true });
    await settle.toPaySwitch(page, 'Balaji Stores').click();

    await collectDue(page, 'Siva Traders');
    await expect(toast(page, 'Due collected')).toBeVisible();
    await page.keyboard.press('Escape');

    await expect(settle.oldDuesCollected(page)).toContainText('Siva Traders');
    await expect(settle.oldDuesCollected(page)).toContainText('+ ₹300');
    await expectSettlement(page, { shouldBring: '₹550', message: 'Accounts Balanced!', drawer: '₹850' });
  });

  test('DT-07 R7 every To-Pay shop not paid: drawer is counter cash − expenses', async ({ page }) => {
    await openR4(page);

    await settle.toPaySwitch(page, 'Cauvery Spares & Steel').click();
    await settle.toPaySwitch(page, 'Balaji Stores').click();

    await expectSettlement(page, { shouldBring: '₹0', message: 'Accounts Balanced!', drawer: '₹300' });
  });

  test('DT-08 R8 driver hands over less: "₹50 short" with a way back', async ({ page }) => {
    await openR4(page);

    await typeDriverCash(page, 350);

    await expectSettlement(page, { shouldBring: '₹400', message: '₹50 short', drawer: '₹650' });
    await expect(settle.useExpected(page)).toBeVisible();
  });

  test('DT-09 R9 driver hands over more: "₹50 extra"', async ({ page }) => {
    await openR4(page);

    await typeDriverCash(page, 450);

    await expectSettlement(page, { shouldBring: '₹400', message: '₹50 extra', drawer: '₹750' });
  });

  test('DT-10 R10 "Use this" puts the expected amount back', async ({ page }) => {
    await openR4(page);
    await typeDriverCash(page, 350);

    await settle.useExpected(page).click();

    await expect(accounts.driverCash(page)).toHaveValue('400');
    await expectSettlement(page, { shouldBring: '₹400', message: 'Accounts Balanced!', drawer: '₹700' });
    await expect(settle.useExpected(page)).toBeHidden();
  });

  test('DT-11 R11 a shop marked not paid after the cash was typed: typed cash stays', async ({ page }) => {
    await openR4(page);
    await typeDriverCash(page, 400);

    await settle.toPaySwitch(page, 'Balaji Stores').click();

    await expect(accounts.driverCash(page)).toHaveValue('400');
    await expectSettlement(page, { shouldBring: '₹250', message: '₹150 extra', drawer: '₹700' });
  });

  test('DT-12 R12 a day with no bookings can still receive an old due', async ({ page }) => {
    await openRule(page, { oldDue: true });

    await collectDue(page, 'Siva Traders');
    await expect(toast(page, 'Due collected')).toBeVisible();
    await page.keyboard.press('Escape');

    await expectSettlement(page, { shouldBring: '₹300', message: 'Accounts Balanced!', drawer: '₹300' });
  });

  test('DT-13 R6 survives closing and reopening the app', async ({ page }) => {
    await openRule(page, { paid: true, toPay: true, expense: true, oldDue: true });
    await settle.toPaySwitch(page, 'Balaji Stores').click();
    await collectDue(page, 'Siva Traders');
    await expect(toast(page, 'Due collected')).toBeVisible();

    await reopenApp(page);
    await goToTab(page, 'Accounts');

    await expect(settle.toPaySwitch(page, 'Balaji Stores')).toContainText('Not paid');
    await expect(settle.oldDuesCollected(page)).toContainText('Siva Traders');
    await expect(accounts.expectedCash(page)).toHaveText('₹850');
  });

  test('DT-14 R8 typed driver cash survives closing and reopening the app', async ({ page }) => {
    await openR4(page);
    await typeDriverCash(page, 350);
    // The field shows the typing at once; wait until the night's row is really saved
    await expect
      .poll(async () => (await readTable<{ date: string; driverCash: number | null }>(page, 'settlements')).find((s) => s.date === TODAY)?.driverCash)
      .toBe(350);

    await reopenApp(page);
    await goToTab(page, 'Accounts');

    await expect(accounts.driverCash(page)).toHaveValue('350');
    await expectSettlement(page, { shouldBring: '₹400', message: '₹50 short', drawer: '₹650' });
  });
});
