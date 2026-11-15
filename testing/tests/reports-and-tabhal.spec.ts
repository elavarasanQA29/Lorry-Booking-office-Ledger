import { expect, test, type Locator, type Page } from '@playwright/test';
import { accounts, addExpense, goToTab, nav, openApp, toast, totalFigure } from './support/app';
import {
  GOODS,
  SHOP,
  TODAY,
  YESTERDAY,
  bodyRows,
  booking,
  closeSheet,
  collectDue,
  downloadCsv,
  figure,
  footerRow,
  goToDay,
  lineAmount,
  openReport,
  openTabhal,
  seedLedger,
  setSheetLanguage,
  settle,
  tabhalTown,
  typeDriverCash,
  watchPrint,
} from './support/ledger';

// Reconciliation: the same money shown in several places (Note, Accounts drawer, Tabhal,
// daily and monthly report, CSV) must give the same figure everywhere.
// Test data and hand-worked figures: test-cases/08-reports-and-tabhal.md

const EMPTY_NOTE = /^No bookings recorded for this date yet/;

// ── Test data ───────────────────────────────────────────────────
const siva14 = booking({ date: YESTERDAY, serialNo: 1, town: 'SENGIPATTI', shop: SHOP.siva, goods: GOODS.rice, qty: 10, rate: 30, payment: 'TO_PAY' }); // ₹300, Not paid
const ledger = {
  bookings: [
    siva14,
    booking({ date: YESTERDAY, serialNo: 2, town: 'THANJAVUR', shop: SHOP.raja, goods: GOODS.carton, qty: 5, rate: 40, payment: 'PAID' }), // ₹200
    booking({ date: TODAY, serialNo: 1, town: 'THANJAVUR', shop: SHOP.raja, goods: GOODS.carton, qty: 10, rate: 40, payment: 'PAID' }), // ₹400
    booking({ date: TODAY, serialNo: 2, town: 'THANJAVUR', shop: SHOP.cauvery, goods: GOODS.iron, lumpSum: 250, payment: 'TO_PAY' }), // ₹250
    booking({ date: TODAY, serialNo: 3, town: 'VALLAM', shop: SHOP.balaji, goods: GOODS.rice, qty: 5, rate: 30, payment: 'TO_PAY' }), // ₹150
  ],
  expenses: [
    { date: YESTERDAY, category: 'DIESEL', amount: 100 },
    { date: TODAY, category: 'TOLL_OTHER', amount: 100 },
    { date: TODAY, category: 'DRIVER_BATTA', amount: 600 },
  ] as const,
  notPaid: { [YESTERDAY]: [siva14.uuid] },
};

/** Opens the app on 15 Oct with the whole test ledger in it. */
async function openLedger(page: Page) {
  await openApp(page);
  await seedLedger(page, { ...ledger, expenses: [...ledger.expenses] });
}

const prevDay = (page: Page) => page.getByRole('button', { name: 'Prev Day' }).click();
const nextDay = (page: Page) => page.getByRole('button', { name: 'Next Day' }).click();

/** Town names of the Tabhal sheet, top to bottom. */
async function tabhalTowns(sheet: Locator) {
  const headings = await sheet.getByRole('article').locator('section').getByRole('heading', { level: 3 }).allInnerTexts();
  return headings.map((h) => h.match(/^(Sengipatti|Vallam|Thanjavur)/)?.[1]);
}

const bookingTable = (report: Locator) =>
  report.getByRole('table').filter({ has: report.page().getByRole('columnheader', { name: 'Freight' }) });
const expenseTable = (report: Locator) =>
  report.getByRole('table').filter({ has: report.page().getByRole('cell', { name: 'Diesel / Fuel' }) });
const monthlyTable = (report: Locator) =>
  report.getByRole('table').filter({ has: report.page().getByRole('columnheader', { name: 'Net received cash' }) });

async function expectSummary(report: Locator, f: Record<string, string>) {
  for (const [label, value] of Object.entries(f)) await expect(figure(report, label), label).toHaveText(value);
}

// ── A. Tabhal ───────────────────────────────────────────────────

