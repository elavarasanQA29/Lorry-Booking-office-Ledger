import { db, createUuid, dedupeMasters, syncKey, type SyncedTable } from '../db';
import { getSupabase, isSupabaseConfigured } from './supabaseClient';

export type SyncState = 'disabled' | 'idle' | 'syncing' | 'error';
export type SyncListener = (s: SyncState, lastError?: string) => void;

type TableName = SyncedTable;
type LocalRow = { id?: number; uuid?: string; updatedAt?: number } & Record<string, unknown>;
type LocalTable = import('dexie').Table<LocalRow, number>;

function localTable(table: TableName): LocalTable {
  return db[table] as unknown as LocalTable;
}

// The settlements table came later than the others. Until it has been created in
// Supabase (supabase/schema.sql), its rows stay on the phone and the rest still syncs.
function isMissingSettlements(table: TableName, error: { code?: string; message?: string }) {
  return (
    table === 'settlements' &&
    (error.code === 'PGRST205' || error.code === '42P01' || /settlements/i.test(error.message ?? ''))
  );
}

// ── Local (camelCase, Dexie) <-> Cloud (snake_case, Postgres) ──
// Remote tables use snake_case (shop_name, receiver_shop, created_at, ...).
// If your Supabase columns differ, run this in SQL Editor and paste me the result:
//   select table_name, column_name from information_schema.columns
//   where table_schema='public' and table_name in ('bookings','expenses','receivers','goods','staff')
//   order by table_name, ordinal_position;

function stripLocal<T extends { id?: number }>(row: T): Record<string, unknown> {
  const { id: _omit, ...rest } = row;
  return { ...rest };
}

function toIso(v: unknown): string | null {
  if (v == null) return null;
  if (typeof v === 'string') return v; // already ISO (from a previous pull)
  if (typeof v === 'number') {
    try {
      return new Date(v).toISOString();
    } catch {
      return null;
    }
  }
  return null;
}

function toCloud(table: TableName, row: Record<string, unknown>): Record<string, unknown> {
  switch (table) {
    case 'bookings':
      return {
        uuid: row.uuid,
        date: row.date,
        serial_no: row.serialNo ?? 0,
        destination: row.destination,
        receiver_shop: (row.receiverShop as string) ?? '',
        sender_shop: row.senderShop ?? null,
        item_type: (row.itemType as string) ?? '',
        quantity: row.quantity ?? 0,
        rate_per_unit: row.ratePerUnit ?? 0,
        is_lump_sum: row.isLumpSum ?? false,
        amount: row.amount ?? 0,
        payment_status: row.paymentStatus ?? 'TO_PAY',
        is_collected: row.isCollected ?? false,
        notes: row.notes ?? null,
        // created_at is timestamptz: send ISO string, or omit to let server default now().
        ...(toIso(row.createdAt) ? { created_at: toIso(row.createdAt) } : {}),
      };
    case 'expenses':
      return {
        uuid: row.uuid,
        date: row.date,
        category: row.category,
        amount: row.amount ?? 0,
        notes: row.notes ?? null,
        ...(toIso(row.createdAt) ? { created_at: toIso(row.createdAt) } : {}),
      };
    case 'receivers':
      return {
        uuid: row.uuid,
        shop_name: (row.shopName as string) ?? '',
        town: row.town,
        phone: row.phone ?? null,
        default_goods: row.defaultGoods ?? null,
      };
    case 'goods':
      return {
        uuid: row.uuid,
        name: (row.name as string) ?? '',
        default_unit: row.defaultUnit ?? null,
        default_rate: row.defaultRate ?? null,
      };
    case 'staff':
      return {
        uuid: row.uuid,
        name: (row.name as string) ?? '',
        role: row.role,
        phone: row.phone ?? null,
        default_wage: row.defaultWage ?? 0,
        notes: row.notes ?? null,
      };
    case 'settlements':
      return {
        uuid: row.uuid,
        date: row.date,
        driver_cash: row.driverCash ?? null,
        unpaid: row.unpaid ?? [],
        old_collected: row.oldCollected ?? [],
        closed: row.closed ?? false,
        ...(toIso(row.updatedAt) ? { updated_at: toIso(row.updatedAt) } : {}),
      };
  }
}

function toLocalTime(v: unknown): number {
  if (typeof v === 'number') return v;
  if (typeof v === 'string') {
    const t = Date.parse(v);
    if (!Number.isNaN(t)) return t;
  }
  return Date.now();
}

