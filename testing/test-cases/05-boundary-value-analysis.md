# 05 · Boundary Value Analysis (BVA) Test Cases

**Idea:** bugs hide at the edges. For each limit, test the value just below it, on it and
just above it (min−1, min, min+1 … max−1, max, max+1).

**Automated in:** [`tests/boundary-value-analysis.spec.ts`](../tests/boundary-value-analysis.spec.ts) · run with `npm run test:bva`

## Boundaries found in the app

| Field / rule | Lower edge | Upper edge | Where it comes from |
|---|---|---|---|
| Quantity | 1 (0 snaps back to 1, minus disabled at 1) | 5 digits = 99999 | `NumberField min={1} maxDigits={5}` |
| Rate per item | ₹1 (₹0 refused) | 6 digits = ₹999999 | `maxDigits={6}`, total must be > 0 |
| Lump sum | ₹1 (₹0 refused) | 7 digits = ₹9999999 | default `maxDigits = 7` |
| Expense amount | ₹1 (₹0 refused) | 7 digits | default `maxDigits = 7` |
| Driver cash vs To-Pay | To-Pay − 1 | To-Pay + 1 | difference 0 = balanced |
| Business day | 04:59:59 → yesterday | 05:00:00 → today | `businessToday()` |
| Calendar | month end, year end, 28/29 Feb | — | `shiftISODate()` |
| Year in the date strip | 31 Dec (no year) | 1 Jan next year (year shown) | `sameYear` |
| Monthly report | 1st of month (in) | last day (in), next 1st (out) | `date.startsWith('YYYY-MM-')` |
| Serial number | first of the day = 1 | next = highest + 1 | `saveBooking()` |
| Note tab badge | 1 | 99 → "99", 100 → "99+" | `NavigationTabs` |
| Undo bar | visible at 0–5 s | gone at 6 s | `setTimeout(…, 6000)` |

## Test cases

| ID | Boundary | Values tried | Expected result |
|---|---|---|---|
| BVA-01 | Quantity min | 0, 1, 2, back to 1 | 0 → 1 on leaving; minus disabled at 1, enabled at 2 |
| BVA-02 | Quantity max | 99999, 123456 | 99999 kept; 6th digit dropped → 12345 |
| BVA-03 | Quantity max via +50 | 99950 + 50 | Stops at 99999 (was BUG-02, fixed 15 Oct 2026) |
| BVA-04 | Rate min | ₹0, ₹1 | ₹0 → "Please enter a valid freight amount!"; ₹1 → "= ₹1", saved |
| BVA-05 | Rate max | 999999, 1234567 | 999999 kept; 7th digit dropped → 123456 |
| BVA-06 | Lump sum min/max | ₹0, 99999999, ₹1 | ₹0 refused; 8 digits → 9999999; ₹1 saved |
| BVA-07 | Largest total | 99999 × ₹999999 | Stored 99,998,900,001; shown "₹99,99,89,00,001" (Indian grouping) |
| BVA-08 | Expense min/max | ₹0, 12345678, ₹1 | ₹0 `aria-invalid`; 8 digits → 1234567; ₹1 saved |
| BVA-09 ×4 | Driver cash around ₹500 To-Pay | ₹0, ₹499, ₹500, ₹501 | "₹500 short", "₹1 short", "Accounts Balanced!", "₹1 extra"; drawer = cash typed |
| BVA-10 | Drawer below zero | ₹1000 diesel, no takings | "−₹1,000" (proper minus sign) |
| BVA-11 ×4 | Business day change at 5 AM | 00:00:00, 04:59:59, 05:00:00, 23:59:59 on 15 Oct | 14 Oct, 14 Oct, 15 Oct, 15 Oct |
| BVA-12 ×5 | Next/Prev Day across edges | 31 Oct, 31 Dec, 28 Feb 2028, 29 Feb 2028, 28 Feb 2027 | 1 Nov, 1 Jan 2027, 29 Feb, 1 Mar, 1 Mar — and Prev Day goes back |
| BVA-13 | Year shown | 31 Dec 2026 → 1 Jan 2027 | No "2026" on 31 Dec; "2027" on 1 Jan |
| BVA-14 | Monthly report edges | Paid bookings on 30 Sep, 1 Oct, 31 Oct, 1 Nov | October CSV has 1 Oct and 31 Oct only; Counter Cash 110 |
| BVA-15 | Serial per date | 2 bookings today, 1 tomorrow | #1, #2 today; #1 tomorrow |
| BVA-16 | Serial after delete | #1, #2 → delete #1 → new | New one is #3 (never reuses a number on the page) |
| BVA-17 ×3 | Badge | 1, 99, 100 entries | "1", "99", "99+" |
| BVA-18 | Undo timer | 0 s, 5 s, 6 s+ | Visible, still visible, gone |
