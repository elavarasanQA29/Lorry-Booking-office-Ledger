import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { beforeEach, afterAll, describe, expect, it } from 'vitest';
import { LorryLedgerDB, db, dedupeMasters, isDuplicateMaster, tidyMasters } from '../db';
import {
  saveBooking,
  restoreBooking,
  rememberMasters,
  rememberMastersFromBookings,
  renameShop,
  renameGoods,
  shopUsage,
  shopKey,
} from './bookings';
import { reportTotals, monthlyRows, csvDocument } from './reports';
import {
  driverCashOf,
  driverExpected,
  emptySettlement,
  pendingDues,
  settlementUuid,
  updateSettlement,
} from './settlement';
import { businessToday, shiftISODate } from './date';
import { translations } from '../i18n/translations';
import type { BookingEntry, ExpenseEntry } from '../types';

const booking: Omit<BookingEntry, 'id' | 'serialNo' | 'createdAt'> = {
  date: '2026-10-11',
  destination: 'THANJAVUR',
  receiverShop: 'QA shop',
  senderShop: 'QA sender',
  itemType: 'Rice',
  quantity: 5,
  ratePerUnit: 30,
  isLumpSum: false,
  amount: 150,
  paymentStatus: 'TO_PAY',
  isCollected: false,
};
beforeEach(async () => {
  await db.open();
  await db.transaction('rw', db.tables, async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });
});
afterAll(async () => {
  await db.delete();
});

