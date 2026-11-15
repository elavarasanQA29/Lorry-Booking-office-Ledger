import { test as base, expect, type Page } from '@playwright/test';
import { MockSupabase, json, type RecordedCall } from './support/mockSupabase';
import {
  TODAY,
  closeTopSheet,
  confirmDialog,
  createBooking,
  goToTab,
  noteEntry,
  openApp,
  openSettings,
  readTable,
  addExpense,
  toast,
  booking,
} from './support/app';

// API suite: the contract between the app and its Supabase cloud backup (PostgREST).
// The app runs against http://supabase.mock and every request is caught and answered here.
// Test case details: test-cases/02-api-test-cases.md

// The app with a backup opens only when signed in, so every test starts on a phone where
// the office has signed in already: a Supabase session (its key is named after the
// project, "supabase" for http://supabase.mock) and the app's note of the account
const ACCESS_TOKEN = 'playwright-access-token';
async function signIn(page: Page) {
  await page.addInitScript((token) => {
    const user = { id: '00000000-0000-4000-8000-000000000001', email: 'office@example.com', aud: 'authenticated', role: 'authenticated' };
    localStorage.setItem(
      'sb-supabase-auth-token',
      JSON.stringify({ access_token: token, refresh_token: 'playwright-refresh-token', token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, user }),
    );
    localStorage.setItem('ledger-account', JSON.stringify({ id: user.id, email: user.email }));
  }, ACCESS_TOKEN);
}

const test = base.extend<{ cloud: MockSupabase }>({
  cloud: async ({ page }, use) => {
    const cloud = new MockSupabase();
    await cloud.install(page);
    await signIn(page);
    await use(cloud);
  },
});

const KEY = 'sb_publishable_playwright_test_key';
const TABLES = ['bookings', 'expenses', 'receivers', 'goods', 'staff'] as const;

async function backupStatus(page: Page) {
  const sheet = await openSettings(page);
  return sheet.locator('section').filter({ hasText: 'Cloud backup' }).getByRole('status');
}

/** Waits until Settings shows the backup as "On": the sync has finished without an error. */
async function waitForSync(page: Page, timeout?: number) {
  await expect(await backupStatus(page)).toHaveText('On', { timeout });
  await closeTopSheet(page);
}

/**
 * Opens the app with the test's masters on the phone, then waits for the first sync.
 * The cloud stays unreachable (and unrecorded) until the masters are written, so the
 * recorded calls are exactly one start-up sync of that phone.
 */
async function openSynced(
  page: Page,
  cloud: MockSupabase,
  { syncTimeout, ...options }: Parameters<typeof openApp>[1] & { syncTimeout?: number } = {},
) {
  cloud.offline = true;
  await openApp(page, {
    ...options,
    beforeReload: () => {
      cloud.offline = false;
    },
  });
  await waitForSync(page, syncTimeout);
}

/** Runs one more full sync, the way coming back online does, and waits for it to finish. */
async function syncAgain(page: Page, cloud: MockSupabase) {
  const from = cloud.calls.length;
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  // The status says "Syncing…" from the first request to the last, so once the pull has
  // reached the staff table, "On" means this sync is done
  await expect.poll(() => cloud.calls.slice(from).some((c) => c.method === 'GET' && c.table === 'staff')).toBe(true);
  await waitForSync(page);
  return cloud.calls.slice(from);
}

function firstPage(call: RecordedCall) {
  return call.method === 'GET' && (call.query.get('offset') ?? '0') === '0';
}

