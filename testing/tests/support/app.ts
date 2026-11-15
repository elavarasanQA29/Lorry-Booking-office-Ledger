import { expect, type Locator, type Page } from '@playwright/test';

// Shared steps for driving the app the way the office owner does. Tests read like the office day:
// open the app, book a parcel, tick it paid, record wages, settle the drawer.

export type Town = 'Sengipatti' | 'Vallam' | 'Thanjavur';
export type Tab = 'New Booking' | 'Note' | 'Accounts' | 'Masters';

// Fixed "now" used by most tests: 15 Oct 2026, 10:00 AM in Trichy (office open)
export const TODAY = '2026-10-15';
export const NOW = new Date('2026-10-15T10:00:00+05:30');

/**
 * Freezes the clock (timers still run), opens the app and writes the shops, goods and
 * staff the test needs straight into the phone's database. A new phone starts empty, so
 * by default a test gets TEST_MASTERS; `masters: null` keeps the phone empty. A phone
 * that already holds masters (opened earlier in the same test) is left as it is.
 * `beforeReload` runs once the masters are written, just before the app reloads to show
 * them; passing it reloads the app even when there was nothing to write.
 */
export async function openApp(
  page: Page,
  {
    lang = 'en',
    now = NOW,
    masters = TEST_MASTERS,
    beforeReload,
  }: {
    lang?: 'en' | 'ta';
    now?: Date | null;
    masters?: SeedMasters | null;
    beforeReload?: () => unknown;
  } = {},
) {
  if (now) await page.clock.setFixedTime(now);
  await page.goto('/');
  await waitForAppReady(page);
  await waitForDatabase(page);
  const wrote = masters ? await writeMasters(page, masters, { onlyIfEmpty: true }) : false;
  if (wrote || beforeReload) {
    await beforeReload?.();
    await page.reload();
    await waitForAppReady(page);
  }
  if (lang === 'en') await setLanguage(page, 'en');
}

async function waitForAppReady(page: Page) {
  // The settings button is the one control in the header, in either language
  await expect(page.getByRole('button', { name: /^(Settings|அமைப்புகள்)$/ })).toBeVisible();
}

/** Waits until the app has created its database, with every table, on this phone. */
export async function waitForDatabase(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          new Promise<boolean>((resolve) => {
            const req = indexedDB.open('LorryLedgerDB');
            // Not created by the app yet: do not create an empty one here, or the app's
            // own open would have to wait for this connection and the app would stall
            req.onupgradeneeded = () => req.transaction?.abort();
            req.onsuccess = () => {
              const db = req.result;
              const ready = ['bookings', 'receivers', 'goods', 'staff', 'deletions', 'cloudRows'].every((t) =>
                db.objectStoreNames.contains(t),
              );
              db.close();
              resolve(ready);
            };
            req.onerror = () => resolve(false);
          }),
      ),
    )
    .toBe(true);
}

export async function openSettings(page: Page) {
  await page.getByRole('button', { name: /^(Settings|அமைப்புகள்)$/ }).click();
  const sheet = page.getByRole('dialog', { name: /^(Settings|அமைப்புகள்)$/ });
  await expect(sheet).toBeVisible();
  return sheet;
}

export async function closeTopSheet(page: Page) {
  await page.keyboard.press('Escape');
}

export async function setLanguage(page: Page, lang: 'en' | 'ta') {
  const sheet = await openSettings(page);
  await sheet.getByRole('radio', { name: lang === 'en' ? 'English' : 'தமிழ்' }).click();
  await closeTopSheet(page);
  await expect(sheet).toBeHidden();
}

export function nav(page: Page) {
  return page.locator('nav');
}

export async function goToTab(page: Page, tab: Tab) {
  await nav(page).getByRole('button', { name: new RegExp(tab) }).click();
}

// ── Booking form ────────────────────────────────────────────────

export const booking = {
  qty: (page: Page) => page.locator('#booking-qty'),
  rate: (page: Page) => page.locator('#booking-rate'),
  lump: (page: Page) => page.locator('#booking-lump'),
  sender: (page: Page) => page.locator('#booking-sender'),
  receiverField: (page: Page) => page.getByRole('button', { name: 'Receiver Shop / Person' }),
  goodsField: (page: Page) => page.getByRole('button', { name: 'Goods Description' }),
  saveButton: (page: Page) => page.getByRole('button', { name: 'Save to Long Note' }),
  // "5 × ₹30   = ₹150" under the quantity and rate
  sumLine: (page: Page) => page.getByText(/^= /),
};

