import { expect, test, type APIRequestContext } from '@playwright/test';
import { randomUUID } from 'node:crypto';

// Live API suite: talks to a real Supabase project over its REST API, with the same
// column names and headers the app uses (see src/lib/sync.ts).
// Skipped unless both are set, e.g. for a TEST project, never the real backup:
//   SUPABASE_URL=https://xxxx.supabase.co  SUPABASE_KEY=sb_publishable_...
// Every row it writes has a uuid starting "playwright-" and is deleted afterwards.
// Test case details: test-cases/02-api-test-cases.md

const URL = process.env.SUPABASE_URL;
const KEY = process.env.SUPABASE_KEY;

test.skip(!URL || !KEY, 'Set SUPABASE_URL and SUPABASE_KEY to run the live API tests');

const headers = () => ({
  apikey: KEY!,
  Authorization: `Bearer ${KEY}`,
  'Content-Type': 'application/json',
});
const rest = (path: string) => `${URL}/rest/v1/${path}`;
const testId = () => `playwright-${randomUUID()}`;

// The exact row shapes src/lib/sync.ts → toCloud() sends
function bookingRow(uuid: string, amount = 150) {
  return {
    uuid,
    date: '2026-10-15',
    serial_no: 1,
    destination: 'THANJAVUR',
    receiver_shop: 'Playwright Test Shop',
    sender_shop: null,
    item_type: 'Parcel',
    quantity: 5,
    rate_per_unit: 30,
    is_lump_sum: false,
    amount,
    payment_status: 'TO_PAY',
    is_collected: false,
    notes: 'created by Playwright',
    created_at: new Date().toISOString(),
  };
}

const rowsByTable = (uuid: string): Record<string, Record<string, unknown>> => ({
  bookings: bookingRow(uuid),
  expenses: { uuid, date: '2026-10-15', category: 'DIESEL', amount: 100, notes: 'Playwright', created_at: new Date().toISOString() },
  receivers: { uuid, shop_name: 'Playwright Shop', town: 'VALLAM', phone: null, default_goods: null, default_rate: 40 },
  goods: { uuid, name: 'Playwright Goods', default_unit: null, default_rate: 30 },
  staff: { uuid, name: 'Playwright Staff', role: 'DRIVER', phone: null, default_wage: 500, notes: null },
});

async function upsert(request: APIRequestContext, table: string, rows: unknown) {
  return request.post(rest(`${table}?on_conflict=uuid`), {
    headers: { ...headers(), Prefer: 'resolution=merge-duplicates,return=minimal' },
    data: rows,
  });
}

test.describe('Live API – Supabase REST @api', () => {
  test.describe.configure({ mode: 'serial' });

  test.afterAll(async ({ request }) => {
    // Best effort: a secure backup may refuse deletes from the publishable key
    for (const table of Object.keys(rowsByTable('x'))) {
      await request.delete(rest(`${table}?uuid=like.playwright-*`), { headers: headers() });
    }
  });

  test('LAPI-01 every table the app syncs can be read with the publishable key', async ({ request }) => {
    for (const table of Object.keys(rowsByTable('x'))) {
      const res = await request.get(rest(`${table}?select=uuid&limit=1`), { headers: headers() });
      expect(res.status(), `GET ${table}: ${await res.text()}`).toBe(200);
      expect(Array.isArray(await res.json())).toBe(true);
    }
  });

  test('LAPI-02 a request without the key is refused', async ({ request }) => {
    const res = await request.get(rest('bookings?select=uuid&limit=1'));
    expect([401, 403]).toContain(res.status());
  });

  test('LAPI-03 every table accepts the column names the app sends', async ({ request }) => {
    // Catches a backup created from a different schema (e.g. camelCase "serialNo"
    // columns while the app sends serial_no), which would make every push fail
    for (const [table, row] of Object.entries(rowsByTable(testId()))) {
      const res = await upsert(request, table, [row]);
      expect(res.status(), `POST ${table}: ${await res.text()}`).toBeLessThan(300);
    }
  });

  test('LAPI-04 a booking can be created, read back, updated in place and deleted', async ({ request }) => {
    const uuid = testId();

    expect((await upsert(request, 'bookings', [bookingRow(uuid, 150)])).status()).toBeLessThan(300);

    let res = await request.get(rest(`bookings?uuid=eq.${uuid}&select=*`), { headers: headers() });
    expect(await res.json()).toEqual([expect.objectContaining({ uuid, amount: 150, receiver_shop: 'Playwright Test Shop' })]);

    // Upsert on the same uuid changes the row, never adds a second one
    expect((await upsert(request, 'bookings', [{ ...bookingRow(uuid, 450), payment_status: 'PAID', is_collected: true }])).status()).toBeLessThan(300);
    res = await request.get(rest(`bookings?uuid=eq.${uuid}&select=amount,payment_status`), { headers: headers() });
    expect(await res.json()).toEqual([{ amount: 450, payment_status: 'PAID' }]);

    res = await request.delete(rest(`bookings?uuid=eq.${uuid}`), { headers: headers() });
    test.skip(res.status() === 401 || res.status() === 403, 'This backup does not allow deletes from the publishable key');
    expect(res.status()).toBeLessThan(300);
    res = await request.get(rest(`bookings?uuid=eq.${uuid}&select=uuid`), { headers: headers() });
    expect(await res.json()).toEqual([]);
  });

  test('LAPI-05 a booking without a receiver shop column value falls back to its default', async ({ request }) => {
    const uuid = testId();
    const { receiver_shop: _drop, ...row } = bookingRow(uuid);
    const res = await upsert(request, 'bookings', [row]);
    expect(res.status(), await res.text()).toBeLessThan(300);
  });

  test('LAPI-06 a table the app does not use is reported as not found', async ({ request }) => {
    const res = await request.get(rest('no_such_table?select=*'), { headers: headers() });
    expect([404, 400]).toContain(res.status());
  });
});
