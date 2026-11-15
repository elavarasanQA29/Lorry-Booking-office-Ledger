import { expect, type Locator, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { closeTopSheet, escapeRegExp, goToTab, toast } from './app';

// Shared steps for the settlement, state-transition and reconciliation specs (06–08).
// Each test writes its whole ledger (bookings, expenses, who did not pay) straight into
// the phone's database, so the test spends its time on the one rule it checks.

export const YESTERDAY = '2026-10-14';
export const TODAY = '2026-10-15';

// Masters are stored as "Tamil (English)", the same rows as TEST_MASTERS in app.ts
export const SHOP = {
  raja: 'ராஜா ஏஜென்சிஸ் (Raja Agencies)',
  cauvery: 'காவேரி ஸ்பேர்ஸ் & ஸ்டீல் (Cauvery Spares & Steel)',
  balaji: 'பாலாஜி ஸ்டோர்ஸ் (Balaji Stores)',
  siva: 'சிவா டிரேடர்ஸ் (Siva Traders)',
};
export const GOODS = {
  rice: 'அரிசி மூட்டை (Rice Bag)',
  carton: 'பெட்டி (Carton Box)',
  iron: 'இரும்பு & ஸ்டீல் லோடு (Iron & Steel)',
};

type TownKey = 'SENGIPATTI' | 'VALLAM' | 'THANJAVUR';

export interface LedgerBooking {
  uuid: string;
  date: string;
  serialNo: number;
  destination: TownKey;
  receiverShop: string;
  itemType: string;
  quantity: number;
  ratePerUnit: number;
  isLumpSum: boolean;
  amount: number;
  paymentStatus: 'PAID' | 'TO_PAY';
}

/** One row of a test-data table: `qty × rate`, or a lump sum (counted as 1 item). */
export function booking(b: {
  date: string;
  serialNo: number;
  town: TownKey;
  shop: string;
  goods: string;
  qty?: number;
  rate?: number;
  lumpSum?: number;
  payment: 'PAID' | 'TO_PAY';
}): LedgerBooking {
  const lump = b.lumpSum !== undefined;
  const quantity = lump ? 1 : b.qty!;
  const ratePerUnit = lump ? b.lumpSum! : b.rate!;
  return {
    // A fixed uuid per date and serial, so a test can name the booking it marks
    uuid: `b0000000-0000-4000-8000-${b.date.replace(/-/g, '')}${String(b.serialNo).padStart(4, '0')}`,
    date: b.date,
    serialNo: b.serialNo,
    destination: b.town,
    receiverShop: b.shop,
    itemType: b.goods,
    quantity,
    ratePerUnit,
    isLumpSum: lump,
    amount: quantity * ratePerUnit,
    paymentStatus: b.payment,
  };
}

export interface LedgerExpense {
  date: string;
  category: 'OFFICE_ASSISTANT' | 'LOADMAN_WAGE' | 'DRIVER_BATTA' | 'DIESEL' | 'TOLL_OTHER';
  amount: number;
  notes?: string;
}

// The app keys a day's settlement on its date: 2026-10-14 → …-000020261014
function settlementUuid(date: string) {
  return `00000000-0000-4000-9000-${date.replace(/-/g, '').padStart(12, '0')}`;
}

/**
 * Writes bookings, expenses and the "Not paid" marks of each night into the phone,
 * then reopens the app to show them. Call after openApp.
 */
export async function seedLedger(
  page: Page,
  {
    bookings = [],
    expenses = [],
    notPaid = {},
  }: { bookings?: LedgerBooking[]; expenses?: LedgerExpense[]; notPaid?: Record<string, string[]> },
) {
  const settlements = Object.entries(notPaid).map(([date, unpaid]) => ({
    uuid: settlementUuid(date),
    date,
    driverCash: null,
    unpaid,
    oldCollected: [],
    updatedAt: Date.now(),
  }));
  await page.evaluate(
    ({ bookings, expenses, settlements }) =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.open('LorryLedgerDB');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction(['bookings', 'expenses', 'settlements'], 'readwrite');
          bookings.forEach((b, i) =>
            tx.objectStore('bookings').add({
              ...b,
              senderShop: 'Counter Booking',
              isCollected: b.paymentStatus === 'PAID',
              createdAt: Date.now() + i,
            }),
          );
          expenses.forEach((e, i) =>
            tx.objectStore('expenses').add({ ...e, uuid: crypto.randomUUID(), createdAt: Date.now() + i }),
          );
          settlements.forEach((s) => tx.objectStore('settlements').add(s));
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
    { bookings, expenses, settlements },
  );
  await reopenApp(page);
}

/** Closes the app and opens it again (a reload keeps the phone's database). */
export async function reopenApp(page: Page) {
  await page.reload();
  await expect(page.getByRole('button', { name: /^(Settings|அமைப்புகள்)$/ })).toBeVisible();
}

export async function goToDay(page: Page, isoDate: string) {
  const dateField = page.getByLabel('Change Date');
  await dateField.fill(isoDate);
  await expect(dateField).toHaveValue(isoDate);
}

// ── Reading figures ─────────────────────────────────────────────

/** The value next to a label in a <dl> (Accounts summary, report and Tabhal headers). */
export function figure(scope: Page | Locator, label: string): Locator {
  const page = 'page' in scope ? scope.page() : scope;
  return scope
    .locator('dl > div')
    .filter({ has: page.locator('dt', { hasText: new RegExp(`^${escapeRegExp(label)}$`) }) })
    .locator('dd');
}

/** The amount at the end of a "label ……… ₹amount" line (Net received cash, Total to collect). */
export function lineAmount(scope: Locator, label: string): Locator {
  return scope
    .locator('p')
    .filter({ has: scope.page().getByText(label, { exact: true }) })
    .locator('span')
    .last();
}

// ── Accounts: the night settlement ─────────────────────────────

export const settle = {
  shouldBring: (page: Page) => page.getByText(/^Driver should bring: /),
  balanced: (page: Page) => page.getByText('Accounts Balanced!'),
  useExpected: (page: Page) => page.getByRole('button', { name: 'Use this' }),
  /** A shop's switch in "Today's To-Pay": checked = Paid, unchecked = Not paid. */
  toPaySwitch: (page: Page, shop: string) => page.getByRole('switch', { name: new RegExp(escapeRegExp(shop)) }),
  /** "Pending dues · n  ₹amount" bar, on the Note and the Accounts page. */
  pendingBar: (page: Page) => page.getByRole('button', { name: /^Pending dues/ }),
  oldDuesCollected: (page: Page) => figure(page, 'Old dues collected'),
};

/**
 * Types the driver's cash key by key, as the owner does: tapping the field selects the
 * old number and the typing replaces it. (fill() sets the value in one go, which React
 * ignores when it equals what is already shown, e.g. typing 400 over the expected 400.)
 */
export async function typeDriverCash(page: Page, amount: number) {
  const field = page.locator('#driver-cash');
  await field.click();
  await field.pressSequentially(String(amount));
  await expect(field).toHaveValue(String(amount));
}

/** Opens Pending dues and taps Collected on one shop's due. */
export async function collectDue(page: Page, shop: string) {
  await settle.pendingBar(page).click();
  const sheet = page.getByRole('dialog', { name: 'Pending dues' });
  await sheet.getByRole('listitem').filter({ hasText: shop }).getByRole('button', { name: 'Collected' }).click();
  return sheet;
}

// ── Tabhal and reports ──────────────────────────────────────────

export async function openTabhal(page: Page) {
  await goToTab(page, 'Note');
  await page.getByRole('button', { name: 'Tabhal', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Tabhal · Driver delivery sheet' });
  await expect(sheet).toBeVisible();
  return sheet;
}

export async function openReport(page: Page, type: 'Daily Report' | 'Monthly Report' = 'Daily Report') {
  await goToTab(page, 'Note');
  await page.getByRole('button', { name: 'Reports & Print' }).click();
  const report = page.getByRole('dialog', { name: 'Reports & Print' });
  await report.getByRole('radiogroup', { name: 'Reports & Print' }).getByRole('radio', { name: type }).click();
  await expect(report.getByRole('article').getByRole('heading', { level: 2 })).toHaveText(type);
  return report;
}

export async function closeSheet(sheet: Locator) {
  await closeTopSheet(sheet.page());
  await expect(sheet).toBeHidden();
}

/** Prints-language switch inside the Tabhal and report sheets. */
export async function setSheetLanguage(sheet: Locator, lang: 'தமிழ்' | 'English') {
  await sheet.getByRole('radiogroup', { name: 'Report language' }).getByRole('radio', { name: lang }).click();
}

/** A town's block on the Tabhal sheet, found by its heading. */
export function tabhalTown(sheet: Locator, town: string): Locator {
  return sheet
    .getByRole('article')
    .locator('section')
    .filter({ has: sheet.page().getByRole('heading', { name: new RegExp(`^${town}`) }) });
}

/** Cell texts of each body row of a table, e.g. [['2026-10-14', '15', '₹200', …], …]. */
// (tbody/tfoot by tag: the expense table has no header row, so rowgroups shift by position)
export async function bodyRows(table: Locator): Promise<string[][]> {
  const out: string[][] = [];
  for (const row of await table.locator('tbody').getByRole('row').all())
    out.push((await row.getByRole('cell').allInnerTexts()).map((c) => c.trim()));
  return out;
}

export async function footerRow(table: Locator): Promise<string[]> {
  return (await table.locator('tfoot').getByRole('cell').allInnerTexts()).map((c) => c.trim());
}

// ── CSV ─────────────────────────────────────────────────────────

/** Taps Download Excel/CSV and returns the file's name, raw text and rows of cells. */
export async function downloadCsv(report: Locator) {
  const downloadPromise = report.page().waitForEvent('download');
  await report.getByRole('button', { name: 'Download Excel/CSV' }).click();
  const download = await downloadPromise;
  const text = await readFile((await download.path())!, 'utf8');
  const rows = text
    .replace(/^﻿/, '')
    .split('\r\n')
    .map((line) => [...line.matchAll(/"((?:[^"]|"")*)"/g)].map((m) => m[1].replace(/""/g, '"')));
  await expect(toast(report.page(), 'Excel file ready')).toBeVisible();
  return { name: download.suggestedFilename(), text, rows, row: (first: string) => rows.find((r) => r[0] === first) };
}

/** Stubs the browser's print so a test can count it instead of opening a dialog. */
export async function watchPrint(page: Page) {
  await page.evaluate(() => {
    (window as unknown as { printed: number }).printed = 0;
    window.print = () => {
      (window as unknown as { printed: number }).printed++;
    };
  });
  return () => page.evaluate(() => (window as unknown as { printed: number }).printed);
}
