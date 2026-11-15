import { db, createUuid } from '../db';
import type { BookingEntry, DestinationTown } from '../types';
import { splitName } from './format';

export async function saveBooking(
  entry: Omit<BookingEntry, 'id' | 'serialNo' | 'createdAt'>,
) {
  // Read the active entry's date inside the write transaction: rapid saves and
  // changing dates must never allocate the same serial from stale React queries.
  return db.transaction('rw', db.bookings, async () => {
    const entries = await db.bookings
      .where('date')
      .equals(entry.date)
      .toArray();
    const serialNo = Math.max(0, ...entries.map((b) => b.serialNo)) + 1;
    await db.bookings.add({ ...entry, serialNo, createdAt: Date.now() });
    return serialNo;
  });
}

export async function restoreBooking(entry: BookingEntry) {
  return db.transaction('rw', db.bookings, async () => {
    // Keep the original ID and timestamp. If a new booking has since used its
    // serial, give the restored entry a free serial rather than duplicate one.
    if (entry.id !== undefined && (await db.bookings.get(entry.id))) return;
    const entries = await db.bookings
      .where('date')
      .equals(entry.date)
      .toArray();
    const serialNo = entries.some((b) => b.serialNo === entry.serialNo)
      ? Math.max(0, ...entries.map((b) => b.serialNo)) + 1
      : entry.serialNo;
    await db.bookings.add({ ...entry, serialNo });
  });
}

type MasterSource = Pick<BookingEntry, 'destination' | 'receiverShop' | 'itemType'>;

const plain = (text: string) => text.trim().replace(/\s+/g, ' ').toLowerCase();

// A master is stored as "தமிழ் (English)", and a name typed or spoken on a booking is
// often one half of it. Either half, or the whole, counts as the same name.
export function sameName(master: string, written: string): boolean {
  const target = plain(written);
  const { primary, secondary } = splitName(master, 'ta');
  return [master, primary, secondary].some((name) => name !== undefined && plain(name) === target);
}

// A shop or goods written on a booking that the masters do not list yet is added to
// them, so a regular shop typed or spoken once is in the list from the next booking on.
// Returns the uuids it added, for the caller to upload.
export async function rememberMasters(
  entry: MasterSource,
): Promise<{ receivers: string[]; goods: string[] }> {
  const added = { receivers: [] as string[], goods: [] as string[] };
  const shopName = entry.receiverShop.trim();
  const goodsName = entry.itemType.trim();
  await db.transaction('rw', db.receivers, db.goods, async () => {
    const knownShop = await db.receivers
      .filter((r) => r.town === entry.destination && sameName(r.shopName, shopName))
      .count();
    // Only the shop's name and town: what a shop sends, and how much, differs every day,
    // so no goods or rate is kept with it
    if (shopName && !knownShop) {
      const uuid = createUuid();
      await db.receivers.add({ uuid, shopName, town: entry.destination });
      added.receivers.push(uuid);
    }
    // No rate: a regular shop sends 10 bags one day and 50 the next, at a different
    // rate each time. A usual rate is set by hand in the masters, if at all.
    const knownGoods = await db.goods.filter((g) => sameName(g.name, goodsName)).count();
    if (goodsName && !knownGoods) {
      const uuid = createUuid();
      await db.goods.add({ uuid, name: goodsName });
      added.goods.push(uuid);
    }
  });
  return added;
}

// A shop renamed in the masters is renamed on its bookings too, so the search and the
// shop's account keep its old and new bookings together, and editing an old booking
// does not add the old name back. Returns the uuids of the bookings it changed.
export async function renameShop(
  oldName: string,
  town: DestinationTown,
  newName: string,
): Promise<string[]> {
  const changed: string[] = [];
  await db.transaction('rw', db.bookings, async () => {
    const rows = await db.bookings
      .filter((b) => b.destination === town && sameName(oldName, b.receiverShop))
      .toArray();
    for (const b of rows) {
      await db.bookings.update(b.id as number, { receiverShop: newName });
      if (b.uuid) changed.push(b.uuid);
    }
  });
  return changed;
}

// The same for goods, on its bookings
export async function renameGoods(oldName: string, newName: string): Promise<string[]> {
  const changed: string[] = [];
  await db.transaction('rw', db.bookings, async () => {
    for (const b of await db.bookings.filter((b) => sameName(oldName, b.itemType)).toArray()) {
      await db.bookings.update(b.id as number, { itemType: newName });
      if (b.uuid) changed.push(b.uuid);
    }
  });
  return changed;
}

// How many times each shop has been booked, so the form can put the most used first.
// Only the shop: quantities and rates change from load to load, so none is guessed.
export const shopKey = (town: DestinationTown, shopName: string) =>
  `${town}|${plain(shopName)}`;

export function shopUsage(bookings: BookingEntry[]): Map<string, number> {
  const usage = new Map<string, number>();
  for (const b of bookings) {
    const key = shopKey(b.destination, b.receiverShop);
    usage.set(key, (usage.get(key) ?? 0) + 1);
  }
  return usage;
}

// Bookings saved before shops and goods were remembered: add what they name to the
// masters. Newest first, so every phone holding the same bookings adds the same rows.
export async function rememberMastersFromBookings(): Promise<{
  receivers: string[];
  goods: string[];
}> {
  const added = { receivers: [] as string[], goods: [] as string[] };
  const bookings = await db.bookings.orderBy('createdAt').reverse().toArray();
  for (const entry of bookings) {
    const more = await rememberMasters(entry);
    added.receivers.push(...more.receivers);
    added.goods.push(...more.goods);
  }
  return added;
}
