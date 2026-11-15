import 'fake-indexeddb/auto';
import { beforeEach, afterAll, describe, expect, it, vi } from 'vitest';
import { db } from '../db';
import { deleteRow, fullSync, pushRow } from './sync';
import { emptySettlement } from './settlement';

// An in-memory stand-in for the Supabase backup, with a switch to go offline
const cloud = vi.hoisted(() => {
  type Row = Record<string, unknown> & { uuid: string };
  const tables = new Map<string, Map<string, Row>>();
  // noClosedColumn: a backup set up before settlements had their `closed` column
  const state = { offline: false, refuseDeletes: false, noClosedColumn: false, signedOut: false };
  const rowsOf = (name: string) => {
    if (!tables.has(name)) tables.set(name, new Map());
    return tables.get(name)!;
  };
  const offline = () => ({ data: null, error: { message: 'Failed to fetch' } });
  const client = {
    // Signed in: the sync refuses to run without a session
    auth: { getSession: async () => ({ data: { session: state.signedOut ? null : {} } }) },
    from: (name: string) => ({
      select: () => ({
        order: () => ({
          range: async (from: number, to: number) =>
            state.offline
              ? offline()
              : {
                  data: [...rowsOf(name).values()]
                    .sort((a, b) => (a.uuid < b.uuid ? -1 : 1))
                    .slice(from, to + 1),
                  error: null,
                },
        }),
      }),
      upsert: async (payload: Row[]) => {
        if (state.offline) return offline();
        if (state.noClosedColumn && payload.some((row) => 'closed' in row))
          return {
            error: {
              code: 'PGRST204',
              message: `Could not find the 'closed' column of '${name}' in the schema cache`,
            },
          };
        for (const row of payload) rowsOf(name).set(row.uuid, { ...rowsOf(name).get(row.uuid), ...row });
        return { error: null };
      },
      delete: () => ({
        eq: async (_column: string, uuid: string) => {
          if (state.offline) return offline();
          if (state.refuseDeletes)
            return { status: 403, error: { code: '42501', message: 'permission denied for table ' + name } };
          rowsOf(name).delete(uuid);
          return { error: null };
        },
      }),
    }),
  };
  return { tables, state, rowsOf, client };
});

vi.mock('./supabaseClient', () => ({
  isSupabaseConfigured: true,
  getSupabase: () => cloud.client,
}));

const expense = (uuid: string) => ({ uuid, date: '2026-10-17', category: 'DIESEL' as const, amount: 100, createdAt: 1 });

beforeEach(async () => {
  cloud.tables.clear();
  cloud.state.offline = false;
  cloud.state.refuseDeletes = false;
  cloud.state.noClosedColumn = false;
  cloud.state.signedOut = false;
  await db.open();
  await db.transaction('rw', db.tables, async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });
});
afterAll(async () => {
  await db.delete();
});

describe('signed out', () => {
  it('does not sync, so the rows the backup no longer shows stay on this phone', async () => {
    await db.expenses.add(expense('a'));
    await fullSync();
    // Signed out, the backup's rules show this phone none of its rows
    cloud.state.signedOut = true;
    cloud.tables.clear();
    const states: string[] = [];
    await fullSync((s) => states.push(s));
    expect(states.at(-1)).toBe('error');
    expect(await db.expenses.count()).toBe(1);
  });
});