describe('local data integration', () => {
  it('upgrades the original v2 database without losing bookings, expenses or masters', async () => {
    await db.delete();
    const old = new Dexie('LorryLedgerDB');
    old.version(2).stores({
      bookings:
        '++id, date, serialNo, destination, receiverShop, paymentStatus, isCollected, createdAt',
      expenses: '++id, date, category, amount, createdAt',
      receivers: '++id, shopName, town',
      goods: '++id, name',
    });
    await old
      .table('bookings')
      .add({ ...booking, serialNo: 1, createdAt: 123 });
    await old.table('expenses').add({
      date: booking.date,
      category: 'DIESEL',
      amount: 60,
      createdAt: 124,
    });
    await old
      .table('receivers')
      .add({ shopName: 'Existing shop', town: 'VALLAM' });
    await old.table('goods').add({ name: 'Existing goods' });
    old.close();
    const upgraded = new LorryLedgerDB();
    await upgraded.open();
    expect((await upgraded.bookings.toArray())[0].amount).toBe(150);
    expect((await upgraded.expenses.toArray())[0].amount).toBe(60);
    expect((await upgraded.receivers.toArray())[0].shopName).toBe(
      'Existing shop',
    );
    expect((await upgraded.goods.toArray())[0].name).toBe('Existing goods');
    expect(await upgraded.staff.count()).toBe(0);
    upgraded.close();
  });
  it('allocates unique serials for simultaneous saves, isolated by date', async () => {
    const serials = await Promise.all(
      Array.from({ length: 8 }, () => saveBooking(booking)),
    );
    expect([...serials].sort((a, b) => a - b)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8,
    ]);
    expect(await saveBooking({ ...booking, date: '2026-10-12' })).toBe(1);
  });
  it('preserves ID and all fields through edit, collect, delete and undo', async () => {
    await saveBooking(booking);
    const saved = (await db.bookings.toArray())[0];
    await db.bookings.update(saved.id!, {
      quantity: 6,
      amount: 180,
      paymentStatus: 'PAID',
      isCollected: true,
    });
    const edited = (await db.bookings.get(saved.id!))!;
    await db.bookings.delete(saved.id!);
    await restoreBooking(edited);
    expect(await db.bookings.get(saved.id!)).toEqual(edited);
    await restoreBooking(edited);
    expect(await db.bookings.count()).toBe(1);
  });
  it('keeps undo serials unique when a new booking reuses the deleted final serial', async () => {
    await saveBooking(booking);
    const deleted = (await db.bookings.toArray())[0];
    await db.bookings.delete(deleted.id!);
    await saveBooking(booking);
    await restoreBooking(deleted);
    const restored = await db.bookings.toArray();
    expect(new Set(restored.map((b) => b.serialNo)).size).toBe(2);
    expect(restored.find((b) => b.id === deleted.id)?.receiverShop).toBe(
      booking.receiverShop,
    );
  });
  it('starts a new phone with no sample masters, and keeps the ones it has', async () => {
    await Promise.all([tidyMasters(), tidyMasters()]);
    expect(await db.receivers.count()).toBe(0);
    expect(await db.goods.count()).toBe(0);
    expect(await db.staff.count()).toBe(0);
    await db.receivers.add({ shopName: 'Existing shop', town: 'VALLAM' });
    await tidyMasters();
    const shops = await db.receivers.toArray();
    expect(shops.map((s) => s.shopName)).toEqual(['Existing shop']);
    expect(shops[0].uuid).toBeTruthy();
  });
  it('collapses masters stored twice to the lowest uuid and keeps ones that differ', async () => {
    const shop = { shopName: 'Raja', town: 'VALLAM' as const, defaultGoods: 'Box' };
    await db.receivers.bulkAdd([
      { ...shop, uuid: 'b' },
      // The same shop as another install saved it, back from the cloud with nulls
      { ...shop, uuid: 'a', phone: null as unknown as undefined },
      { ...shop, uuid: 'c' },
      { ...shop, uuid: 'd', phone: '9842400000' },
      { ...shop, uuid: 'e', town: 'THANJAVUR' },
    ]);
    await db.goods.bulkAdd([
      { name: 'Rice', uuid: 'y' },
      { name: 'Rice', uuid: 'x' },
    ]);
    const removed = await dedupeMasters();
    expect(removed).toEqual([
      { table: 'receivers', uuid: 'b' },
      { table: 'receivers', uuid: 'c' },
      { table: 'goods', uuid: 'y' },
    ]);
    expect((await db.receivers.toArray()).map((r) => r.uuid).sort()).toEqual([
      'a',
      'd',
      'e',
    ]);
    expect((await db.goods.toArray()).map((g) => g.uuid)).toEqual(['x']);
    expect(await dedupeMasters()).toEqual([]);
  });
  it('refuses at add time exactly the masters the start-up clean-up would remove', async () => {
    const listed = [{ id: 1, uuid: 'a', shopName: 'Raja', town: 'VALLAM', phone: '9842400000' }];
    expect(isDuplicateMaster(listed, { shopName: ' Raja ', town: 'VALLAM', phone: '9842400000 ' })).toBe(true);
    expect(isDuplicateMaster(listed, { shopName: 'Raja', town: 'VALLAM', phone: '9842411111' })).toBe(false);
    expect(isDuplicateMaster(listed, { shopName: 'Raja', town: 'THANJAVUR', phone: '9842400000' })).toBe(false);
  });
  it('adds a shop and goods typed on a booking to the masters, once', async () => {
    const added = await rememberMasters(booking);
    expect(added.receivers).toHaveLength(1);
    expect(added.goods).toHaveLength(1);
    // Only the shop's name and town: no goods or rate is kept with a shop
    const [shop] = await db.receivers.toArray();
    expect(shop).toEqual(expect.objectContaining({ shopName: 'QA shop', town: 'THANJAVUR' }));
    expect(shop.defaultGoods).toBeUndefined();
    // The booking's rate is not kept: the next load from that shop is another size
    const [rice] = await db.goods.toArray();
    expect(rice.name).toBe('Rice');
    expect(rice.defaultRate).toBeUndefined();
    // The same shop again, written a little differently, is not added twice
    expect(await rememberMasters({ ...booking, receiverShop: ' qa  SHOP ', itemType: 'rice' })).toEqual({
      receivers: [],
      goods: [],
    });
    // The same name in another town is another shop
    expect((await rememberMasters({ ...booking, destination: 'VALLAM' })).receivers).toHaveLength(1);
  });
  it('matches either half of a "Tamil (English)" master', async () => {
    await db.receivers.add({ shopName: 'ராஜா ஏஜென்சிஸ் (Raja Agencies)', town: 'THANJAVUR' });
    await db.goods.add({ name: 'பெட்டி (Carton Box)' });
    for (const shop of ['ராஜா ஏஜென்சிஸ்', 'raja agencies'])
      expect((await rememberMasters({ ...booking, receiverShop: shop, itemType: 'பெட்டி' }))).toEqual({
        receivers: [],
        goods: [],
      });
  });
  it('fills the masters from older bookings, each shop once and with no goods', async () => {
    await saveBooking({ ...booking, itemType: 'Rice' });
    await new Promise((r) => setTimeout(r, 2));
    await saveBooking({ ...booking, itemType: 'Box' });
    await rememberMastersFromBookings();
    expect((await db.receivers.toArray()).map((r) => [r.shopName, r.defaultGoods])).toEqual([
      ['QA shop', undefined],
    ]);
    expect((await db.goods.toArray()).map((g) => g.name).sort()).toEqual(['Box', 'Rice']);
  });
});