test.describe('Reconciliation – Tabhal driver sheet @rec', () => {
  test('REC-01 empty day: all ₹0 and the "No bookings" line', async ({ page }) => {
    await openApp(page);

    const sheet = await openTabhal(page);

    await expect(figure(sheet, 'Total Items')).toHaveText('0');
    await expect(figure(sheet, 'To collect')).toHaveText('₹0');
    await expect(figure(sheet, 'Old dues to collect')).toHaveText('₹0');
    await expect(sheet.getByText(EMPTY_NOTE)).toBeVisible();
    await expect(lineAmount(sheet, 'Total to collect')).toHaveText('₹0');
  });

  test('REC-02 towns follow the lorry route; a town with nothing is left out', async ({ page }) => {
    await openLedger(page);

    let sheet = await openTabhal(page);
    expect(await tabhalTowns(sheet)).toEqual(['Sengipatti', 'Vallam', 'Thanjavur']);

    await closeSheet(sheet);
    await prevDay(page);
    sheet = await openTabhal(page);
    expect(await tabhalTowns(sheet)).toEqual(['Sengipatti', 'Thanjavur']);
  });

  test('REC-03 a Paid parcel shows "Paid", a To-Pay parcel shows its amount', async ({ page }) => {
    await openLedger(page);

    const thanjavur = tabhalTown(await openTabhal(page), 'Thanjavur');

    await expect(thanjavur.getByRole('row', { name: /Raja Agencies/ }).getByRole('cell', { name: 'Paid', exact: true })).toBeVisible();
    await expect(thanjavur.getByRole('row', { name: /Raja Agencies/ })).not.toContainText('₹');
    await expect(thanjavur.getByRole('row', { name: /Cauvery Spares & Steel/ })).toContainText('₹250');
  });

  test('REC-04 header: items and To-Pay to collect (Paid left out)', async ({ page }) => {
    await openLedger(page);

    const sheet = await openTabhal(page);

    await expect(figure(sheet, 'Total Items')).toHaveText('16');
    await expect(figure(sheet, 'To collect')).toHaveText('₹400');
  });

  test('REC-05 an old due rides along in its town', async ({ page }) => {
    await openLedger(page);

    const sheet = await openTabhal(page);
    const sengipatti = tabhalTown(sheet, 'Sengipatti');

    await expect(sengipatti.getByRole('columnheader', { name: 'Old dues to collect' })).toBeVisible();
    const due = sengipatti.getByRole('row', { name: /Siva Traders/ });
    await expect(due).toContainText('14 Oct · #1');
    await expect(due).toContainText('₹300');
    await expect(figure(sheet, 'Old dues to collect')).toHaveText('₹300');
  });

  test('REC-06 each town shows its own amount to collect', async ({ page }) => {
    await openLedger(page);

    const sheet = await openTabhal(page);

    for (const [town, amount] of [['Sengipatti', '₹300'], ['Vallam', '₹150'], ['Thanjavur', '₹250']]) {
      await expect(tabhalTown(sheet, town).getByRole('heading')).toContainText(`To collect: ${amount}`);
    }
  });

  test('REC-07 grand total = today\'s To-Pay + old dues', async ({ page }) => {
    await openLedger(page);

    const sheet = await openTabhal(page);

    await expect(lineAmount(sheet, 'Total to collect')).toHaveText('₹700');
  });

  test('REC-08 Tabhal = Accounts', async ({ page }) => {
    await openLedger(page);
    const sheet = await openTabhal(page);
    const toCollect = await figure(sheet, 'To collect').textContent();
    const oldDues = await figure(sheet, 'Old dues to collect').textContent();
    await closeSheet(sheet);

    await goToTab(page, 'Accounts');

    await expect(settle.shouldBring(page)).toHaveText(`Driver should bring: ${toCollect}`);
    await expect(settle.pendingBar(page)).toContainText(oldDues!);
    expect([toCollect, oldDues]).toEqual(['₹400', '₹300']);
  });

  test('REC-09 a collected due leaves the sheet', async ({ page }) => {
    await openLedger(page);
    await goToTab(page, 'Accounts');
    await collectDue(page, 'Siva Traders');
    await expect(toast(page, 'Due collected')).toBeVisible();
    await page.keyboard.press('Escape');

    const sheet = await openTabhal(page);

    await expect(sheet.getByRole('columnheader', { name: 'Old dues to collect' })).toHaveCount(0);
    await expect(figure(sheet, 'Old dues to collect')).toHaveText('₹0');
    await expect(lineAmount(sheet, 'Total to collect')).toHaveText('₹400');
  });

  test('REC-10 the sheet can be printed in Tamil while the app stays in English', async ({ page }) => {
    await openLedger(page);
    const sheet = await openTabhal(page);

    await setSheetLanguage(sheet, 'தமிழ்');

    await expect(sheet.getByRole('article').getByRole('heading', { level: 2 })).toHaveText('தபால் · டிரைவர் டெலிவரி பட்டியல்');
    await expect(tabhalTown(sheet, 'செங்கிப்பட்டி')).toContainText('சிவா டிரேடர்ஸ்');
    await expect(figure(sheet, 'வசூலிக்க')).toHaveText('₹400');
    await expect(lineAmount(sheet, 'மொத்தம் வசூலிக்க வேண்டியது')).toHaveText('₹700');
    // The app behind the sheet is still in English
    await expect(page.getByRole('dialog', { name: 'Tabhal · Driver delivery sheet' })).toBeVisible();
    await expect(nav(page).getByRole('button', { name: /Note/ })).toBeVisible();
  });

  test('REC-11 Print opens the phone/browser print once, with the sheet on the page', async ({ page }) => {
    await openLedger(page);
    const printed = await watchPrint(page);
    const sheet = await openTabhal(page);

    await sheet.getByRole('button', { name: 'Print / Save as PDF' }).click();

    await expect.poll(printed).toBe(1);
    await expect(sheet.getByRole('article')).toBeVisible();
  });

  test('REC-12 an earlier day\'s sheet has only that day\'s parcels and no old dues', async ({ page }) => {
    await openLedger(page);
    await prevDay(page);

    const sheet = await openTabhal(page);

    const parcelRows = sheet.getByRole('article').getByRole('row').filter({ has: page.getByRole('cell') });
    await expect(parcelRows).toHaveCount(2);
    await expect(sheet.getByRole('columnheader', { name: 'Old dues to collect' })).toHaveCount(0);
    await expect(lineAmount(sheet, 'Total to collect')).toHaveText('₹300');
  });
});

