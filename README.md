# LorryLedger (லாரி லெட்ஜர்)

[![Tests](https://github.com/elavarasanQA29/Lorry-Booking-office-Ledger/actions/workflows/tests.yml/badge.svg)](https://github.com/elavarasanQA29/Lorry-Booking-office-Ledger/actions/workflows/tests.yml)

A mobile-first ledger app for a lorry booking office: take parcel bookings through the day, load the lorry at 4 AM, and balance the cash drawer at night. Tamil first, English on a switch, and it keeps working with no internet.

> This is the public, portfolio copy of an app built for a real booking office on the Trichy ⇄ Thanjavur route. The business name, shops, staff and phone numbers here are made up.

---

## What it does

The app follows the three stages of the office's day:

1. **Booking (10:00 AM – 4:00 AM)**: one-tap bookings for regular shops, three route towns, a UPI-style number pad, paid / to-pay tracking.
2. **Loading (4:00 AM)**: the driver's **"தபால்" (Tabhal)** delivery sheet and the loadmen's wages.
3. **Night settlement**: the driver returns with the to-pay cash; diesel and other expenses come off, and the app balances the **கல்லா இருப்பு (cash in hand)**.

Also: shop, goods and staff lists (masters), pending dues, daily and monthly reports (print or CSV), tap-to-call, voice input, light and dark themes.

## Tech stack

| Area | Used |
|---|---|
| App | React 19, TypeScript, Vite, Tailwind CSS |
| Storage | IndexedDB through Dexie: every change is saved on the phone first |
| Cloud backup (optional) | Supabase; rows sync by `uuid`, deletes stay deleted across phones |
| Install | PWA (works offline, installs from the browser) and an Android APK through Capacitor |
| Tests | Vitest (unit and integration), Playwright (end-to-end and API) |
| CI | GitHub Actions runs the unit and Playwright tests on every push, and builds a signed APK when a version tag is pushed |

## Testing

The [`testing/`](testing/) folder holds written test cases and the Playwright code that automates them. Every test title starts with its case ID, so a failure points straight to its row in the test-case document.

| Suite | Test cases | Automation |
|---|---|---|
| Smoke | [01-smoke-test-cases.md](testing/test-cases/01-smoke-test-cases.md) | [smoke.spec.ts](testing/tests/smoke.spec.ts) |
| API (cloud backup contract) | [02-api-test-cases.md](testing/test-cases/02-api-test-cases.md) | [api-sync.spec.ts](testing/tests/api-sync.spec.ts) against a mocked Supabase, [api-live.spec.ts](testing/tests/api-live.spec.ts) against a real one (opt-in) |
| Exploratory | [03-exploratory-test-cases.md](testing/test-cases/03-exploratory-test-cases.md) | [exploratory.spec.ts](testing/tests/exploratory.spec.ts), [booking-write-recovery.spec.ts](testing/tests/booking-write-recovery.spec.ts) |
| Equivalence partitioning | [04-equivalence-partitioning.md](testing/test-cases/04-equivalence-partitioning.md) | [equivalence-partitioning.spec.ts](testing/tests/equivalence-partitioning.spec.ts) |
| Boundary value analysis | [05-boundary-value-analysis.md](testing/test-cases/05-boundary-value-analysis.md) | [boundary-value-analysis.spec.ts](testing/tests/boundary-value-analysis.spec.ts) |
| Decision table (night settlement) | [06-decision-table-settlement.md](testing/test-cases/06-decision-table-settlement.md) | [decision-table.spec.ts](testing/tests/decision-table.spec.ts) |
| State transition | [07-state-transition.md](testing/test-cases/07-state-transition.md) | [state-transition.spec.ts](testing/tests/state-transition.spec.ts) |
| Reports and Tabhal | [08-reports-and-tabhal.md](testing/test-cases/08-reports-and-tabhal.md) | [reports-and-tabhal.spec.ts](testing/tests/reports-and-tabhal.spec.ts) |

Bugs found and fixed through these tests are listed in [testing/README.md](testing/README.md).

## Run it

```bash
npm install
npm run dev
```

The app opens on http://localhost:3000 and starts empty: add a shop under Masters, then make a booking.

Unit and integration tests:

```bash
npm test
```

Playwright tests (first time: `npm install` and `npx playwright install chromium` inside `testing/`):

```bash
cd testing
npm test
```

## Cloud backup (optional)

Without any setup the app keeps everything on the device. To turn on the backup, create your own Supabase project, run [`supabase/schema.sql`](supabase/schema.sql) in its SQL editor, and put the project's address and publishable key in a file named `.env.local`:

```
VITE_SUPABASE_URL=https://YOUR-PROJECT.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

## Design notes

1. [Project overview and business context](docs/01-project-overview.md)
2. [UX and mobile workflow](docs/02-ux-and-mobile-workflow.md)
3. [Data schema and requirements](docs/03-data-schema-and-requirements.md)
4. [Tech stack and architecture](docs/04-tech-stack-and-architecture.md)
5. [Step-by-step roadmap](docs/05-step-by-step-roadmap.md)
