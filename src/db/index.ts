import Dexie, { type Table } from 'dexie';
import type {
  BookingEntry,
  ExpenseEntry,
  ReceiverMasterItem,
  GoodsMasterItem,
  StaffMasterItem,
  DaySettlement,
} from '../types';

export type SyncedTable = 'bookings' | 'expenses' | 'receivers' | 'goods' | 'staff' | 'settlements';

// A row deleted on this phone, kept until the cloud backup has dropped it too
export interface PendingDelete {
  key: string;
  table: SyncedTable;
  uuid: string;
}

export class LorryLedgerDB extends Dexie {
  bookings!: Table<BookingEntry, number>;
  expenses!: Table<ExpenseEntry, number>;
  receivers!: Table<ReceiverMasterItem, number>;
  goods!: Table<GoodsMasterItem, number>;
  staff!: Table<StaffMasterItem, number>;
  settlements!: Table<DaySettlement, number>;
  deletions!: Table<PendingDelete, string>;
  cloudRows!: Table<{ key: string }, string>;

  constructor() {
    super('LorryLedgerDB');
    this.version(3).stores({
      bookings:
        '++id, date, serialNo, destination, receiverShop, paymentStatus, isCollected, createdAt',
      expenses: '++id, date, category, amount, createdAt',
      receivers: '++id, shopName, town',
      goods: '++id, name',
      staff: '++id, name, role',
    });
    // v4: add client-generated `uuid` sync key for Supabase cloud backup.
    // Local `id` stays auto-increment; `uuid` is the cross-device identity.
    this.version(4).stores({
      bookings: '++id, uuid, date, serialNo, destination, receiverShop, paymentStatus, isCollected, createdAt',
      expenses: '++id, uuid, date, category, amount, createdAt',
      receivers: '++id, uuid, shopName, town',
      goods: '++id, uuid, name',
      staff: '++id, uuid, name, role'
    });
    // v5: the night settlement is kept per day (the driver's cash, who did not pay)
    this.version(5).stores({
      settlements: '++id, uuid, date',
    });
    // v6: sync bookkeeping, both keyed `table:uuid`. `deletions` holds rows deleted
    // here that the cloud backup may still have, `cloudRows` the rows this phone has
    // seen in the backup (one missing from it later was deleted on another phone).
    this.version(6).stores({
      deletions: '&key',
      cloudRows: '&key',
    });
  }
}

export const db = new LorryLedgerDB();

export function syncKey(table: SyncedTable, uuid: string): string {
  return `${table}:${uuid}`;
}

function newUuid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

// Backfill `uuid` on rows created before cloud sync existed.
export async function ensureUuids() {
  const tables = [db.bookings, db.expenses, db.receivers, db.goods, db.staff] as const;
  for (const table of tables) {
    const missing = await (table as typeof db.bookings).filter((r) => !r.uuid).toArray();
    for (const row of missing) {
      await (table as typeof db.bookings).update(row.id as number, { uuid: newUuid() } as Partial<typeof row>);
    }
  }
}

export function createUuid(): string {
  return newUuid();
}

type MasterTable = 'receivers' | 'goods' | 'staff';
type MasterRow = { id?: number; uuid?: string } & Record<string, unknown>;

// Two master rows with the same key match in every field, so they are one entry
// stored twice. The ids are left out, they differ for every copy.
function masterKey(row: object): string {
  const { id: _id, uuid: _uuid, ...fields } = row as MasterRow;
  // An empty field is stored as undefined here and comes back from the cloud as null
  return JSON.stringify(
    Object.entries(fields)
      .filter(([, value]) => value != null && value !== '')
      .map(([field, value]) => [field, String(value).trim()])
      .sort(([a], [b]) => (a < b ? -1 : 1)),
  );
}

// The add forms refuse an entry that is already listed, because dedupeMasters would
// quietly remove the second copy on the next start-up
export function isDuplicateMaster(existing: object[], row: object): boolean {
  const key = masterKey(row);
  return existing.some((other) => masterKey(other) === key);
}

// Two master rows that match in every field are one entry stored twice. Keep the copy
// with the lowest uuid (the one every phone will agree on) and return the others, so
// the caller can remove them from the cloud backup too. Rows that differ anywhere,
// say the same shop with two phone numbers, are left alone.
export async function dedupeMasters(): Promise<{ table: MasterTable; uuid: string }[]> {
  const removed: { table: MasterTable; uuid: string }[] = [];
  for (const name of ['receivers', 'goods', 'staff'] as const) {
    const table = db[name] as unknown as Table<MasterRow, number>;
    await db.transaction('rw', table, async () => {
      const kept = new Map<string, MasterRow>();
      const extra: MasterRow[] = [];
      for (const row of await table.toArray()) {
        const key = masterKey(row);
        const other = kept.get(key);
        if (!other) kept.set(key, row);
        else if ((row.uuid ?? '') < (other.uuid ?? '')) {
          kept.set(key, row);
          extra.push(other);
        } else extra.push(row);
      }
      await table.bulkDelete(extra.map((row) => row.id as number));
      for (const row of extra) if (row.uuid) removed.push({ table: name, uuid: row.uuid });
    });
  }
  return removed;
}

// Start-up tidy for the masters: rows from before cloud sync get their uuid, and an
// entry stored twice is kept once. The app ships with no sample shops, goods or staff,
// so a new phone starts empty and takes whatever the cloud backup holds.
export async function tidyMasters(): Promise<void> {
  await ensureUuids();
  await dedupeMasters();
}