function fromCloud(table: TableName, r: Record<string, unknown>): Record<string, unknown> {
  switch (table) {
    case 'bookings':
      return {
        uuid: r.uuid,
        date: r.date,
        serialNo: r.serial_no ?? r.serialNo,
        destination: r.destination,
        receiverShop: r.receiver_shop ?? r.receiverShop,
        senderShop: r.sender_shop ?? r.senderShop,
        itemType: r.item_type ?? r.itemType,
        quantity: r.quantity,
        ratePerUnit: r.rate_per_unit ?? r.ratePerUnit,
        isLumpSum: r.is_lump_sum ?? r.isLumpSum ?? false,
        amount: r.amount,
        paymentStatus: r.payment_status ?? r.paymentStatus,
        isCollected: r.is_collected ?? r.isCollected ?? false,
        notes: r.notes,
        createdAt: toLocalTime(r.created_at ?? r.createdAt),
      };
    case 'expenses':
      return {
        uuid: r.uuid,
        date: r.date,
        category: r.category,
        amount: r.amount,
        notes: r.notes,
        createdAt: toLocalTime(r.created_at ?? r.createdAt),
      };
    case 'receivers':
      return {
        uuid: r.uuid,
        shopName: r.shop_name ?? r.shopName,
        town: r.town,
        phone: r.phone,
        defaultGoods: r.default_goods ?? r.defaultGoods,
      };
    case 'goods':
      return {
        uuid: r.uuid,
        name: r.name,
        defaultUnit: r.default_unit ?? r.defaultUnit,
        defaultRate: r.default_rate ?? r.defaultRate,
      };
    case 'staff':
      return {
        uuid: r.uuid,
        name: r.name,
        role: r.role,
        phone: r.phone,
        defaultWage: r.default_wage ?? r.defaultWage,
        notes: r.notes,
      };
    case 'settlements':
      return {
        uuid: r.uuid,
        date: r.date,
        driverCash: r.driver_cash ?? r.driverCash ?? null,
        unpaid: r.unpaid ?? [],
        oldCollected: r.old_collected ?? r.oldCollected ?? [],
        // A backup without the `closed` column says nothing about it, so a day closed on
        // this phone stays closed
        ...(r.closed != null ? { closed: r.closed } : {}),
        updatedAt: toLocalTime(r.updated_at ?? r.updatedAt),
      };
  }
}

// True once the rows are in the backup
async function upsertCloud(table: TableName, payload: Record<string, unknown>[]): Promise<boolean> {
  const sb = getSupabase();
  if (!sb || payload.length === 0) return false;
  // First attempt: snake_case payload as-is.
  let { error } = await sb.from(table).upsert(payload, { onConflict: 'uuid' });
  // Compat: if remote also has NOT NULL `synced` (Claude Phase-D schema), retry with synced=1.
  if (error && /synced/i.test(error.message)) {
    const withSynced = payload.map((p) => ({ ...p, synced: 1 }));
    const retry = await sb.from(table).upsert(withSynced, { onConflict: 'uuid' });
    error = retry.error;
  }
  // The settlements' `closed` column came later still. Until it has been added in
  // Supabase (supabase/schema.sql), closing a day stays on the phone and the rest syncs.
  if (error && table === 'settlements' && /closed/i.test(error.message)) {
    const withoutClosed = payload.map(({ closed: _closed, ...rest }) => rest);
    const retry = await sb.from(table).upsert(withoutClosed, { onConflict: 'uuid' });
    error = retry.error;
  }
  if (error && isMissingSettlements(table, error)) return false;
  if (error) throw error;
  return true;
}

async function ensureUuid(table: TableName, row: LocalRow) {
  if (!row.uuid) {
    row.uuid = createUuid();
    if (row.id != null) await localTable(table).update(row.id, { uuid: row.uuid });
  }
  return row.uuid;
}

// Remember which rows the backup holds, so a row that later goes missing from it (deleted
// on another phone) can be told apart from one made here and not uploaded yet
async function markInCloud(table: TableName, uuids: string[]) {
  await db.cloudRows.bulkPut(uuids.map((uuid) => ({ key: syncKey(table, uuid) })));
}

async function upsertAll(table: TableName, rows: LocalRow[]) {
  if (rows.length === 0) return;
  if (!getSupabase()) return;
  for (const r of rows) await ensureUuid(table, r);
  const payload = rows.map((r) => toCloud(table, stripLocal(r)));
  if (await upsertCloud(table, payload)) await markInCloud(table, rows.map((r) => r.uuid as string));
}

// Push one row immediately after a local write (fire-and-forget from UI handlers).
export async function pushRow(table: TableName, uuid: string) {
  if (!isSupabaseConfigured) return;
  const sb = getSupabase();
  if (!sb) return;
  const local = await localTable(table).where('uuid').equals(uuid).first();
  if (!local) return; // was deleted locally; deleteRow handles cloud delete
  if (await upsertCloud(table, [toCloud(table, stripLocal(local))])) await markInCloud(table, [uuid]);
}

// Push several rows in one request (a renamed shop changes all of its bookings)
export async function pushRows(table: TableName, uuids: string[]) {
  if (!isSupabaseConfigured || uuids.length === 0) return;
  await upsertAll(table, await localTable(table).where('uuid').anyOf(uuids).toArray());
}

// The row is already gone from this phone. It is remembered until the backup has dropped
// it too, so a sync in between, or a delete made offline, cannot bring it back.
export async function deleteRow(table: TableName, uuid?: string) {
  if (!isSupabaseConfigured || !uuid) return;
  await db.deletions.put({ key: syncKey(table, uuid), table, uuid });
  // A sync already running may have read the row before it was deleted and be about to
  // upload it again, so the backup drops it after that sync
  if (syncing) await syncing;
  await flushDeletes();
}

