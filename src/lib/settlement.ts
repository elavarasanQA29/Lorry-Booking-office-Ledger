import { db } from '../db';
import type { BookingEntry, DaySettlement } from '../types';

// One settlement row per business day, with the same uuid on every phone, so two
// phones settling the same night update one row instead of adding two.
// 2026-10-16 → 00000000-0000-4000-9000-000020261016
export function settlementUuid(date: string): string {
  return `00000000-0000-4000-9000-${date.replace(/-/g, '').padStart(12, '0')}`;
}

export function emptySettlement(date: string): DaySettlement {
  return {
    uuid: settlementUuid(date),
    date,
    driverCash: null,
    unpaid: [],
    oldCollected: [],
    updatedAt: Date.now(),
  };
}

// Reads the day's row (or a fresh one), applies the change and writes it back in one
// transaction, so two quick taps never undo each other. Returns the row's uuid.
export async function updateSettlement(
  date: string,
  change: (current: DaySettlement) => Partial<DaySettlement>,
): Promise<string> {
  const uuid = settlementUuid(date);
  await db.transaction('rw', db.settlements, async () => {
    const current =
      (await db.settlements.where('uuid').equals(uuid).first()) ??
      emptySettlement(date);
    await db.settlements.put({
      ...current,
      ...change(current),
      updatedAt: Date.now(),
    });
  });
  return uuid;
}

const sum = (values: number[]) => values.reduce((n, v) => n + v, 0);

// What the driver should hand over tonight: this day's To-Pay from the shops that paid,
// plus any earlier dues collected on the way
export function driverExpected(
  dayBookings: BookingEntry[],
  settlement?: DaySettlement,
): number {
  const unpaid = new Set(settlement?.unpaid ?? []);
  return (
    sum(
      dayBookings
        .filter((b) => b.paymentStatus === 'TO_PAY' && !unpaid.has(b.uuid ?? ''))
        .map((b) => b.amount),
    ) + sum((settlement?.oldCollected ?? []).map((c) => c.amount))
  );
}

// What the driver did hand over. Until it is typed in, he is taken to have brought
// what he should have.
export function driverCashOf(
  dayBookings: BookingEntry[],
  settlement?: DaySettlement,
): number {
  return settlement?.driverCash ?? driverExpected(dayBookings, settlement);
}

// To-Pay the shop did not pay on its day and that has not been collected since.
// Only days before `beforeDate`: those are the dues the driver can go back for.
export function pendingDues(
  toPayBookings: BookingEntry[],
  settlements: DaySettlement[],
  beforeDate: string,
): BookingEntry[] {
  const open = openUnpaid(settlements);
  return toPayBookings
    .filter(
      (b) =>
        b.paymentStatus === 'TO_PAY' &&
        b.date < beforeDate &&
        open.has(b.uuid ?? ''),
    )
    .sort((a, b) =>
      a.date === b.date ? a.serialNo - b.serialNo : a.date < b.date ? -1 : 1,
    );
}

// Uuids of bookings marked "not paid" that no later night has collected
export function openUnpaid(settlements: DaySettlement[]): Set<string> {
  const collected = new Set(
    settlements.flatMap((s) => (s.oldCollected ?? []).map((c) => c.uuid)),
  );
  return new Set(
    settlements
      .flatMap((s) => s.unpaid ?? [])
      .filter((uuid) => !collected.has(uuid)),
  );
}