export async function chooseTown(page: Page, town: Town) {
  await page.getByRole('radiogroup', { name: 'Destination Town' }).getByRole('radio', { name: new RegExp(town) }).click();
}

/** Picks a saved shop from the list, or types a new name and takes it. */
export async function chooseReceiver(page: Page, name: string, { isNew = false } = {}) {
  await booking.receiverField(page).click();
  const sheet = page.getByRole('dialog', { name: /saved shops/ });
  await expect(sheet).toBeVisible();
  if (isNew) {
    await sheet.getByRole('textbox', { name: 'Type the shop name' }).fill(name);
    await sheet.getByRole('button', { name: new RegExp(`${escapeRegExp(name)}.*Another shop or person`) }).click();
  } else {
    await sheet.getByRole('button', { name: new RegExp(escapeRegExp(name)) }).first().click();
  }
  await expect(sheet).toBeHidden();
}

export async function chooseGoods(page: Page, name: string, { isNew = false } = {}) {
  await booking.goodsField(page).click();
  const sheet = page.getByRole('dialog', { name: 'Goods Description' });
  await expect(sheet).toBeVisible();
  if (isNew) {
    await sheet.getByRole('textbox', { name: 'Enter goods description...' }).fill(name);
    await sheet.getByRole('button', { name: new RegExp(`${escapeRegExp(name)}.*Other Goods`) }).click();
  } else {
    await sheet.getByRole('button', { name: new RegExp(escapeRegExp(name)) }).first().click();
  }
  await expect(sheet).toBeHidden();
}

export async function choosePayment(page: Page, mode: 'Paid' | 'To-Pay') {
  await page.getByRole('radiogroup', { name: 'Payment Mode' }).getByRole('radio', { name: new RegExp(`^${mode}`) }).click();
}

export interface NewBooking {
  town?: Town;
  receiver: string;
  newReceiver?: boolean;
  sender?: string;
  goods?: string;
  newGoods?: boolean;
  qty?: number;
  rate?: number;
  lumpSum?: number;
  payment?: 'Paid' | 'To-Pay';
}

/** Fills the whole booking form and saves it, then waits for the "saved" toast. */
export async function createBooking(page: Page, b: NewBooking) {
  if (b.town) await chooseTown(page, b.town);
  await chooseReceiver(page, b.receiver, { isNew: b.newReceiver });
  if (b.sender) await booking.sender(page).fill(b.sender);
  if (b.goods) await chooseGoods(page, b.goods, { isNew: b.newGoods });
  if (b.lumpSum !== undefined) {
    await page.getByRole('radio', { name: 'Lump Sum' }).click();
    await booking.lump(page).fill(String(b.lumpSum));
  } else {
    if (b.qty !== undefined) await booking.qty(page).fill(String(b.qty));
    if (b.rate !== undefined) await booking.rate(page).fill(String(b.rate));
  }
  if (b.payment) await choosePayment(page, b.payment);
  await booking.saveButton(page).click();
  await expect(toast(page, 'Saved to note successfully!')).toBeVisible();
}

// ── Note (ledger) ───────────────────────────────────────────────

export function noteEntry(page: Page, text: string | RegExp): Locator {
  return page.locator('article').filter({ hasText: text });
}

/** One figure from the totals bar at the foot of the Note page, or the summary in Accounts. */
export function totalFigure(page: Page, label: string | RegExp): Locator {
  return page.locator('dl > div').filter({ has: page.locator('dt', { hasText: label }) }).locator('dd');
}

export function toast(page: Page, title: string | RegExp): Locator {
  return page.getByRole('status').filter({ hasText: title });
}

export function confirmDialog(page: Page, question: string | RegExp): Locator {
  return page.getByRole('dialog', { name: question });
}

// ── Accounts (expenses & settlement) ────────────────────────────

export const accounts = {
  amount: (page: Page) => page.locator('#expense-amount'),
  note: (page: Page) => page.locator('#expense-note'),
  driverCash: (page: Page) => page.locator('#driver-cash'),
  saveButton: (page: Page) => page.getByRole('button', { name: 'Save Expense' }),
  expectedCash: (page: Page) =>
    page.getByText('Net Cash Expected in Drawer').locator('xpath=following-sibling::div[1]'),
  category: (page: Page, label: string) =>
    page.getByRole('radiogroup', { name: 'Record Expense' }).getByRole('radio', { name: label }),
};

