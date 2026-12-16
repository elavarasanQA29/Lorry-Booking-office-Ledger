# LorryLedger Testing (Playwright)

Test cases and Playwright automation for **LorryLedger**, written around the office's real day:

```
New Booking ──► Note (ledger) ──► Accounts (expenses + night drawer) ──► Reports
     ▲                                                     
     └── Masters (shops, goods, staff) feed the booking form and the wages list
Everything is saved on the phone first; a Supabase cloud backup copies it when set up.
```

## What is in this folder

```
testing/
├── test-cases/                         ← the written test cases (read these first)
│   ├── 01-smoke-test-cases.md          10 cases – is the build usable at all?
│   ├── 02-api-test-cases.md            14 contract + 6 live cases – the cloud backup API
│   ├── 03-exploratory-test-cases.md    6 charters, session notes, bugs and observations
│   ├── 04-equivalence-partitioning.md  partition tables + 23 cases
│   ├── 05-boundary-value-analysis.md   boundary table + 18 cases
│   ├── 06-decision-table-settlement.md 12 rules + 14 cases – the night cash drawer
│   ├── 07-state-transition.md          3 state diagrams + 36 cases – dues, the day, wages
│   └── 08-reports-and-tabhal.md        33 cases – Tabhal, reports and CSV agree
├── tests/                              ← the Playwright code
│   ├── smoke.spec.ts
│   ├── api-sync.spec.ts                API contract, against a mocked Supabase
│   ├── api-live.spec.ts                API against a real Supabase (opt-in)
│   ├── exploratory.spec.ts
│   ├── booking-write-recovery.spec.ts  failed saves, failed edits and safe retries
│   ├── equivalence-partitioning.spec.ts
│   ├── boundary-value-analysis.spec.ts
│   ├── decision-table.spec.ts
│   ├── state-transition.spec.ts
│   ├── reports-and-tabhal.spec.ts
│   └── support/
│       ├── app.ts                      shared steps: openApp, createBooking, addExpense …
│       ├── ledger.ts                   seeds a whole ledger; settlement, Tabhal, report, CSV steps
│       └── mockSupabase.ts             fake Supabase REST API that records every request
├── playwright.config.ts                starts the app twice (plain + with mock cloud)
├── vite.sync-mock.config.ts            Vite config for the mock-cloud copy
└── package.json
```

Every test title starts with its case ID (`SMK-03`, `EP-11`, `BVA-09` …) so a failure points
straight to the row in `test-cases/`.

## First-time setup

```bash
cd testing
npm install
npx playwright install chromium
```

The app's own dependencies must be installed too (`npm install` in the project root), because the
tests start the app's Vite dev server themselves on ports 5181 and 5182.

## Running

| Command (inside `testing/`) | Runs |
|---|---|
| `npm test` | everything |
| `npm run test:smoke` | smoke only (~30 s) |
| `npm run test:api` | API contract tests (+ live ones if configured) |
| `npm run test:exploratory` | exploratory checks |
| `npm run test:ep` | equivalence partitioning |
| `npm run test:bva` | boundary value analysis |
| `npm run test:dt` | decision table (night settlement) |
| `npm run test:st` | state transitions |
| `npm run test:rec` | reconciliation (Tabhal, reports, CSV) |
| `npm run test:headed` | everything, with the browser visible |
| `npm run report` | open the last HTML report |

Live API tests need a **test** Supabase project (never the real backup):

```bash
SUPABASE_URL=https://your-test-project.supabase.co SUPABASE_KEY=sb_publishable_xxx npm run test:api
```

## How the tests are set up

- **Phone-sized**: Pixel 7 screen, Indian time zone, clock fixed at 15 Oct 2026 10:00 AM so dates never drift.
- **Fresh phone every test**: each test gets an empty browser profile. The app adds no sample data,
  so `openApp` writes the shops, goods and staff a test needs straight into the phone database
  (`TEST_MASTERS` in `tests/support/app.ts`: 6 shops, 9 goods types, 3 staff); `masters: null`
  keeps the phone empty, like a real first install.
- **English for readability**: most tests switch the app to English first; the Tamil default is
  checked in its own tests.
- **Known bugs** use `test.fail()`. They show as `x` (expected failure) and count as passing. When a bug
  is fixed the test turns red — that is the signal to delete its `test.fail(...)` line.

## Latest run (14 Nov 2026, app 2.3.0)

202 tests: 196 passed, 6 skipped (live API, no keys given), 0 failed; the app's own unit tests
(`npm test` in the project root) 30 passed. BUG-07 and BUG-08 were found and fixed the same day;
ST-12 and ST-13 now run as normal tests. The 80 new decision-table, state-transition and
reconciliation tests also passed 3 runs in a row (`--repeat-each=3`), so none is flaky.

Earlier run (17 Oct 2026, app 2.2.0): 116 passed, 6 skipped; BUG-06 was open then and is fixed since
9 Nov 2026, see [02-api-test-cases.md](test-cases/02-api-test-cases.md).

## Bugs found so far

BUG-01 to BUG-05 are fixed (15 Oct 2026); their checks now run as normal tests. BUG-06 is fixed
(9 Nov 2026) and API-10 now runs as a normal test too.

| ID | Severity | Summary | Status |
|---|---|---|---|
| BUG-01 | Minor | Loadmen Wages starts at ₹600, but choosing it again gives ₹700 | Fixed |
| BUG-02 | Minor | +10 / +25 / +50 push the quantity past the 5-digit limit (e.g. 100005) | Fixed |
| BUG-03 | Major | A shop added twice with the same details silently disappears when the app is reopened | Fixed (second add is refused) |
| BUG-04 | Minor | Staff names in the 1-tap wages list are not translated | Fixed |
| BUG-05 | Major (setup) | `supabase/schema.sql` uses camelCase columns; the app sends snake_case | Fixed |
| BUG-06 | Major | A delete the cloud backup refuses (403) stays queued and stops every later sync before it pulls | Fixed (API-10) |
| BUG-07 | Major | An old due collected on a later night is counted again if its shop is switched back to "Paid" on its own day | Fixed (ST-12: the switch is locked, "Collected 15 Oct") |
| BUG-08 | Major | An old due collected on a later night is counted again if "Mark Paid" is tapped on its own day's Note | Fixed (ST-13: "Mark Paid" replaced by "Collected 15 Oct") |
| BUG-09 | Major | Editing a collected booking to Paid counts the payment twice; deleting the booking leaves a collection without its source | Fixed (ST-34) |
| BUG-10 | Minor | A closed day's Note shows To-Pay instead of a later collection date | Fixed (ST-35) |
| BUG-11 | Major | Undo immediately after closing a day changes its locked cash balance | Fixed (ST-36) |
| BUG-12 | Major | A failed shop write can leave behind a booking or edit despite the error message | Fixed (RECOVERY-01 and RECOVERY-02) |

Details and steps to reproduce: BUG-01 to BUG-05 in
[`test-cases/03-exploratory-test-cases.md`](test-cases/03-exploratory-test-cases.md), BUG-07 to BUG-11 in
[`test-cases/07-state-transition.md`](test-cases/07-state-transition.md).

For BUG-12 see [booking write recovery](test-cases/03-exploratory-test-cases.md#booking-write-recovery).
