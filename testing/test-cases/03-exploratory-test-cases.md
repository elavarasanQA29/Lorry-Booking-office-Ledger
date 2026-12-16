# 03 · Exploratory Testing — Charters, Session Notes and Findings

Exploratory testing here is **session-based**: each session has a *charter* (a mission), a
time box, and notes on what was tried and what was found. What turned up is then kept as
automated checks in [`tests/exploratory.spec.ts`](../tests/exploratory.spec.ts) so it is not lost.

A check marked `test.fail()` is a **known bug**: it passes while the bug is there and turns red
once someone fixes it (then remove the `test.fail` line).

Persona for every session: **the office owner**, Tamil first, one thumb, often at 4 AM, sometimes with
a weak signal, entering 30–60 parcels a night. Run with `npm run test:exploratory`.

---

## Charters

| Charter | Mission | Heuristics used | Time box |
|---|---|---|---|
| CH-01 Booking under pressure | Explore the booking form with fast, careless and odd input to find ways to lose or corrupt a parcel | Double-tap, interrupt (change town/language mid-form), very long and very large values | 30 min |
| CH-02 Ledger corrections | Explore the Note page's edit, delete, undo and tick to find ways the day's totals go wrong | CRUD each row, undo after delete, cancel paths | 25 min |
| CH-03 Reports and exports | Explore print and CSV with unusual shop names to find broken or unsafe files | Formula injection, Tamil text in Excel, empty days | 20 min |
| CH-04 Phone behaviour | Explore back gesture, reopen, theme and language to find where the owner gets stuck or loses settings | Back/forward, reload, persistence | 20 min |
| CH-05 Masters and wages | Explore shops, goods and staff to find data that disappears or shows wrongly | Duplicates, language switch, defaults | 25 min |
| CH-06 Accounts by date | Explore expenses and the drawer while moving between dates | Date change mid-entry, empty days | 15 min |

---

## Session notes and resulting checks

### CH-01 Booking under pressure
- Double-tapped Save → only one parcel written (save is guarded). ✅ **EXP-01**
- Picked a Thanjavur shop, then tapped Vallam → shop is cleared (correct: it belongs to Thanjavur). ✅ **EXP-02**
- Typed a walk-in name, changed town → the typed name stays (correct: not tied to a town). ✅ **EXP-03**
- Switched to Tamil with half a form filled → quantity, sender and shop all kept. ✅ **EXP-04**
- In Tamil, searched the shop list with "raja" → still finds ராஜா ஏஜென்சிஸ் (search covers both names). ✅ **EXP-05**
- Typed 99995 then tapped **+10** → quantity becomes **100005**, though the field itself refuses a 6th digit. ❌ **BUG-02 → EXP-06**, BVA-03 — *fixed 15 Oct 2026*
- Typed quantity 50, switched to Lump Sum ₹2500 → saved as "50 load" and Total Items counts 50, though the quantity was hidden. ⚠ **OBS-02 → EXP-07**

### CH-02 Ledger corrections
- Deleted #1, tapped Undo → comes back as #1. ✅ **EXP-08**
- Delete → Cancel → entry untouched. ✅ **EXP-09**
- Edited rate and payment → serial and date unchanged, amount recalculated. ✅ **EXP-10**

### CH-03 Reports and exports
- Shop named `=HYPERLINK("http://evil.test","Click")` → CSV cell starts with `'=` so Excel shows text, not a link; file starts with a UTF-8 BOM so Tamil reads correctly. ✅ **EXP-11**
- Print → the browser/phone print opens once, report visible. ✅ **EXP-12**
- 200-character shop name → wraps, no sideways scrolling. ✅ **EXP-13**

### CH-04 Phone behaviour
- Back gesture with Settings open → Settings closes, app stays. ✅ **EXP-14**
- Back from Masters → returns to New Booking (not out of the app). ✅ **EXP-15**
- Chose Dark Mode, reopened → still dark. ✅ **EXP-16**
- Chose English, reopened → back in Tamil. ⚠ **OBS-01 → EXP-17** — *the language is now remembered; EXP-17 checks that*

