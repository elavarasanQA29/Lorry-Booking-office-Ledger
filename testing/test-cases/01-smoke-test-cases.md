# 01 · Smoke Test Cases

**Purpose:** a fast "is this build fit to put on the office phone?" check. One pass through every screen of the office day: open the app → book a parcel → tick it paid → record an expense → settle the drawer → add a shop → print the report.

**When to run:** after every build, before the APK is shared. Takes about 30 seconds.
**Automated in:** [`tests/smoke.spec.ts`](../tests/smoke.spec.ts) · run with `npm run test:smoke`

**Common setup for every case**
- Fresh phone (empty IndexedDB). The app adds no sample data, so the test writes its masters
  into the phone database before it starts: 6 shops (2 per town), 9 goods types, 3 staff.
  A shop keeps no goods or rate: picking it fills only the shop. The goods are picked for
  each booking, and picking goods fills that goods’ usual rate.
- Clock fixed at **15 Oct 2026, 10:00 AM IST**, screen size of a Pixel 7.
- Unless the case says Tamil, the language is switched to English from Settings first.

| ID | Title | Steps | Expected result | Priority |
|---|---|---|---|---|
| SMK-01 | App opens in Tamil | 1. Open the app | Header shows "லாரி லெட்ஜர்"; date strip shows 2026-10-15; 4 tabs: புதிய பதிவு, நோட்டு, கணக்கு, மாஸ்டர்ஸ்; no JavaScript errors | P1 |
| SMK-02 | Switch language to English | 1. Tap ⚙ Settings 2. Tap "English" 3. Close | Header "LorryLedger"; "New Booking" tab is the current tab; page `lang="en"` | P1 |
| SMK-03 | Book a parcel for a saved shop | 1. Receiver → pick "Raja Agencies" 2. Quantity 5 3. Save to Long Note | Rate auto-fills ₹40; sum shows "= ₹200"; toast "Saved to note successfully!" with "#1"; Note tab badge "1"; Note shows the entry "5 × ₹40 ₹200"; To-Pay Due ₹200 | P1 |
| SMK-04 | Tick a To-Pay entry as Paid | 1. Book Raja Agencies × 2, To-Pay 2. Note → "Mark Paid" | Toast "Updated to Paid successfully!"; Counter Cash ₹80; To-Pay Due ₹0 | P1 |
| SMK-05 | Record an expense and settle | 1. Book Raja × 10, Paid (₹400) 2. Accounts → Diesel, ₹150, note "Bunk" 3. Save Expense | Expense listed "− ₹150"; Net Cash Expected ₹250; "Accounts Balanced!" | P1 |
| SMK-06 | Add a shop in Masters and use it | 1. Masters → Add Receiver Shop 2. Name "Smoke Test Stores", town Vallam 3. Save 4. New Booking → Vallam → pick it | Toast "Shop added!"; listed in Masters; the booking form shows it as the receiver | P1 |
| SMK-07 | Daily report + CSV | 1. Book 1 parcel 2. Note → Reports & Print 3. Download Excel/CSV | Report shows "Daily Report" with the entry; file `ALS_Daily_en_2026-10-15.csv` downloads | P2 |
| SMK-08 | Data survives closing the app | 1. Book Raja × 3 2. Add Toll ₹40 3. Reload | App reopens (in the language chosen last, English) and the Note still shows "Raja Agencies ₹120" | P1 |
| SMK-09 | Date strip navigation | 1. Prev Day 2. Today 3. Next Day | 2026-10-14 → 2026-10-15 → 2026-10-16 | P2 |
| SMK-10 | Every tab and sheet opens cleanly | 1. Visit Note, Accounts, Masters, New Booking 2. Open Settings → About Us 3. Close both | Each tab becomes current; no console or page errors | P2 |

**Exit rule:** all 10 must pass. Any failure blocks the release.