// ── B. Daily report ─────────────────────────────────────────────

test.describe('Reconciliation – daily report @rec', () => {
  test('REC-13 summary figures', async ({ page }) => {
    await openLedger(page);

    const report = await openReport(page);

    await expectSummary(report, {
      'Total Items': '16',
      'Counter Cash': '₹400',
      'To-Pay Due': '₹400',
      'Driver Returned Cash': '₹400',
      'Not paid (pending)': '₹0',
      'Total Expenses': '₹700',
    });
  });

  test('REC-14 report net cash = Accounts drawer', async ({ page }) => {
    await openLedger(page);
    const report = await openReport(page);
    const net = await lineAmount(report, 'Net received cash').textContent();
    await closeSheet(report);

    await goToTab(page, 'Accounts');

    await expect(accounts.expectedCash(page)).toHaveText(net!);
    expect(net).toBe('₹100');
  });

  test('REC-15 report = Note totals', async ({ page }) => {
    await openLedger(page);
    const report = await openReport(page);
    const onReport: Record<string, string | null> = {};
    for (const label of ['Total Items', 'Counter Cash', 'To-Pay Due']) onReport[label] = await figure(report, label).textContent();
    await closeSheet(report);

    for (const [label, value] of Object.entries(onReport)) await expect(totalFigure(page, label), label).toHaveText(value!);
  });

  test('REC-16 booking table: serial order, "load" for a lump sum, footer total', async ({ page }) => {
    await openLedger(page);

    const table = bookingTable(await openReport(page));
    const rows = await bodyRows(table);

    expect(rows.map((r) => r[0])).toEqual(['1', '2', '3']);
    expect(rows[1][1]).toContain('Cauvery Spares & Steel');
    expect(rows[1][5]).toBe('load'); // Rate column of the Lump Sum row
    expect(await footerRow(table)).toEqual(['Total', '16', '', '₹800', '']);
  });

  test('REC-17 expense breakdown adds up to Total Expenses', async ({ page }) => {
    await openLedger(page);

    const table = expenseTable(await openReport(page));

    expect(await bodyRows(table)).toEqual([
      ['Office Assistant Daily Wage', '₹0'],
      ['Loadmen Wages (Hamali)', '₹0'],
      ['Driver Batta', '₹600'],
      ['Diesel / Fuel', '₹0'],
      ['Toll / Other Expenses', '₹100'],
    ]);
    expect(await footerRow(table)).toEqual(['Total Expenses', '₹700']);
  });

  test('REC-18 a not-paid day: the unpaid To-Pay is not counted as received', async ({ page }) => {
    await openLedger(page);
    await prevDay(page);

    const report = await openReport(page);

    await expectSummary(report, { 'Driver Returned Cash': '₹0', 'Not paid (pending)': '₹300' });
    await expect(lineAmount(report, 'Net received cash')).toHaveText('₹100');
  });

  test('REC-19 driver hands over less: report follows the typed cash, same as the drawer', async ({ page }) => {
    await openLedger(page);
    await goToTab(page, 'Accounts');
    await typeDriverCash(page, 350);
    await expect(accounts.expectedCash(page)).toHaveText('₹50');

    const report = await openReport(page);

    await expectSummary(report, { 'Driver Returned Cash': '₹350' });
    await expect(lineAmount(report, 'Net received cash')).toHaveText('₹50');
  });

  test('REC-20 an old due collected tonight is in the report and the drawer', async ({ page }) => {
    await openLedger(page);
    await goToTab(page, 'Accounts');
    await collectDue(page, 'Siva Traders');
    await expect(toast(page, 'Due collected')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(accounts.expectedCash(page)).toHaveText('₹400');

    const report = await openReport(page);

    await expectSummary(report, { 'Driver Returned Cash': '₹700' });
    await expect(lineAmount(report, 'Net received cash')).toHaveText('₹400');
  });

  test('REC-21 report in Tamil: Tamil headings and names, same figures', async ({ page }) => {
    await openLedger(page);
    const report = await openReport(page);

    await setSheetLanguage(report, 'தமிழ்');

    const article = report.getByRole('article');
    await expect(article.getByRole('heading', { level: 2 })).toHaveText('தினசரி அறிக்கை');
    await expect(article).toContainText('ராஜா ஏஜென்சிஸ்');
    await expect(article).toContainText('பெட்டி');
    await expect(figure(report, 'மொத்த பார்சல்')).toHaveText('16');
    await expect(lineAmount(report, 'வசூலான ரொக்க இருப்பு')).toHaveText('₹100');
  });

  test('REC-22 empty day: all 0 / ₹0, the "No bookings" line, no table footer', async ({ page }) => {
    await openApp(page);

    const report = await openReport(page);

    await expectSummary(report, {
      'Total Items': '0',
      'Counter Cash': '₹0',
      'To-Pay Due': '₹0',
      'Driver Returned Cash': '₹0',
      'Not paid (pending)': '₹0',
      'Total Expenses': '₹0',
    });
    await expect(report.getByText(EMPTY_NOTE)).toBeVisible();
    await expect(bookingTable(report).getByRole('row')).toHaveCount(1); // the header row only
    await expect(lineAmount(report, 'Net received cash')).toHaveText('₹0');
  });
});

// ── C. Monthly report ───────────────────────────────────────────

const ROW_14 = ['2026-10-14', '15', '₹200', '₹300', '₹0', '₹100', '₹100'];
const ROW_15 = ['2026-10-15', '16', '₹400', '₹400', '₹400', '₹700', '₹100'];

test.describe('Reconciliation – monthly report @rec', () => {
  test('REC-23 one row per active day, in date order', async ({ page }) => {
    await openLedger(page);

    const rows = await bodyRows(monthlyTable(await openReport(page, 'Monthly Report')));

    expect(rows.map((r) => r[0])).toEqual(['2026-10-14', '2026-10-15']);
  });

  test('REC-24 row figures match the hand-worked table', async ({ page }) => {
    await openLedger(page);

    const rows = await bodyRows(monthlyTable(await openReport(page, 'Monthly Report')));

    expect(rows).toEqual([ROW_14, ROW_15]);
  });

  test('REC-25 footer = sum of the rows', async ({ page }) => {
    await openLedger(page);

    const table = monthlyTable(await openReport(page, 'Monthly Report'));

    expect(await footerRow(table)).toEqual(['Total', '31', '₹600', '₹700', '₹400', '₹800', '₹200']);
  });

  test('REC-26 each monthly row = that day\'s daily report', async ({ page }) => {
    await openLedger(page);
    const monthly = await openReport(page, 'Monthly Report');
    const netByDay = Object.fromEntries((await bodyRows(monthlyTable(monthly))).map((r) => [r[0], r[6]]));
    await closeSheet(monthly);

    for (const [date, net] of Object.entries(netByDay)) {
      await goToDay(page, date);
      const daily = await openReport(page);
      await expect(lineAmount(daily, 'Net received cash'), date).toHaveText(net);
      await closeSheet(daily);
    }
  });

  test('REC-27 a day with only an old due collected gets its own row', async ({ page }) => {
    await openLedger(page);
    await nextDay(page); // 16 Oct
    await goToTab(page, 'Accounts');
    await collectDue(page, 'Siva Traders');
    await expect(toast(page, 'Due collected')).toBeVisible();
    await page.keyboard.press('Escape');

    const table = monthlyTable(await openReport(page, 'Monthly Report'));

    expect((await bodyRows(table))[2]).toEqual(['2026-10-16', '0', '₹0', '₹0', '₹300', '₹0', '₹300']);
    expect((await footerRow(table))[6]).toBe('₹500');
  });

  test('REC-28 the collected due is counted once in the month (on 16 Oct only)', async ({ page }) => {
    await openLedger(page);
    await nextDay(page);
    await goToTab(page, 'Accounts');
    await collectDue(page, 'Siva Traders');
    await expect(toast(page, 'Due collected')).toBeVisible();
    await page.keyboard.press('Escape');

    const table = monthlyTable(await openReport(page, 'Monthly Report'));
    const rows = await bodyRows(table);

    expect(rows[0][4]).toBe('₹0'); // 14 Oct Driver Returned: still nothing
    expect((await footerRow(table))[4]).toBe('₹700'); // ₹400 (15 Oct) + ₹300 (16 Oct), not ₹1,000
  });

  test('REC-29 a day with only an expense: negative net with a proper minus sign', async ({ page }) => {
    await openLedger(page);
    await goToDay(page, '2026-10-20');
    await goToTab(page, 'Accounts');
    await addExpense(page, 'Diesel', 1000);

    const rows = await bodyRows(monthlyTable(await openReport(page, 'Monthly Report')));

    expect(rows.find((r) => r[0] === '2026-10-20')).toEqual(['2026-10-20', '0', '₹0', '₹0', '₹0', '₹1,000', '−₹1,000']);
  });

  test('REC-30 another month with nothing in it is empty', async ({ page }) => {
    await openLedger(page);
    const report = await openReport(page, 'Monthly Report');

    await report.getByLabel('Month').fill('2026-09');

    await expect(report.getByRole('article').getByText('2026-09', { exact: true })).toBeVisible();
    expect(await bodyRows(monthlyTable(report))).toEqual([]);
    await expect(report.getByText(EMPTY_NOTE)).toBeVisible();
    await expectSummary(report, { 'Total Items': '0', 'Counter Cash': '₹0', 'To-Pay Due': '₹0', 'Total Expenses': '₹0' });
  });
});

// ── D. CSV export ───────────────────────────────────────────────

test.describe('Reconciliation – CSV export @rec', () => {
  test('REC-31 daily CSV = screen', async ({ page }) => {
    await openLedger(page);

    const csv = await downloadCsv(await openReport(page));

    expect(csv.name).toBe('ALS_Daily_en_2026-10-15.csv');
    expect(csv.rows.filter((r) => r.length === 9 && /^\d+$/.test(r[0])).map((r) => r[1])).toEqual([SHOP.raja, SHOP.cauvery, SHOP.balaji]);
    expect(csv.row('Total Items')).toEqual(['Total Items', '16']);
    expect(csv.row('Counter Cash')).toEqual(['Counter Cash', '400']);
    expect(csv.row('To-Pay Due')).toEqual(['To-Pay Due', '400']);
    expect(csv.row('Driver Returned Cash')).toEqual(['Driver Returned Cash', '400']);
    expect(csv.row('Not paid (pending)')).toEqual(['Not paid (pending)', '0']);
    expect(csv.row('Total Expenses')).toEqual(['Total Expenses', '700']);
    expect(csv.row('Net received cash')).toEqual(['Net received cash', '100']);
  });

  test('REC-32 monthly CSV = screen', async ({ page }) => {
    await openLedger(page);

    const csv = await downloadCsv(await openReport(page, 'Monthly Report'));

    expect(csv.name).toBe('ALS_Monthly_en_2026-10.csv');
    // Same as ROW_14 / ROW_15 on screen, as plain numbers
    expect(csv.row('2026-10-14')).toEqual(['2026-10-14', '15', '200', '300', '0', '100', '100']);
    expect(csv.row('2026-10-15')).toEqual(['2026-10-15', '16', '400', '400', '400', '700', '100']);
    expect(csv.row('Net received cash')).toEqual(['Net received cash', '200']);
  });

  test('REC-33 Tamil CSV: _ta_ file name, Tamil headings, UTF-8 BOM', async ({ page }) => {
    await openLedger(page);
    const report = await openReport(page);
    await setSheetLanguage(report, 'தமிழ்');

    const csv = await downloadCsv(report);

    expect(csv.name).toBe('ALS_Daily_ta_2026-10-15.csv');
    expect(csv.text.charCodeAt(0)).toBe(0xfeff);
    expect(csv.row('மொத்த பார்சல்')).toEqual(['மொத்த பார்சல்', '16']);
    expect(csv.row('வசூலான ரொக்க இருப்பு')).toEqual(['வசூலான ரொக்க இருப்பு', '100']);
    expect(csv.text).toContain(SHOP.raja);
  });
});
