import type { Page, Request, Route } from '@playwright/test';

// A stand-in for the Supabase REST API (PostgREST) the app backs up to.
// Every request the app makes is recorded, and the "cloud" tables can be pre-filled
// or told to fail, so the API tests can check exactly what goes over the wire.

export type Table = 'bookings' | 'expenses' | 'receivers' | 'goods' | 'staff';

export interface RecordedCall {
  method: string;
  table: string;
  query: URLSearchParams;
  headers: Record<string, string>;
  body: unknown;
}

type Override = (call: RecordedCall, route: Route) => Promise<boolean> | boolean;

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS',
  'access-control-expose-headers': 'content-range',
};

export class MockSupabase {
  readonly calls: RecordedCall[] = [];
  readonly cloud: Record<Table, Record<string, unknown>[]> = {
    bookings: [],
    expenses: [],
    receivers: [],
    goods: [],
    staff: [],
  };
  private overrides: Override[] = [];

  /** While true the cloud cannot be reached: every request fails and is not recorded. */
  offline = false;

  /** Answer some requests differently (an error, a slow reply). Return true when handled. */
  override(fn: Override) {
    this.overrides.push(fn);
  }

  clearOverrides() {
    this.overrides = [];
  }

  async install(page: Page) {
    await page.route('http://supabase.mock/**', (route) => this.handle(route));
  }

  writes(table: Table, method = 'POST') {
    return this.calls.filter((c) => c.table === table && c.method === method);
  }

  /** Every row the app has upserted into a table, flattened, oldest first. */
  upsertedRows(table: Table) {
    return this.writes(table).flatMap((c) => (Array.isArray(c.body) ? c.body : [c.body])) as Record<string, unknown>[];
  }

  private async handle(route: Route) {
    const request: Request = route.request();
    if (this.offline) return route.abort('internetdisconnected');
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });

    const url = new URL(request.url());
    const table = url.pathname.replace(/^\/rest\/v1\//, '');
    let body: unknown = null;
    try {
      body = request.postDataJSON();
    } catch {
      body = request.postData();
    }
    const call: RecordedCall = {
      method: request.method(),
      table,
      query: url.searchParams,
      headers: await request.allHeaders(),
      body,
    };
    this.calls.push(call);

    for (const fn of this.overrides) if (await fn(call, route)) return;

    const rows = this.cloud[table as Table];
    if (!rows) return json(route, 404, { message: `relation "public.${table}" does not exist`, code: '42P01' });

    switch (call.method) {
      case 'GET': {
        // The app reads a page at a time (`order=uuid.asc&offset=..&limit=..`) until a
        // page comes back empty, as PostgREST answers it
        const sorted = url.searchParams.get('order')?.startsWith('uuid')
          ? [...rows].sort((a, b) => String(a.uuid).localeCompare(String(b.uuid)))
          : rows;
        const offset = Number(url.searchParams.get('offset') ?? 0);
        const limit = url.searchParams.has('limit') ? Number(url.searchParams.get('limit')) : sorted.length;
        return json(route, 200, sorted.slice(offset, offset + limit));
      }
      case 'POST': {
        for (const row of (Array.isArray(body) ? body : [body]) as Record<string, unknown>[]) {
          const at = rows.findIndex((r) => r.uuid === row.uuid);
          if (at >= 0) rows[at] = { ...rows[at], ...row };
          else rows.push(row);
        }
        return route.fulfill({ status: 201, headers: CORS, body: '' });
      }
      case 'DELETE': {
        const uuid = (url.searchParams.get('uuid') ?? '').replace(/^eq\./, '');
        const at = rows.findIndex((r) => r.uuid === uuid);
        if (at >= 0) rows.splice(at, 1);
        return route.fulfill({ status: 204, headers: CORS, body: '' });
      }
      default:
        return route.fulfill({ status: 204, headers: CORS, body: '' });
    }
  }
}

export function json(route: Route, status: number, data: unknown) {
  return route.fulfill({
    status,
    headers: { ...CORS, 'content-type': 'application/json' },
    body: JSON.stringify(data),
  });
}