describe('editing masters and most-used shops', () => {
  const row = (fields: Partial<BookingEntry>): BookingEntry => ({
    ...booking,
    serialNo: 1,
    createdAt: 1,
    ...fields,
  });

  it('renames a shop on its bookings in its own town, whichever half of its name they use', async () => {
    await db.bookings.bulkAdd([
      row({ uuid: 'a', serialNo: 1, receiverShop: 'ராஜா (Raja)' }),
      row({ uuid: 'b', serialNo: 2, receiverShop: 'Raja' }),
      row({ uuid: 'c', serialNo: 3, receiverShop: 'Raja', destination: 'VALLAM' }),
      row({ uuid: 'd', serialNo: 4, receiverShop: 'Kumar' }),
    ]);
    const changed = await renameShop('ராஜா (Raja)', 'THANJAVUR', 'ராஜா ஏஜென்சி (Raja Agency)');
    expect(changed.sort()).toEqual(['a', 'b']);
    const names = (await db.bookings.orderBy('serialNo').toArray()).map((b) => b.receiverShop);
    expect(names).toEqual([
      'ராஜா ஏஜென்சி (Raja Agency)',
      'ராஜா ஏஜென்சி (Raja Agency)',
      'Raja',
      'Kumar',
    ]);
  });

  it('renames goods on its bookings', async () => {
    await db.bookings.bulkAdd([
      row({ uuid: 'a', itemType: 'Rice Bag' }),
      row({ uuid: 'b', serialNo: 2, itemType: 'Steel' }),
    ]);
    expect(await renameGoods('Rice Bag', 'Rice Bag 50kg')).toEqual(['a']);
    expect((await db.bookings.where('uuid').equals('a').first())?.itemType).toBe('Rice Bag 50kg');
    expect((await db.bookings.where('uuid').equals('b').first())?.itemType).toBe('Steel');
  });

  it('counts how often each shop is booked, town by town', () => {
    const usage = shopUsage([
      row({ receiverShop: 'A' }),
      row({ receiverShop: ' a ' }),
      row({ receiverShop: 'A', destination: 'VALLAM' }),
      row({ receiverShop: 'B' }),
    ]);
    expect(usage.get(shopKey('THANJAVUR', 'A'))).toBe(2);
    expect(usage.get(shopKey('VALLAM', 'A'))).toBe(1);
    expect(usage.get(shopKey('THANJAVUR', 'B'))).toBe(1);
    expect(usage.get(shopKey('SENGIPATTI', 'A'))).toBeUndefined();
  });
});

