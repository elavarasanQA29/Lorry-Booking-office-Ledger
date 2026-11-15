# 02 · API Test Cases

The app has no server of its own. Everything is saved on the phone (IndexedDB) first, and,
when `VITE_SUPABASE_URL` and a key are set at build time, copied to a **Supabase** cloud
backup through its REST API (PostgREST). The "API" under test is therefore that contract:

| What the app does | Request |
|---|---|
| Pull a table on start-up, on reconnect and every 60 s | `GET /rest/v1/{table}?select=*&order=uuid.asc&offset={n}&limit=1000`, a page at a time until a page comes back empty |
| Push one row after a save / edit / tick | `POST /rest/v1/{table}?on_conflict=uuid` with `Prefer: resolution=merge-duplicates` |
| Delete one row | `DELETE /rest/v1/{table}?uuid=eq.{uuid}`; a delete that cannot reach the cloud waits on the phone (`deletions` table) and is sent first at the next sync |
| Headers on every call | `apikey: <key>` and `Authorization: Bearer <key>` |

Tables: `bookings`, `expenses`, `receivers`, `goods`, `staff`. Columns are sent in **snake_case**
(`serial_no`, `receiver_shop`, `payment_status` …); the local `id` is never sent; `uuid` is the key.

The app adds no sample data: a new phone starts empty. Each test writes the masters it needs
into the phone database first (6 shops, 9 goods, 3 staff unless it says "new phone"), and the
mocked cloud stays unreachable until then, so the recorded calls are one clean start-up sync.

There are two suites:

- **API-xx – contract tests (always run).** [`tests/api-sync.spec.ts`](../tests/api-sync.spec.ts).
  A second copy of the app is started with `VITE_SUPABASE_URL=http://supabase.mock`, and every
  request to it is caught by Playwright ([`support/mockSupabase.ts`](../tests/support/mockSupabase.ts)),
  recorded and answered. Nothing leaves the computer.
- **LAPI-xx – live tests (opt-in).** [`tests/api-live.spec.ts`](../tests/api-live.spec.ts).
  Calls a real Supabase project with Playwright's `request`. Skipped unless `SUPABASE_URL` and
  `SUPABASE_KEY` are set. Use a **test project**, not the real backup. Rows it writes start
  with `playwright-` and are deleted afterwards.

## Contract tests (mocked Supabase)

| ID | Title | Setup / steps | Expected result | Priority |
|---|---|---|---|---|
| API-01 | Start-up pull, then push | Empty cloud; phone has the test masters. Open the app | `GET ?select=*` for all 5 tables; every GET happens before the first POST; the 6 receivers (6 different uuids), 9 goods, 3 staff are pushed | P1 |
| API-02 | Auth headers and upsert key | Open the app | Every call has `apikey` = the key and `Authorization: Bearer` = the signed-in session's token; every POST has `on_conflict=uuid` and `Prefer: resolution=merge-duplicates` | P1 |
| API-03 | Cloud rows reach the phone | New phone. Cloud has 1 booking (Cloud Traders, ₹100, Vallam) and 1 shop | Note shows "Cloud Traders ₹100 Vallam"; stored camelCase locally (`serialNo`, `receiverShop`, numeric `createdAt`); the phone lists the cloud's one shop plus "Cloud Traders" from the cloud's booking (added to the masters once after the first sync), and no sample shops | P1 |
| API-04 | New booking payload | Book Raja Agencies × 3, sender "Kaveri Auto", Paid | One POST to `bookings` with `serial_no 1, destination THANJAVUR, receiver_shop "ராஜா ஏஜென்சிஸ் (Raja Agencies)", rate_per_unit 40, amount 120, payment_status PAID, is_collected true`; `uuid` is a UUID; no `id`, no camelCase keys; `created_at` is ISO-8601 | P1 |
| API-05 | Tick paid and edit re-use the uuid | Book, then Mark Paid, then Edit qty → 6 | 2nd POST: same uuid, `PAID`, `is_collected true`; 3rd POST: same uuid, `quantity 6, amount 240`; cloud still has one row | P1 |
| API-06 | Delete and Undo | Book, delete it, tap Undo | `DELETE ?uuid=eq.<same uuid>`; Undo POSTs the row back with the same uuid | P1 |
| API-07 | Expense push and delete | Add Diesel ₹900 "HP bunk", then delete it | POST `expenses` with `category DIESEL, amount 900, notes "HP bunk", date 2026-10-15`; then DELETE by uuid | P1 |
| API-08 | Masters payload | Add shop "API Stores" (Sengipatti, 9876543210); add staff "Murugan" (Driver, ₹650) | `receivers` row: `shop_name, town SENGIPATTI, phone, default_goods null`, no `default_rate` (a shop has no rate); `staff` row: `role DRIVER, default_wage 650` | P2 |
| API-09 | Server error is shown, retry recovers | Bookings POST answers **500** | Booking still saved on the phone; Settings → Cloud backup "Could not sync" + "Try again"; after the server recovers, Try again → "On" and the booking is in the cloud | P1 |
| API-10 | Delete blocked by row-level security | DELETE answers **403** `code 42501` | Local delete happens, toast "Expense deleted", backup status stays "On" (not an error), and later syncs still bring in other phones’ rows. (BUG-06, fixed) | P2 |
| API-11 | Old backup with required `synced` column | POSTs without `synced` answer **400** "null value in column synced" | App retries the same rows with `synced: 1`; status "On" | P3 |
| API-12 | The same shop uploaded by two phones | New phone. Cloud has Raja Agencies twice (two uuids, same fields) | The copy with the higher uuid is deleted from the cloud (`DELETE ?uuid=eq.f1d2…`); phone and cloud keep the `a1d2…` copy | P2 |
| API-13 | Reconnect triggers a sync | Fire the browser `online` event | Every table is read again from its first page (`offset=0`) | P2 |
| API-14 | Cloud unreachable | Every cloud request fails (network down); then the cloud comes back | Booking still saves on the phone and the form resets for the next parcel; at the next sync it is uploaded (never in the cloud, so not taken for a row deleted elsewhere) | P1 |
| API-15 | New phone, empty cloud | No masters on the phone, nothing in the cloud | No POST or DELETE at all; shops, goods, staff, bookings and expenses stay empty on the phone and in the cloud (no sample data) | P1 |
| API-16 | More than 1000 rows in the cloud | New phone. Cloud has 1001 goods types | Goods read with `offset` 0, 1000, 2000 (`limit=1000`, `order=uuid.asc`); all 1001 kept on the phone and in the cloud; nothing deleted | P1 |
| API-17 | Delete made offline stays deleted | Book Raja (reaches the cloud). Cloud goes down; delete it. Cloud comes back; sync twice | While down, the delete waits in `deletions` and the cloud still has the row. At the sync the `DELETE ?uuid=eq.<uuid>` comes before any GET; afterwards phone, cloud and `deletions` are empty, and stay so on the next sync | P1 |
| API-18 | Row deleted on another phone | Phone has the test masters, all in the cloud. Raja Agencies is removed from the cloud; sync | Removed from this phone (5 shops left), not uploaded again, no DELETE sent | P1 |
| API-19 | Undo before the delete reached the cloud | Book Raja (in the cloud). Cloud goes down; delete it, tap Undo. Cloud comes back; sync | No DELETE is ever sent; the booking stays on the phone and in the cloud with the same uuid; `deletions` is empty | P1 |