### CH-05 Masters and wages
- Added "Twin Stores" twice (same details) → both listed and "Shop added!" both times; after reopening the app **one silently disappears** (start-up de-duplication treats it as a copy). ❌ **BUG-03 → EXP-18** — *fixed 15 Oct 2026*
- Accounts opens with Loadmen Wages selected and **₹600**; tap Diesel then Loadmen Wages again → **₹700** (the loadman's wage). Same category, two different starting amounts. ❌ **BUG-01 → EXP-19** — *fixed 15 Oct 2026*
- English mode: the "Staff Daily Wages (1-Tap Pay)" buttons and the expense note show the raw stored name "குமார் & குழு (லோடுமேன் / Loadman)" instead of the English part. ❌ **BUG-04 → EXP-20** — *fixed 15 Oct 2026*
- Phone number field takes letters ("call me"). ⚠ **OBS-03** (kept as EP-18)

### CH-06 Accounts by date
- Typed a note, tapped Prev Day → form and list reset, drawer ₹0 for that day. ✅ **EXP-21**
- Booked while on yesterday's date → saved to yesterday; today's badge empty. ✅ **EXP-22**

---

## Bugs found

All five were fixed on 15 Oct 2026; their checks now run as normal tests (no `test.fail`).

| ID | Severity | Summary | Steps to reproduce | Expected | Actual (before the fix) | Check | Status |
|---|---|---|---|---|---|---|---|
| BUG-01 | Minor | Loadmen Wages starts at ₹600 but re-selecting it gives ₹700 | Open Accounts; note amount; tap Diesel; tap Loadmen Wages | Same amount both times (the loadman's wage, ₹700) | ₹600 first, ₹700 after (`useState(600)` in ExpensesAndSettlement) | EXP-19 | Fixed — the starting amount uses the same rule as choosing the category |
| BUG-02 | Minor | Quick-add buttons push quantity past the 5-digit limit | Qty 99995 → +10 (or 99950 → +50) | Stops at 99999 | 100005 / 100000 | EXP-06, BVA-03 | Fixed — Increase and +10/+25/+50 stop at 99999 |
| BUG-03 | Major | A shop added twice disappears after reopening | Masters → add "Twin Stores" twice → reload | Both kept, or the second add refused with a message | Two "Shop added!" toasts, then one is silently deleted on start-up (`dedupeMasters`) | EXP-18 | Fixed — the second add is refused with "This shop is already in the list" (same for goods and staff) |
| BUG-04 | Minor | Staff names not translated in the wages list | English → Accounts | English part of the name ("Loadman") | Full "Tamil (… / English)" text | EXP-20 | Fixed — buttons and the auto-filled note show the reader’s language |
| BUG-05 | Major (setup) | `schema.sql` column names don't match what the app sends | See 02-api-test-cases.md | — | camelCase in SQL, snake_case in app | LAPI-03 | Fixed — `schema.sql` now uses the snake_case columns `sync.ts` sends |

## Observations (questions for the product owner, not yet bugs)

| ID | Observation | Check |
|---|---|---|
| OBS-01 | Language is not remembered (theme is). Fine if the owner only uses Tamil; confusing for anyone who switches. *Resolved: the app now remembers the language.* | EXP-17 |
| OBS-02 | A hidden quantity is kept for Lump Sum loads and counted in Total Items. | EXP-07 |
| OBS-03 | Phone numbers are not checked (letters, any length). | EP-18 |

## Booking write recovery

**BUG-12** · Automated in [booking-write-recovery.spec.ts](../tests/booking-write-recovery.spec.ts).
Simulate a phone running out of space on its next new-shop write in a fresh browser profile.
The app must commit the booking and the remembered shop together or neither at all.

| ID | Steps | Expected result |
|---|---|---|
| RECOVERY-01 | Book 7 × ₹40 for a new shop; fail the shop write, then retry | First attempt shows an error and saves no booking. Retry saves only #1 for ₹280 and one shop. |
| RECOVERY-02 | Edit an existing booking to use a new shop; fail the shop write, then retry | Original receiver is unchanged on failure. Retry updates the same booking once. |