test.describe('API – cloud backup sync @api', () => {
  test('API-01 on start-up the app pulls every table, then pushes what is on the phone', async ({ page, cloud }) => {
    await openSynced(page, cloud);

    const gets = cloud.calls.filter((c) => c.method === 'GET');
    for (const table of TABLES) {
      const call = gets.find((c) => c.table === table);
      expect(call, `GET /rest/v1/${table}`).toBeTruthy();
      expect(call!.query.get('select')).toBe('*');
    }
    // Pull comes before push, so a new phone takes what is already in the backup
    const firstPush = cloud.calls.findIndex((c) => c.method === 'POST');
    const lastPull = cloud.calls.map((c) => c.method).lastIndexOf('GET');
    expect(lastPull).toBeLessThan(firstPush);

    // The test's masters (6 shops, 9 goods, 3 staff) go up once each, with their own uuid
    const receivers = cloud.upsertedRows('receivers');
    expect(receivers).toHaveLength(6);
    expect(new Set(receivers.map((r) => r.uuid)).size).toBe(6);
    expect(cloud.upsertedRows('goods')).toHaveLength(9);
    expect(cloud.upsertedRows('staff')).toHaveLength(3);
  });

  test('API-02 every request carries the publishable key and the signed-in session, and upserts on uuid', async ({ page, cloud }) => {
    await openSynced(page, cloud);

    for (const call of cloud.calls) {
      expect(call.headers['apikey'], `${call.method} ${call.table}`).toBe(KEY);
      // The account's session, so the backup's rules give it its own rows only
      expect(call.headers['authorization']).toBe(`Bearer ${ACCESS_TOKEN}`);
    }
    for (const call of cloud.calls.filter((c) => c.method === 'POST')) {
      expect(call.query.get('on_conflict')).toBe('uuid');
      expect(call.headers['prefer']).toContain('resolution=merge-duplicates');
    }
  });

  test('API-03 rows already in the cloud appear on the phone', async ({ page, cloud }) => {
    cloud.cloud.bookings.push({
      uuid: 'cloud-booking-1',
      date: TODAY,
      serial_no: 1,
      destination: 'VALLAM',
      receiver_shop: 'Cloud Traders',
      sender_shop: null,
      item_type: 'Parcel',
      quantity: 4,
      rate_per_unit: 25,
      is_lump_sum: false,
      amount: 100,
      payment_status: 'TO_PAY',
      is_collected: false,
      notes: null,
      created_at: '2026-10-15T05:00:00.000Z',
    });
    cloud.cloud.receivers.push({ uuid: 'cloud-shop-1', shop_name: 'Cloud Hardware', town: 'VALLAM', default_rate: 70 });

    // A new phone, nothing typed in yet
    await openSynced(page, cloud, { masters: null });

    await goToTab(page, 'Note');
    await expect(noteEntry(page, 'Cloud Traders')).toContainText('₹100');
    await expect(noteEntry(page, 'Cloud Traders')).toContainText('Vallam');

    const stored = await readTable<Record<string, unknown>>(page, 'bookings');
    expect(stored[0]).toMatchObject({ uuid: 'cloud-booking-1', serialNo: 1, receiverShop: 'Cloud Traders', ratePerUnit: 25 });
    expect(typeof stored[0].createdAt).toBe('number');

    // No sample shops: the phone lists the cloud's shop, plus the shop named on the cloud's
    // booking, which each phone adds to the masters once after its first sync
    await expect
      .poll(async () => (await readTable<{ shopName: string }>(page, 'receivers')).map((s) => s.shopName).sort())
      .toEqual(['Cloud Hardware', 'Cloud Traders']);
  });

  test('API-04 saving a booking upserts it in snake_case without the local id', async ({ page, cloud }) => {
    await openSynced(page, cloud);

    await createBooking(page, { receiver: 'Raja Agencies', sender: 'Kaveri Auto', goods: 'Carton Box', qty: 3, payment: 'Paid' });

    await expect.poll(() => cloud.upsertedRows('bookings').length).toBe(1);
    const row = cloud.upsertedRows('bookings')[0];
    expect(row).toMatchObject({
      date: TODAY,
      serial_no: 1,
      destination: 'THANJAVUR',
      receiver_shop: 'ராஜா ஏஜென்சிஸ் (Raja Agencies)',
      sender_shop: 'Kaveri Auto',
      quantity: 3,
      rate_per_unit: 40,
      is_lump_sum: false,
      amount: 120,
      payment_status: 'PAID',
      is_collected: true,
    });
    expect(row.uuid).toMatch(/^[0-9a-f-]{36}$/);
    expect(row).not.toHaveProperty('id');
    expect(row).not.toHaveProperty('receiverShop');
    expect(new Date(row.created_at as string).toISOString()).toBe(row.created_at);
  });

  test('API-05 ticking paid and editing re-send the same row (same uuid)', async ({ page, cloud }) => {
    await openSynced(page, cloud);
    await createBooking(page, { receiver: 'Raja Agencies', goods: 'Carton Box', qty: 2 });
    await expect.poll(() => cloud.upsertedRows('bookings').length).toBe(1);
    const uuid = cloud.upsertedRows('bookings')[0].uuid;

    await goToTab(page, 'Note');
    await noteEntry(page, 'Raja Agencies').getByRole('button', { name: 'Mark Paid' }).click();
    await expect.poll(() => cloud.upsertedRows('bookings').length).toBe(2);
    expect(cloud.upsertedRows('bookings')[1]).toMatchObject({ uuid, payment_status: 'PAID', is_collected: true });

    await noteEntry(page, 'Raja Agencies').getByRole('button', { name: 'Edit' }).click();
    const edit = page.getByRole('dialog', { name: 'Edit Booking Entry' });
    await edit.locator('#booking-qty').fill('6');
    await edit.getByRole('button', { name: 'Save Changes' }).click();
    await expect.poll(() => cloud.upsertedRows('bookings').length).toBe(3);
    expect(cloud.upsertedRows('bookings')[2]).toMatchObject({ uuid, quantity: 6, amount: 240 });
    expect(cloud.cloud.bookings).toHaveLength(1);
  });

  test('API-06 deleting a booking deletes it by uuid, and Undo puts it back', async ({ page, cloud }) => {
    await openSynced(page, cloud);
    await createBooking(page, { receiver: 'Raja Agencies', qty: 1 });
    await expect.poll(() => cloud.cloud.bookings.length).toBe(1);
    const uuid = cloud.cloud.bookings[0].uuid as string;

    await goToTab(page, 'Note');
    await noteEntry(page, 'Raja Agencies').getByRole('button', { name: 'Delete' }).click();
    await confirmDialog(page, /delete this entry/).getByRole('button', { name: 'Delete' }).click();

    await expect.poll(() => cloud.writes('bookings', 'DELETE').length).toBe(1);
    expect(cloud.writes('bookings', 'DELETE')[0].query.get('uuid')).toBe(`eq.${uuid}`);
    expect(cloud.cloud.bookings).toHaveLength(0);

    await page.getByRole('button', { name: 'Undo' }).click();
    await expect.poll(() => cloud.cloud.bookings.length).toBe(1);
    expect(cloud.cloud.bookings[0].uuid).toBe(uuid);
  });

  test('API-07 expenses are pushed and deleted with their category and amount', async ({ page, cloud }) => {
    await openSynced(page, cloud);
    await goToTab(page, 'Accounts');

    await addExpense(page, 'Diesel', 900, 'HP bunk');
    await expect.poll(() => cloud.upsertedRows('expenses').length).toBe(1);
    expect(cloud.upsertedRows('expenses')[0]).toMatchObject({ date: TODAY, category: 'DIESEL', amount: 900, notes: 'HP bunk' });

    await page.getByRole('listitem').filter({ hasText: 'HP bunk' }).getByRole('button', { name: 'Delete' }).click();
    await confirmDialog(page, 'Delete this expense?').getByRole('button', { name: 'Delete' }).click();
    await expect.poll(() => cloud.writes('expenses', 'DELETE').length).toBe(1);
    expect(cloud.cloud.expenses).toHaveLength(0);
  });

  test('API-08 new masters are pushed with their cloud column names', async ({ page, cloud }) => {
    await openSynced(page, cloud);
    const before = cloud.upsertedRows('receivers').length;
    await goToTab(page, 'Masters');

    await page.getByRole('button', { name: 'Add Receiver Shop' }).click();
    const sheet = page.getByRole('dialog', { name: 'Add Receiver Shop' });
    await sheet.locator('#master-shop-name').fill('API Stores');
    await sheet.getByRole('radio', { name: 'Sengipatti' }).click();
    await sheet.locator('#master-shop-phone').fill('9876543210');
    await sheet.getByRole('button', { name: 'Save to Masters' }).click();

    await expect.poll(() => cloud.upsertedRows('receivers').length).toBe(before + 1);
    const shop = cloud.upsertedRows('receivers').at(-1);
    expect(shop).toMatchObject({
      shop_name: 'API Stores',
      town: 'SENGIPATTI',
      phone: '9876543210',
      default_goods: null,
    });
    // A shop has no rate of its own any more
    expect(shop).not.toHaveProperty('default_rate');

    await page.getByRole('radio', { name: 'Staff' }).click();
    await page.getByRole('button', { name: 'Add Staff Member' }).click();
    const staff = page.getByRole('dialog', { name: 'Add Staff Member' });
    await staff.locator('#staff-name').fill('Murugan');
    await staff.getByRole('radio', { name: 'Driver' }).click();
    await staff.locator('#staff-wage').fill('650');
    await staff.getByRole('button', { name: 'Save to Masters' }).click();
    await expect.poll(() => cloud.upsertedRows('staff').some((s) => s.name === 'Murugan')).toBe(true);
    expect(cloud.upsertedRows('staff').find((s) => s.name === 'Murugan')).toMatchObject({ role: 'DRIVER', default_wage: 650 });
  });

  test('API-09 a server error shows "Could not sync", and Try again recovers', async ({ page, cloud }) => {
    await openSynced(page, cloud);
    cloud.override((call, route) =>
      call.method === 'POST' && call.table === 'bookings'
        ? json(route, 500, { message: 'upstream timeout' }).then(() => true)
        : false,
    );

    await createBooking(page, { receiver: 'Raja Agencies', qty: 1 });
    // The booking is safe on the phone even though the cloud refused it
    expect(await readTable(page, 'bookings')).toHaveLength(1);

    const status = await backupStatus(page);
    await expect(status).toHaveText('Could not sync');

    cloud.clearOverrides();
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(status).toHaveText('On');
    expect(cloud.cloud.bookings).toHaveLength(1);
  });

  test('API-10 a delete refused by row-level security is not shown as a failure', async ({ page, cloud }) => {
    // BUG-06 (fixed): a refused delete stays queued but no longer stops the syncs after it
    await openSynced(page, cloud);
    await goToTab(page, 'Accounts');
    await addExpense(page, 'Toll / Other', 50, 'Toll');
    cloud.override((call, route) =>
      call.method === 'DELETE'
        ? json(route, 403, { code: '42501', message: 'new row violates row-level security policy' }).then(() => true)
        : false,
    );

    await page.getByRole('listitem').filter({ hasText: 'Toll' }).getByRole('button', { name: 'Delete' }).click();
    await confirmDialog(page, 'Delete this expense?').getByRole('button', { name: 'Delete' }).click();

    await expect(toast(page, 'Expense deleted')).toBeVisible();
    expect(await readTable(page, 'expenses')).toHaveLength(0);
    await expect(await backupStatus(page)).toHaveText('On');
    await closeTopSheet(page);

    // And the syncs after it still bring in what other phones saved
    cloud.cloud.receivers.push({ uuid: 'other-phone-shop', shop_name: 'Other Phone Stores', town: 'VALLAM' });
    await syncAgain(page, cloud);
    expect((await readTable<{ uuid: string }>(page, 'receivers')).map((r) => r.uuid)).toContain('other-phone-shop');
  });

  test('API-11 a backup table with a required "synced" column is retried with synced=1', async ({ page, cloud }) => {
    let refused = 0;
    cloud.override((call, route) => {
      const rows = (Array.isArray(call.body) ? call.body : [call.body]) as Record<string, unknown>[];
      if (call.method !== 'POST' || rows.every((r) => r.synced === 1)) return false;
      refused++;
      return json(route, 400, { code: '23502', message: 'null value in column "synced" violates not-null constraint' }).then(() => true);
    });

    await openSynced(page, cloud);

    expect(refused).toBeGreaterThan(0);
    expect(cloud.upsertedRows('staff').filter((r) => r.synced === 1)).toHaveLength(3);
  });

  test('API-12 the same shop uploaded twice (by two phones) is collapsed and the copy deleted from the cloud', async ({ page, cloud }) => {
    const raja = { shop_name: 'ராஜா ஏஜென்சிஸ் (Raja Agencies)', town: 'THANJAVUR', phone: '9000000001', default_goods: 'பெட்டி', default_rate: 40 };
    cloud.cloud.receivers.push(
      { uuid: 'a1d2c3b4-0000-4000-8000-0000000000aa', ...raja },
      { uuid: 'f1d2c3b4-0000-4000-8000-0000000000aa', ...raja },
    );

    await openSynced(page, cloud, { masters: null });

    // The copy with the lower uuid is the one every phone keeps
    await expect.poll(() => cloud.writes('receivers', 'DELETE').length).toBe(1);
    expect(cloud.writes('receivers', 'DELETE')[0].query.get('uuid')).toBe('eq.f1d2c3b4-0000-4000-8000-0000000000aa');
    const shops = await readTable<{ uuid: string }>(page, 'receivers');
    expect(shops.map((s) => s.uuid)).toEqual(['a1d2c3b4-0000-4000-8000-0000000000aa']);
    expect(cloud.cloud.receivers.map((r) => r.uuid)).toEqual(['a1d2c3b4-0000-4000-8000-0000000000aa']);
  });

  test('API-13 coming back online starts a fresh sync', async ({ page, cloud }) => {
    await openSynced(page, cloud);

    const calls = await syncAgain(page, cloud);

    // Every table is read again from its first page
    for (const table of TABLES) expect(calls.some((c) => c.table === table && firstPage(c)), table).toBe(true);
  });

  test('API-14 a booking typed while the cloud is down saves on the phone and goes up at the next sync', async ({ page, cloud }) => {
    await openSynced(page, cloud);
    cloud.offline = true;

    await createBooking(page, { receiver: 'Raja Agencies', goods: 'Carton Box', qty: 2, payment: 'Paid' });

    await expect(booking.receiverField(page)).toContainText('Choose the shop');
    const rows = await readTable<{ uuid: string; amount: number }>(page, 'bookings');
    expect(rows.map((r) => r.amount)).toEqual([80]);

    // Never in the cloud, so it is new here, not deleted on another phone: it is uploaded
    cloud.offline = false;
    await syncAgain(page, cloud);
    expect(cloud.cloud.bookings.map((b) => b.uuid)).toEqual([rows[0].uuid]);
    expect(await readTable(page, 'bookings')).toHaveLength(1);
  });

  test('API-15 a new phone with an empty cloud starts empty and uploads nothing', async ({ page, cloud }) => {
    await openSynced(page, cloud, { masters: null });

    expect(cloud.calls.filter((c) => c.method !== 'GET')).toEqual([]);
    for (const table of ['receivers', 'goods', 'staff', 'bookings', 'expenses'])
      expect(await readTable(page, table), table).toEqual([]);
    for (const table of TABLES) expect(cloud.cloud[table], table).toEqual([]);
  });

  test('API-16 more than 1000 rows in the cloud are read a page at a time and all kept', async ({ page, cloud }) => {
    const count = 1001;
    for (let i = 0; i < count; i++) {
      const n = String(i).padStart(4, '0');
      cloud.cloud.goods.push({ uuid: `00000000-0000-4000-8000-00000000${n}`, name: `Goods ${n}`, default_unit: null, default_rate: 10 });
    }

    // Storing a thousand rows on the phone takes a few seconds
    test.slow();
    await openSynced(page, cloud, { masters: null, syncTimeout: 45_000 });

    const pages = cloud.calls.filter((c) => c.method === 'GET' && c.table === 'goods');
    expect(pages.map((c) => c.query.get('offset'))).toEqual(['0', '1000', '2000']);
    expect(pages.every((c) => c.query.get('limit') === '1000' && c.query.get('order') === 'uuid.asc')).toBe(true);
    // The rows on the second page are not mistaken for rows deleted elsewhere
    expect(await readTable(page, 'goods')).toHaveLength(count);
    expect(cloud.cloud.goods).toHaveLength(count);
    expect(cloud.writes('goods', 'DELETE')).toEqual([]);
  });

  test('API-17 a booking deleted while offline stays deleted after the next sync', async ({ page, cloud }) => {
    await openSynced(page, cloud);
    await createBooking(page, { receiver: 'Raja Agencies', qty: 1 });
    await expect.poll(() => cloud.cloud.bookings.length).toBe(1);
    const uuid = cloud.cloud.bookings[0].uuid as string;

    cloud.offline = true;
    await goToTab(page, 'Note');
    await noteEntry(page, 'Raja Agencies').getByRole('button', { name: 'Delete' }).click();
    await confirmDialog(page, /delete this entry/).getByRole('button', { name: 'Delete' }).click();
    await expect(noteEntry(page, 'Raja Agencies')).toHaveCount(0);

    // The delete waits on the phone; the cloud still has the booking
    await expect.poll(async () => (await readTable<{ uuid: string }>(page, 'deletions')).map((d) => d.uuid)).toEqual([uuid]);
    expect(cloud.cloud.bookings).toHaveLength(1);

    cloud.offline = false;
    const calls = await syncAgain(page, cloud);

    // The delete goes up first, so the pull that follows cannot bring the booking back
    const del = calls.findIndex((c) => c.method === 'DELETE' && c.table === 'bookings');
    expect(del).toBeGreaterThanOrEqual(0);
    expect(calls[del].query.get('uuid')).toBe(`eq.${uuid}`);
    expect(del).toBeLessThan(calls.findIndex((c) => c.method === 'GET'));
    expect(cloud.cloud.bookings).toHaveLength(0);
    expect(await readTable(page, 'bookings')).toHaveLength(0);
    expect(await readTable(page, 'deletions')).toHaveLength(0);
    await expect(noteEntry(page, 'Raja Agencies')).toHaveCount(0);

    // And it stays gone on the sync after that
    await syncAgain(page, cloud);
    expect(await readTable(page, 'bookings')).toHaveLength(0);
    expect(cloud.cloud.bookings).toHaveLength(0);
  });

  test('API-18 a shop deleted on another phone is removed here and not uploaded again', async ({ page, cloud }) => {
    await openSynced(page, cloud);
    const at = cloud.cloud.receivers.findIndex((r) => String(r.shop_name).includes('Raja Agencies'));
    const uuid = cloud.cloud.receivers[at].uuid as string;

    // Another phone deletes Raja Agencies: it is gone from the cloud
    cloud.cloud.receivers.splice(at, 1);
    const pushedBefore = cloud.upsertedRows('receivers').length;
    await syncAgain(page, cloud);

    const shops = await readTable<{ uuid: string }>(page, 'receivers');
    expect(shops).toHaveLength(5);
    expect(shops.map((s) => s.uuid)).not.toContain(uuid);
    expect(cloud.upsertedRows('receivers').slice(pushedBefore).map((r) => r.uuid)).not.toContain(uuid);
    expect(cloud.cloud.receivers.map((r) => r.uuid)).not.toContain(uuid);
    // The other phone already deleted it from the cloud, there is nothing left to delete
    expect(cloud.writes('receivers', 'DELETE')).toEqual([]);
  });

  test('API-19 Undo before the delete reached the cloud keeps the booking', async ({ page, cloud }) => {
    await openSynced(page, cloud);
    await createBooking(page, { receiver: 'Raja Agencies', qty: 1 });
    await expect.poll(() => cloud.cloud.bookings.length).toBe(1);
    const uuid = cloud.cloud.bookings[0].uuid as string;

    cloud.offline = true;
    await goToTab(page, 'Note');
    await noteEntry(page, 'Raja Agencies').getByRole('button', { name: 'Delete' }).click();
    await confirmDialog(page, /delete this entry/).getByRole('button', { name: 'Delete' }).click();
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(noteEntry(page, 'Raja Agencies')).toBeVisible();

    cloud.offline = false;
    await syncAgain(page, cloud);

    expect(cloud.writes('bookings', 'DELETE')).toEqual([]);
    expect(cloud.cloud.bookings.map((b) => b.uuid)).toEqual([uuid]);
    expect((await readTable<{ uuid: string }>(page, 'bookings')).map((b) => b.uuid)).toEqual([uuid]);
    expect(await readTable(page, 'deletions')).toHaveLength(0);
    await expect(noteEntry(page, 'Raja Agencies')).toBeVisible();
  });
});