// The backup does not let this phone delete (42501 = no permission in Postgres)
function isDeleteRefused(status: number, error: { code?: string }) {
  return error.code === '42501' || status === 401 || status === 403;
}

async function flushDeletes() {
  const sb = getSupabase();
  if (!sb) return;
  for (const d of await db.deletions.toArray()) {
    // Put back with undo since: there is nothing to delete
    const restored = await localTable(d.table).where('uuid').equals(d.uuid).first();
    if (!restored) {
      const { error, status } = await sb.from(d.table).delete().eq('uuid', d.uuid);
      // Refused: the sync goes on. The delete stays queued, so the pull still skips the
      // row, and it is tried again at the next sync in case deletes are allowed by then
      if (error && isDeleteRefused(status, error)) continue;
      if (error && !isMissingSettlements(d.table, error)) throw error;
      await db.cloudRows.delete(d.key);
    }
    await db.deletions.delete(d.key);
  }
}

// One request returns at most 1000 rows (fewer if the project is set lower), so the rows
// come a page at a time until a page comes back empty. Stopping early would make the rows
// left out look deleted. null when the settlements table is not there yet.
const PAGE = 1000;

async function fetchAll(table: TableName): Promise<Array<Record<string, unknown> & { uuid: string }> | null> {
  const sb = getSupabase();
  if (!sb) return null;
  const rows: Array<Record<string, unknown> & { uuid: string }> = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await sb.from(table).select('*').order('uuid').range(from, from + PAGE - 1);
    if (error && isMissingSettlements(table, error)) return null;
    if (error) throw error;
    if (!data || data.length === 0) return rows;
    rows.push(...(data as Array<Record<string, unknown> & { uuid: string }>));
  }
}

// Pull cloud → local merge (upsert by uuid). Runs on startup + reconnect.
export async function pullAll() {
  if (!getSupabase()) return;
  const tables: TableName[] = ['bookings', 'expenses', 'receivers', 'goods', 'staff', 'settlements'];
  const seen = new Set(await db.cloudRows.toCollection().primaryKeys());
  for (const table of tables) {
    const data = await fetchAll(table);
    if (!data) continue;
    const local = localTable(table);
    // In the backup at an earlier sync and missing from it now: deleted on another phone
    const inCloud = new Set(data.map((r) => r.uuid));
    const gone = (await local.toArray()).filter(
      (row) => row.uuid && !inCloud.has(row.uuid) && seen.has(syncKey(table, row.uuid)),
    );
    await local.bulkDelete(gone.map((row) => row.id as number));
    await db.cloudRows.bulkDelete(gone.map((row) => syncKey(table, row.uuid as string)));
    const kept: string[] = [];
    for (const remote of data) {
      // Deleted on this phone, and the backup has not dropped it yet
      if (await db.deletions.get(syncKey(table, remote.uuid))) continue;
      kept.push(remote.uuid);
      const existing = await local.where('uuid').equals(remote.uuid).first();
      const clean = fromCloud(table, remote);
      // drop server-only / legacy keys that Dexie doesn't store
      delete (clean as Record<string, unknown>).updated_at;
      delete (clean as Record<string, unknown>).synced;
      // A settlement changed on this phone while offline is newer than the backup's copy
      if (table === 'settlements' && (existing?.updatedAt ?? 0) > (clean.updatedAt as number)) continue;
      if (existing?.id != null) await local.update(existing.id, clean);
      else await local.add(clean);
    }
    await markInCloud(table, kept);
  }
}

// Push entire local DB → cloud (used on first sync + manual "backup now").
export async function pushAll() {
  for (const table of ['bookings', 'expenses', 'receivers', 'goods', 'staff', 'settlements'] as const)
    await upsertAll(table, await localTable(table).toArray());
}

let syncing: Promise<void> | null = null;

export function fullSync(notify?: SyncListener): Promise<void> {
  if (!isSupabaseConfigured) {
    notify?.('disabled');
    return Promise.resolve();
  }
  // A second caller waits for the sync that is already running
  if (!syncing)
    syncing = syncOnce(notify).finally(() => {
      syncing = null;
    });
  return syncing;
}

async function syncOnce(notify?: SyncListener): Promise<void> {
  notify?.('syncing');
  try {
    // Signed out, the backup shows no rows at all, and the pull would take every row on
    // this phone as deleted on another one
    const { data } = await getSupabase()!.auth.getSession();
    if (!data.session) throw new Error('Not signed in');
    // Deletes made offline reach the backup first, so the pull cannot bring them back
    await flushDeletes();
    await pullAll();
    // Copies of one master that older installs uploaded are collapsed here, and
    // removed from the backup too
    const extra = await dedupeMasters();
    await db.deletions.bulkPut(extra.map(({ table, uuid }) => ({ key: syncKey(table, uuid), table, uuid })));
    await flushDeletes();
    await pushAll();   // then upload anything cloud is missing
    notify?.('idle');
  } catch (e) {
    notify?.('error', e instanceof Error ? e.message : String(e));
  }
}