## Live tests (real Supabase, opt-in)

| ID | Title | Expected result |
|---|---|---|
| LAPI-01 | Every table readable with the publishable key | `GET {table}?select=uuid&limit=1` → 200 and a JSON array, for all 5 tables |
| LAPI-02 | No key → refused | 401 or 403 |
| LAPI-03 | Each table accepts the app's column names | Upserting the exact row shape from `sync.ts` succeeds (< 300) for all 5 tables |
| LAPI-04 | Create → read → update in place → delete | Same uuid upserted twice leaves one row with the new values; delete leaves none (skipped if the backup forbids deletes) |
| LAPI-05 | Missing optional column uses the default | Booking without `receiver_shop` is accepted |
| LAPI-06 | Unknown table | 404 (or 400) |

## Finding from the delete tests (2.2.0)

**BUG-06 · A delete the cloud refuses blocks every later sync.** *Fixed 9 Nov 2026: when the backup
refuses a delete (`42501`, 401 or 403), `flushDeletes` leaves it queued and carries on, so the pull
and push still run, the pull keeps skipping the deleted row, and the delete is tried again at the
next sync. A network failure still stops the sync and keeps the delete queued.*
API-10 makes the cloud answer
`DELETE` with **403** (`42501`, the backup does not allow deletes). Since 2.2.0 the delete stays
in the phone’s `deletions` table and `flushDeletes` throws on it; it runs first in every sync, so
each sync stops there before pulling. The phone shows "Could not sync" and stops receiving other
phones’ rows until the backup allows the delete. Before 2.2.0 a refused delete was ignored.
API-10 was marked `test.fail()` until this was fixed; it now runs as a normal test.

## Finding from reading the API contract

**BUG-05 · `supabase/schema.sql` and `src/lib/sync.ts` disagree on column names.** *Fixed 15 Oct 2026: `schema.sql` now creates the snake_case columns `sync.ts` sends, with `created_at` as `timestamptz`.*
`schema.sql` creates quoted camelCase columns (`"serialNo"`, `"receiverShop"`, `"createdAt"` bigint),
but the app sends snake_case (`serial_no`, `receiver_shop`, `created_at` ISO text). A backup created
from `schema.sql` as it stands would reject every push. LAPI-03 catches this against a real
project. Either the SQL file is out of date with the live database, or the live database was made
by hand; the file should be brought in line so a fresh setup works.
