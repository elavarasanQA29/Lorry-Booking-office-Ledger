# 08 · Reconciliation Testing — Tabhal Sheet and Reports

**Idea:** the same money is shown in several places (Note totals, the Accounts drawer, the
driver's Tabhal sheet, the daily report, the monthly report and the CSV file). *Reconciliation*
means checking that every place gives the **same** figure for the same thing. If two screens
disagree, one of them is wrong, and the owner cannot trust either.

**Automated in:** `tests/reports-and-tabhal.spec.ts` (written in phase 2) · run with `npm run test:rec`

## Test data

| Day | # | Shop | Town | Goods | Qty × Rate | Amount | Payment |
|---|---|---|---|---|---|---|---|
| 14 Oct | 1 | Siva Traders | Sengipatti | Rice Bag | 10 × ₹30 | ₹300 | To-Pay, marked "Not paid" |
| 14 Oct | 2 | Raja Agencies | Thanjavur | Carton Box | 5 × ₹40 | ₹200 | Paid |
| 15 Oct | 1 | Raja Agencies | Thanjavur | Carton Box | 10 × ₹40 | ₹400 | Paid |
| 15 Oct | 2 | Cauvery Spares & Steel | Thanjavur | Iron & Steel | Lump Sum | ₹250 | To-Pay |
| 15 Oct | 3 | Balaji Stores | Vallam | Rice Bag | 5 × ₹30 | ₹150 | To-Pay |

Expenses: 14 Oct Diesel ₹100 · 15 Oct Toll / Other ₹100 and Driver Batta ₹600.

Figures worked out by hand from that data:

| | 14 Oct | 15 Oct |
|---|---|---|
| Total Items | 15 | 16 |
| Counter Cash | ₹200 | ₹400 |
| To-Pay Due | ₹300 | ₹400 |
| Driver Returned Cash | ₹0 | ₹400 |
| Not paid (pending) | ₹300 | ₹0 |
| Total Expenses | ₹100 | ₹700 |
| Net cash (drawer) | ₹100 | ₹100 |

## A. Tabhal — the driver's delivery sheet

| ID | What is checked | Steps | Expected result |
|---|---|---|---|
| REC-01 | Empty day | Note → Tabhal on a day with no bookings and no dues | Total Items 0, To collect ₹0, Old dues to collect ₹0, the "No bookings recorded…" line, Total to collect ₹0 |
| REC-02 | Route order | Open the Tabhal for 15 Oct | Towns appear in the lorry's order: Sengipatti, Vallam, Thanjavur; a town with nothing to do is left out |
| REC-03 | Paid vs To-Pay rows | 15 Oct Tabhal, Thanjavur table | Raja Agencies shows "Paid" (no amount to collect); Cauvery shows ₹250 |
| REC-04 | Header totals | 15 Oct Tabhal | Total Items 16; To collect ₹400 (To-Pay only, the ₹400 Paid is not in it) |
| REC-05 | Old dues ride along | 15 Oct Tabhal | Sengipatti section lists Siva Traders under "Old dues to collect" with "14 Oct · #1" and ₹300; Old dues to collect ₹300 |
| REC-06 | Town subtotal | 15 Oct Tabhal | Sengipatti "To collect: ₹300", Vallam ₹150, Thanjavur ₹250 |
| REC-07 | Grand total | 15 Oct Tabhal | Total to collect ₹700 = ₹400 today + ₹300 old |
| REC-08 | Tabhal = Accounts | Compare 15 Oct Tabhal with Accounts | Tabhal "To collect" ₹400 = Accounts "Driver should bring" ₹400; Tabhal old dues ₹300 = "Pending dues" ₹300 |
| REC-09 | A collected due leaves the sheet | Collect Siva Traders' due on 15 Oct, reopen the Tabhal | No old-dues table; Old dues to collect ₹0; Total to collect ₹400 |
| REC-10 | Sheet language | App in English → Tabhal → தமிழ் | Sheet headings and shop names in Tamil; the app behind it stays in English; figures unchanged |
| REC-11 | Print | Tabhal → Print / Save as PDF | The phone/browser print opens once with the sheet on the page |
| REC-12 | Earlier day's sheet | Go to 14 Oct → Tabhal | Only 14 Oct's two parcels; no old dues (nothing was owed before 14 Oct); Total to collect ₹300 |

## B. Daily report

| ID | What is checked | Steps | Expected result |
|---|---|---|---|
| REC-13 | Summary figures | 15 Oct → Reports & Print | Total Items 16, Counter Cash ₹400, To-Pay Due ₹400, Driver Returned Cash ₹400, Not paid (pending) ₹0, Total Expenses ₹700 |
| REC-14 | Report = Accounts drawer | Compare with Accounts | "Net received cash" ₹100 = "Net Cash Expected in Drawer" ₹100 |
| REC-15 | Report = Note totals | Compare with the Note page | Total Items, Counter Cash and To-Pay Due are the same on both |
| REC-16 | Booking table | 15 Oct report | 3 rows in serial order; the Lump Sum row shows "load" in the Rate column; footer Total: 16 items, ₹800 freight |
| REC-17 | Expense breakdown | 15 Oct report | Driver Batta ₹600, Toll / Other ₹100, the other three ₹0; the five lines add up to Total Expenses ₹700 |
| REC-18 | Not-paid day | 14 Oct report | Driver Returned Cash ₹0, Not paid (pending) ₹300, Net received cash ₹100 (the unpaid ₹300 is **not** counted as received) |
| REC-19 | Driver hands over less | On 15 Oct type driver cash 350, open the report | Driver Returned Cash ₹350; Net received cash ₹50; same as the Accounts drawer |
| REC-20 | Old due collected tonight | Collect Siva Traders on 15 Oct, open the report | Driver Returned Cash ₹700; Net received cash ₹400; same as the Accounts drawer |
| REC-21 | Report language | App in English → report → தமிழ் | Headings in Tamil, shop and goods names in Tamil; figures unchanged |
| REC-22 | Empty day | Report on a day with nothing | All figures 0 / ₹0; the "No bookings recorded…" line; no table footer |

## C. Monthly report

| ID | What is checked | Steps | Expected result |
|---|---|---|---|
| REC-23 | One row per active day | Reports → Monthly Report (October 2026) | Two rows: 2026-10-14 and 2026-10-15, in date order; no rows for empty days |
| REC-24 | Row figures | Read the two rows | 14 Oct: 15, ₹200, ₹300, ₹0, ₹100, ₹100 · 15 Oct: 16, ₹400, ₹400, ₹400, ₹700, ₹100 |
| REC-25 | Footer = sum of rows | Read the Total row | 31 items, ₹600, ₹700, ₹400, ₹800, net ₹200 |
| REC-26 | Monthly row = that day's daily report | Compare each row's net with the daily report of the same date | Same net cash for 14 Oct and for 15 Oct |
| REC-27 | A day with only an old due | Collect Siva Traders' due on 16 Oct (no bookings that day) | Monthly report gets a 2026-10-16 row: 0 items, Driver Returned ₹300, net ₹300; month net ₹500 |
| REC-28 | The due is counted once in the month | After REC-27 | The ₹300 appears once in the month's Driver Returned Cash (on 16 Oct), not also on 14 Oct |
| REC-29 | A day with only an expense | Add Diesel ₹1000 on 20 Oct, nothing else | Row 2026-10-20: 0 items, expenses ₹1,000, net −₹1,000 (proper minus sign) |
| REC-30 | Another month is empty | Pick September 2026 | No rows, the "No bookings recorded…" line, all figures ₹0 |

## D. CSV export

| ID | What is checked | Steps | Expected result |
|---|---|---|---|
| REC-31 | Daily CSV = screen | 15 Oct → Download Excel/CSV | File `ALS_Daily_en_2026-10-15.csv`; 3 booking rows; summary lines Total Items 16, Counter Cash 400, To-Pay Due 400, Driver Returned Cash 400, Not paid (pending) 0, Total Expenses 700, Net received cash 100 |
| REC-32 | Monthly CSV = screen | Monthly → Download Excel/CSV | File `ALS_Monthly_en_2026-10.csv`; one line per day with the REC-24 figures; summary net 200 |
| REC-33 | CSV in Tamil | Report language தமிழ் → download | File name has `_ta_`; headings in Tamil; Tamil text reads correctly (file starts with a UTF-8 BOM) |

## Not covered here (and why)

- **Offline / install (PWA):** the tests run against the development server, which does not start
  the service worker, so "works with no internet" cannot be proved this way. Saving while the cloud
  is unreachable is already covered by API-13, API-14 and API-17.
- **Formula injection and month edges in the CSV:** already covered by EXP-11 and BVA-14.