describe('cloud sync deletes', () => {
  it('starts a new phone empty, with no sample shops, goods or staff', async () => {
    await fullSync();
    expect(await db.receivers.count()).toBe(0);
    expect(await db.goods.count()).toBe(0);
    expect(await db.staff.count()).toBe(0);
    expect(cloud.rowsOf('receivers').size).toBe(0);
  });

  it('keeps a row deleted while offline deleted, here and in the backup', async () => {
    const id = await db.expenses.add(expense('a'));
    await fullSync();
    expect(cloud.rowsOf('expenses').has('a')).toBe(true);
    cloud.state.offline = true;
    await db.expenses.delete(id);
    await deleteRow('expenses', 'a').catch(() => {});
    cloud.state.offline = false;
    await fullSync();
    expect(await db.expenses.count()).toBe(0);
    expect(cloud.rowsOf('expenses').has('a')).toBe(false);
  });

  it('removes a row deleted on another phone instead of uploading it again', async () => {
    await db.expenses.add(expense('a'));
    await fullSync();
    cloud.rowsOf('expenses').delete('a');
    await fullSync();
    expect(await db.expenses.count()).toBe(0);
    expect(cloud.rowsOf('expenses').has('a')).toBe(false);
  });

  it('backs up a closed day, and keeps it closed on a backup without the closed column', async () => {
    const day = { ...emptySettlement('2026-10-17'), driverCash: 500, closed: true };
    const uuid = day.uuid as string;
    await db.settlements.add(day);
    await fullSync();
    expect(cloud.rowsOf('settlements').get(uuid)?.closed).toBe(true);

    cloud.tables.clear();
    await db.settlements.clear();
    await db.cloudRows.clear();
    cloud.state.noClosedColumn = true;
    await db.settlements.add({ ...day });
    await fullSync();
    await fullSync();
    // The rest of the row still reaches the backup, and the phone keeps the day closed
    expect(cloud.rowsOf('settlements').get(uuid)?.driver_cash).toBe(500);
    expect((await db.settlements.where('uuid').equals(uuid).first())?.closed).toBe(true);
  });

  it('uploads a row made here that the backup has never had', async () => {
    await fullSync();
    await db.expenses.add(expense('new'));
    await fullSync();
    expect(await db.expenses.count()).toBe(1);
    expect(cloud.rowsOf('expenses').has('new')).toBe(true);
  });

  it('keeps a row put back with undo before the delete reached the backup', async () => {
    const id = await db.expenses.add(expense('a'));
    await fullSync();
    cloud.state.offline = true;
    const row = (await db.expenses.get(id))!;
    await db.expenses.delete(id);
    await deleteRow('expenses', 'a').catch(() => {});
    await db.expenses.put(row);
    await pushRow('expenses', 'a').catch(() => {});
    cloud.state.offline = false;
    await fullSync();
    expect(await db.expenses.count()).toBe(1);
    expect(cloud.rowsOf('expenses').has('a')).toBe(true);
  });

  it('carries on syncing when the backup refuses a delete, without bringing the row back', async () => {
    const id = await db.expenses.add(expense('a'));
    await fullSync();
    cloud.state.refuseDeletes = true;
    await db.expenses.delete(id);
    await deleteRow('expenses', 'a');
    // Saved on another phone
    cloud.rowsOf('expenses').set('b', expense('b'));
    const states: string[] = [];
    await fullSync((s) => states.push(s));
    expect(states).toEqual(['syncing', 'idle']);
    expect((await db.expenses.toArray()).map((r) => r.uuid)).toEqual(['b']);
    expect(cloud.rowsOf('expenses').has('a')).toBe(true);
    expect(await db.deletions.count()).toBe(1);
  });

  it('sends a refused delete again once the backup allows deletes', async () => {
    const id = await db.expenses.add(expense('a'));
    await fullSync();
    cloud.state.refuseDeletes = true;
    await db.expenses.delete(id);
    await deleteRow('expenses', 'a');
    await fullSync();
    cloud.state.refuseDeletes = false;
    await fullSync();
    expect(cloud.rowsOf('expenses').has('a')).toBe(false);
    expect(await db.deletions.count()).toBe(0);
    expect(await db.expenses.count()).toBe(0);
  });

  it('keeps a delete queued when the network fails', async () => {
    const id = await db.expenses.add(expense('a'));
    await fullSync();
    cloud.state.offline = true;
    await db.expenses.delete(id);
    await expect(deleteRow('expenses', 'a')).rejects.toBeTruthy();
    const states: string[] = [];
    await fullSync((s) => states.push(s));
    expect(states.at(-1)).toBe('error');
    expect(await db.deletions.count()).toBe(1);
  });

  it('pulls every row of a table bigger than one page', async () => {
    for (let i = 0; i < 1005; i++) {
      const uuid = `u${String(i).padStart(4, '0')}`;
      cloud.rowsOf('expenses').set(uuid, { uuid, date: '2026-10-17', category: 'DIESEL', amount: 1 });
    }
    await fullSync();
    expect(await db.expenses.count()).toBe(1005);
    // A second sync deletes nothing on this phone
    await fullSync();
    expect(await db.expenses.count()).toBe(1005);
  });
});