describe('reports and business dates', () => {
  const bookings: BookingEntry[] = [
    { ...booking, serialNo: 1, createdAt: 1 },
    {
      ...booking,
      date: '2026-10-12',
      paymentStatus: 'PAID',
      serialNo: 1,
      amount: 300,
      createdAt: 2,
    },
  ];
  const expenses: ExpenseEntry[] = [
    {
      date: '2026-10-12',
      category: 'OFFICE_ASSISTANT',
      amount: 100,
      createdAt: 3,
    },
    { date: '2026-10-13', category: 'DIESEL', amount: 50, createdAt: 4 },
    { date: '2026-11-01', category: 'DIESEL', amount: 999, createdAt: 5 },
  ];
  it('aggregates paid, outstanding, wages and expense-only days within the selected month', () => {
    // No driver cash typed in: he is taken to have brought the day's To-Pay
    expect(monthlyRows('2026-10', bookings, expenses)).toEqual([
      {
        date: '2026-10-11',
        parcels: 5,
        paid: 0,
        toPay: 150,
        driver: 150,
        unpaid: 0,
        expenses: 0,
        net: 150,
      },
      {
        date: '2026-10-12',
        parcels: 5,
        paid: 300,
        toPay: 0,
        driver: 0,
        unpaid: 0,
        expenses: 100,
        net: 200,
      },
      {
        date: '2026-10-13',
        parcels: 0,
        paid: 0,
        toPay: 0,
        driver: 0,
        unpaid: 0,
        expenses: 50,
        net: -50,
      },
    ]);
    expect(reportTotals(bookings, expenses.slice(0, 2))).toEqual({
      parcels: 10,
      paid: 300,
      toPay: 150,
      driver: 150,
      unpaid: 0,
      expenses: 150,
      net: 300,
    });
  });
  it('counts the driver cash typed at the night settlement, and leaves out shops that did not pay', () => {
    const day: BookingEntry[] = [
      { ...booking, uuid: 'a', serialNo: 1, amount: 100, createdAt: 1 },
      { ...booking, uuid: 'b', serialNo: 2, amount: 40, createdAt: 2 },
      { ...booking, uuid: 'c', serialNo: 3, amount: 500, paymentStatus: 'PAID', createdAt: 3 },
    ];
    const marked = { ...emptySettlement(booking.date), unpaid: ['b'] };
    // Shop b did not pay, so the driver should bring 100
    expect(driverExpected(day, marked)).toBe(100);
    expect(reportTotals(day, [], [marked])).toMatchObject({ driver: 100, unpaid: 40, net: 600 });
    // He brought 90: that is what counts
    const typed = { ...marked, driverCash: 90 };
    expect(driverCashOf(day, typed)).toBe(90);
    expect(reportTotals(day, [], [typed]).net).toBe(590);
  });
  it('keeps one settlement row per day, with the same uuid on every phone', async () => {
    expect(settlementUuid('2026-10-16')).toBe('00000000-0000-4000-9000-000020261016');
    await Promise.all([
      updateSettlement('2026-10-16', () => ({ driverCash: 500 })),
      updateSettlement('2026-10-16', (s) => ({ unpaid: [...s.unpaid, 'x'] })),
    ]);
    const rows = await db.settlements.toArray();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ driverCash: 500, unpaid: ['x'] });
  });
  it('lists earlier unpaid To-Pay as pending until a later night collects it', () => {
    const owed: BookingEntry[] = [
      { ...booking, uuid: 'a', date: '2026-10-11', serialNo: 2, createdAt: 1 },
      { ...booking, uuid: 'b', date: '2026-10-10', serialNo: 1, createdAt: 2 },
      // Marked not paid, then ticked paid in the notebook: no longer owed
      { ...booking, uuid: 'c', date: '2026-10-10', serialNo: 2, paymentStatus: 'PAID', createdAt: 3 },
    ];
    const settlements = [
      { ...emptySettlement('2026-10-10'), unpaid: ['b', 'c'] },
      { ...emptySettlement('2026-10-11'), unpaid: ['a'] },
    ];
    // Oldest first, and a day's own dues only show from the next day on
    expect(pendingDues(owed, settlements, '2026-10-12').map((b) => b.uuid)).toEqual(['b', 'a']);
    expect(pendingDues(owed, settlements, '2026-10-11').map((b) => b.uuid)).toEqual(['b']);
    // Collected on the 12th: gone from the list, and added to that night's driver cash
    const collected = {
      ...emptySettlement('2026-10-12'),
      oldCollected: [{ uuid: 'b', date: '2026-10-10', receiverShop: 'QA shop', amount: 150 }],
    };
    expect(
      pendingDues(owed, [...settlements, collected], '2026-10-13').map((b) => b.uuid),
    ).toEqual(['a']);
    expect(driverExpected([], collected)).toBe(150);
  });
  it('exports Tamil, quotes, commas, newlines and formula-like names safely', () => {
    expect(
      csvDocument([
        ['தமிழ் "கடை",\nபெயர்', '=1+1', '+shop', '@shop', 150, -50],
      ]),
    ).toBe(
      '\uFEFF"தமிழ் ""கடை"",\nபெயர்","\'=1+1","\'+shop","\'@shop","150","-50"',
    );
  });
  it('keeps night bookings on the previous local business day until 5 AM', () => {
    expect(businessToday(new Date(2026, 9, 11, 4, 59))).toBe('2026-10-10');
    expect(businessToday(new Date(2026, 9, 11, 5, 0))).toBe('2026-10-11');
    expect(shiftISODate('2026-01-01', -1)).toBe('2025-12-31');
  });
  it('keeps Tamil and English translation keys identical', () => {
    expect(Object.keys(translations.ta).sort()).toEqual(
      Object.keys(translations.en).sort(),
    );
  });
});