export async function addExpense(page: Page, category: string, amount: number, note?: string) {
  await accounts.category(page, category).click();
  await accounts.amount(page).fill(String(amount));
  if (note !== undefined) await accounts.note(page).fill(note);
  await accounts.saveButton(page).click();
  await expect(toast(page, 'Expense saved!')).toBeVisible();
}

// ── Seeding data straight into the phone's database ─────────────

export interface SeedReceiver {
  uuid?: string;
  shopName: string;
  town: 'SENGIPATTI' | 'VALLAM' | 'THANJAVUR';
  phone?: string;
  defaultGoods?: string;
}

export interface SeedGoods {
  uuid?: string;
  name: string;
  defaultUnit?: string;
  defaultRate?: number;
}

export interface SeedStaff {
  uuid?: string;
  name: string;
  role: 'OFFICE_ASSISTANT' | 'DRIVER' | 'LOADMAN';
  phone?: string;
  defaultWage: number;
  notes?: string;
}

export interface SeedMasters {
  receivers?: SeedReceiver[];
  goods?: SeedGoods[];
  staff?: SeedStaff[];
}

/**
 * The shops, goods and staff most tests book against: two shops per town, the usual
 * goods, and one staff member of each kind. The app itself no longer adds any of these.
 */
export const TEST_MASTERS: SeedMasters = {
  receivers: [
    // defaultGoods is what older app versions stored with a shop. The app no longer
    // fills it in (a shop sends different goods every day); EP-03 checks that.
    { shopName: 'ராஜா ஏஜென்சிஸ் (Raja Agencies)', town: 'THANJAVUR', phone: '9000000001', defaultGoods: 'பெட்டி (Carton Box)' },
    { shopName: 'காவேரி ஸ்பேர்ஸ் & ஸ்டீல் (Cauvery Spares & Steel)', town: 'THANJAVUR', phone: '9000000002', defaultGoods: 'இரும்பு & ஸ்டீல் லோடு (Iron & Steel)' },
    { shopName: 'பாலாஜி ஸ்டோர்ஸ் (Balaji Stores)', town: 'VALLAM', phone: '9000000003', defaultGoods: 'அரிசி மூட்டை (Rice Bag)' },
    { shopName: 'வல்லம் ஏஜன்சிஸ் (Vallam Agencies)', town: 'VALLAM', phone: '9000000004', defaultGoods: 'பெட்டி (Carton Box)' },
    { shopName: 'சிவா டிரேடர்ஸ் (Siva Traders)', town: 'SENGIPATTI', phone: '9000000005', defaultGoods: 'அரிசி மூட்டை (Rice Bag)' },
    { shopName: 'செங்கிப்பட்டி ஹார்டுவேர் (Sengipatti Hardware)', town: 'SENGIPATTI', phone: '9000000006', defaultGoods: 'இரும்பு கம்பிகள் / பைப்புகள் (Pipes & Rods)' },
  ],
  goods: [
    { name: 'அரிசி மூட்டை (Rice Bag)', defaultUnit: 'மூட்டை', defaultRate: 30 },
    { name: 'இரும்பு & ஸ்டீல் லோடு (Iron & Steel)', defaultUnit: 'லோடு', defaultRate: 250 },
    { name: 'இரும்பு கம்பிகள் / பைப்புகள் (Pipes & Rods)', defaultUnit: 'கட்டு', defaultRate: 150 },
    { name: 'பெட்டி (Carton Box)', defaultUnit: 'பெட்டி', defaultRate: 40 },
    { name: 'பார்சல் (Parcel)', defaultUnit: 'பார்சல்', defaultRate: 30 },
    { name: 'ஆட்டோ ஸ்பேர்ஸ் (Auto Spares)', defaultUnit: 'பெட்டி', defaultRate: 60 },
    { name: 'மளிகை சாமான்கள் (Grocery Bags)', defaultUnit: 'மூட்டை', defaultRate: 35 },
    { name: 'எலக்ட்ரிகல் பொருட்கள் (Electrical Goods)', defaultUnit: 'பெட்டி', defaultRate: 50 },
    { name: 'கேன் / ஆயில் டின் (Oil Can / Drum)', defaultUnit: 'கேன்', defaultRate: 45 },
  ],
  staff: [
    { name: 'கணேஷ் (அலுவலக உதவியாளர் / Assistant)', role: 'OFFICE_ASSISTANT', phone: '9000000011', defaultWage: 450, notes: 'கவுண்ட்டர் & பார்சல் கவனிப்பு' },
    { name: 'செல்வம் (டிரைவர் / Driver)', role: 'DRIVER', phone: '9000000012', defaultWage: 600, notes: 'திருச்சி-தஞ்சாவூர் வழித்தடம்' },
    { name: 'குமார் & குழு (லோடுமேன் / Loadman)', role: 'LOADMAN', phone: '9000000013', defaultWage: 700, notes: 'திருச்சி லோடிங்/அன்லோடிங்' },
  ],
};

