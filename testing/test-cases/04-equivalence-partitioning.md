# 04 · Equivalence Partitioning (EP) Test Cases

**Idea:** split every input into *classes* the app should treat the same way (valid or
invalid), then test one representative value per class instead of every possible value.

**Automated in:** [`tests/equivalence-partitioning.spec.ts`](../tests/equivalence-partitioning.spec.ts) · run with `npm run test:ep`

## Partition tables

### Booking form

| Input | Valid classes | Invalid classes |
|---|---|---|
| Receiver shop | V1 saved shop of the chosen town · V2 new English name · V3 new Tamil name | I1 empty · I2 spaces only |
| Destination | V4 Sengipatti · V5 Vallam · V6 Thanjavur (each lists only its own 2 shops) | — (only 3 buttons) |
| Quantity | V7 digits 1–99999 | I3 letters/symbols (stripped) · I4 empty or 0 (snaps back to 1) |
| Rate per item | V8 ₹1–₹999999 | I5 ₹0 (amount error) |
| Amount mode | V9 Qty × Rate · V10 Lump Sum | — |
| Payment | V11 Paid → counter cash · V12 To-Pay → driver's due | — |
| Goods | V13 saved type (brings its rate) · V14 new typed type (keeps the rate) | — |
| Sender | V15 typed name · V16 empty → "Counter Booking" | — |

### Accounts

| Input | Valid classes | Invalid classes |
|---|---|---|
| Expense amount | V17 ₹1 and above | I6 empty · I7 ₹0 |
| Category | V18 Office Assistant (₹450) · V19 Loadmen (₹700) · V20 Driver Batta (₹600) · V21 Diesel (₹1000) · V22 Toll/Other (₹100) | — |
| Driver cash vs To-Pay | V23 less ("short") · V24 equal ("Accounts Balanced!") · V25 more ("extra") | — |

### Masters, Note, dates, language

| Input | Valid classes | Invalid classes |
|---|---|---|
| Shop name (master) | V26 any non-empty name (a shop has no rate) | I8 empty |
| Phone | V27 digits | (letters are *accepted* – OBS-03) |
| Staff | V28 name + wage > 0 | I9 empty name · I10 wage 0 |
| Note search term | V29 receiver · V30 sender · V31 goods | I11 matches nothing |
| Note town filter | V32 All · V33 one town | — |
| Clock time | V34 00:00–04:59 → yesterday's sheet · V35 05:00–23:59 → today's | — |
| Language | V36 Tamil → Tamil part of names · V37 English → English part | — |

## Test cases

| ID | Class(es) | Input | Expected result |
|---|---|---|---|
| EP-01 | I1 | Save with no receiver | Alert "Please enter receiver shop name!", field `aria-invalid`, nothing saved |
| EP-02 | I2 | Type 5 spaces → tap "Another shop or person" | Not taken; list stays open; field still "Choose the shop" |
| EP-03 | V1 | Pick Cauvery Spares (has an old usual goods "Iron & Steel" stored) | Only the shop is filled in; goods stay "Rice Bag" and rate 30 |
| EP-04 | V2 | New name "Lakshmi Textiles", rate 35 | Saved exactly as typed with rate 35 |
| EP-05 | V3 | New name "முருகன் ஸ்டோர்ஸ்" | Saved and shown on the Note |
| EP-06 ×3 | V4 V5 V6 | Choose each town, open the shop list | Title "<Town> · 2 saved shops"; only that town's 2 shops |
| EP-07 | I3 + V7 | Type `a1-b2.c` in quantity | Field shows `12` |
| EP-08 | I4 | Clear quantity, leave the field | Back to `1` |
| EP-09 | I5 → V8 | Rate 0 → Save; then rate 20 → Save | Error "Please enter a valid freight amount!"; then saved |
| EP-10 | V9 V10 | 4 × ₹25; Lump Sum ₹1800 | Stored `[false, 100]` and `[true, 1800]`; Note shows "1 load" |
| EP-11 | V11 V12 | Raja ₹40 Paid; Cauvery ₹250 To-Pay | Counter Cash ₹40, To-Pay Due ₹250; "Paid" stamp vs "Mark Paid" |
| EP-12 | V13 V14 | Pick Electrical Goods; then type "Bicycle" | Rate 50; goods "Bicycle", rate stays 50 |
| EP-13 | V15 V16 | One booking with no sender, one with "Kaveri Auto" | `Counter Booking`, `Kaveri Auto` |
| EP-14 | I6 I7 → V17 | Empty, 0, then 250 | `aria-invalid` twice, nothing saved; then "Expense saved!" |
| EP-15 ×5 | V18–V22 | Tap each category, save | Usual amount filled; staff name put in the note for wage categories; stored with the right category key |
| EP-16 ×3 | V23 V24 V25 | ₹400 To-Pay; driver hands ₹300 / ₹400 / ₹450 | "₹100 short" / "Accounts Balanced!" / "₹50 extra"; drawer ₹300 / ₹400 / ₹450 |
| EP-17 | I8 → V26 | Save empty; then "Name Only Stores" | Name `aria-invalid`, sheet open; then saved without a "Usual Rate" line |
| EP-18 | (OBS-03) | Phone "call me" | Accepted and shown |
| EP-19 | I9 I10 → V28 | Empty name + wage 0; then "Raju" ₹550 | Both fields `aria-invalid`; then "Staff member added!" |
| EP-20 ×4 | V29 V30 V31 I11 | Search "raja" / "kaveri" / "அரிசி" / "zzz" | Only the matching entries; "No matching entries." for zzz |
| EP-21 | V32 V33 | 1 Sengipatti + 2 Vallam bookings | Chips "All 3", "Vallam 2", "Thanjavur 0"; Vallam shows 2 rows; Thanjavur shows "No matching entries." |
| EP-22 ×2 | V34 V35 | Open at 02:30 / 14:00 on 15 Oct | Date 2026-10-14 / 2026-10-15, both marked "Today" |
| EP-23 | V36 V37 | Default goods in Tamil, then English | "அரிசி மூட்டை" / "Rice Bag" |