/**
 * Writes shops, goods and staff directly into IndexedDB, each with a fresh uuid unless
 * one is given. With `onlyIfEmpty`, a table that already has rows is left alone.
 * True when anything was written; the app needs a reload to show it.
 */
async function writeMasters(page: Page, masters: SeedMasters, { onlyIfEmpty = false } = {}): Promise<boolean> {
  return page.evaluate(
    ({ masters, onlyIfEmpty }) =>
      new Promise<boolean>((resolve, reject) => {
        const req = indexedDB.open('LorryLedgerDB');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const tables = (['receivers', 'goods', 'staff'] as const).filter((t) => (masters[t]?.length ?? 0) > 0);
          if (tables.length === 0) {
            db.close();
            return resolve(false);
          }
          const tx = db.transaction(tables, 'readwrite');
          let wrote = false;
          for (const table of tables) {
            const store = tx.objectStore(table);
            const add = () => {
              wrote = true;
              for (const row of masters[table]!) store.add({ ...row, uuid: row.uuid ?? crypto.randomUUID() });
            };
            if (!onlyIfEmpty) add();
            else {
              const count = store.count();
              count.onsuccess = () => {
                if (count.result === 0) add();
              };
            }
          }
          tx.oncomplete = () => {
            db.close();
            resolve(wrote);
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
    { masters, onlyIfEmpty },
  );
}

/** Adds shops, goods or staff to the phone (on top of any already there) and reloads. */
export async function seedMasters(page: Page, masters: SeedMasters) {
  await waitForDatabase(page);
  await writeMasters(page, masters);
  await page.reload();
  await waitForAppReady(page);
}

export interface SeedBooking {
  date?: string;
  destination?: 'SENGIPATTI' | 'VALLAM' | 'THANJAVUR';
  receiverShop?: string;
  itemType?: string;
  quantity?: number;
  ratePerUnit?: number;
  amount?: number;
  paymentStatus?: 'PAID' | 'TO_PAY';
  serialNo?: number;
}

/**
 * Writes bookings directly into IndexedDB and reloads, for tests that need many rows
 * (typing 100 bookings through the form would only test the form 100 times).
 */
export async function seedBookings(page: Page, rows: SeedBooking[]) {
  await page.evaluate(async (rows) => {
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open('LorryLedgerDB');
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction('bookings', 'readwrite');
        const store = tx.objectStore('bookings');
        rows.forEach((r, i) =>
          store.add({
            uuid: crypto.randomUUID(),
            date: r.date ?? '2026-10-15',
            serialNo: r.serialNo ?? i + 1,
            destination: r.destination ?? 'THANJAVUR',
            receiverShop: r.receiverShop ?? `Seed Shop ${i + 1}`,
            senderShop: 'Counter Booking',
            itemType: r.itemType ?? 'பார்சல் (Parcel)',
            quantity: r.quantity ?? 1,
            ratePerUnit: r.ratePerUnit ?? 30,
            isLumpSum: false,
            amount: r.amount ?? (r.quantity ?? 1) * (r.ratePerUnit ?? 30),
            paymentStatus: r.paymentStatus ?? 'TO_PAY',
            isCollected: r.paymentStatus === 'PAID',
            createdAt: Date.now() + i,
          }),
        );
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error);
      };
    });
  }, rows);
  await page.reload();
  await expect(page.getByRole('button', { name: /^(Settings|அமைப்புகள்)$/ })).toBeVisible();
}

/** Reads a whole table from the phone's database, to check what was really stored. */
export async function readTable<T = Record<string, unknown>>(page: Page, table: string): Promise<T[]> {
  return page.evaluate(
    (table) =>
      new Promise<T[]>((resolve, reject) => {
        const req = indexedDB.open('LorryLedgerDB');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const all = db.transaction(table).objectStore(table).getAll();
          all.onsuccess = () => {
            resolve(all.result as T[]);
            db.close();
          };
          all.onerror = () => reject(all.error);
        };
      }),
    table,
  );
}

/** "₹1,50,000" → 150000 */
export function rupees(text: string | null): number {
  const clean = (text ?? '').replace(/[^\d−-]/g, '').replace('−', '-');
  return Number(clean);
}

export function escapeRegExp(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
