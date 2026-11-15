# 06 · Decision Table Testing — Night Cash Drawer Settlement

**Idea:** when a result depends on several conditions at once, list the conditions, then write
one *rule* (column) for each combination that matters and say what the app must show for it.
The night settlement is the place to use it: one wrong combination means the owner's cash
count is wrong.

**Automated in:** `tests/decision-table.spec.ts` (written in phase 2) · run with `npm run test:dt`

## The business rule being tested

```
Driver should bring = today's To-Pay of the shops that paid + old dues collected tonight
Driver returned     = the amount typed in, or "Driver should bring" until something is typed
Drawer              = Counter Cash + Driver returned − Total Expenses
```

## Conditions and what they change

| # | Condition | Values |
|---|---|---|
| C1 | Paid (counter) bookings today | none / some |
| C2 | To-Pay bookings today | none / some |
| C3 | To-Pay shops marked "Not paid" | none / one / all |
| C4 | Old due (from an earlier day) collected tonight | no / yes |
| C5 | Driver cash typed in | not typed / less / more / typed then "Use this" |
| C6 | Expenses today | none / some |

## Test data (same for every rule, so the sums are easy to check by hand)

| Day | Entry | Amount |
|---|---|---|
| 14 Oct (yesterday) | Siva Traders, Sengipatti, To-Pay, marked "Not paid" that night | ₹300 |
| 15 Oct (today) | Raja Agencies, Thanjavur, **Paid** (10 × ₹40) | ₹400 |
| 15 Oct | Cauvery Spares & Steel, Thanjavur, **To-Pay** | ₹250 |
| 15 Oct | Balaji Stores, Vallam, **To-Pay** | ₹150 |
| 15 Oct | Expense: Toll / Other | ₹100 |

## Decision table

| Rule | C1 Paid | C2 To-Pay | C3 Not paid | C4 Old due | C5 Driver cash | C6 Expenses | Driver should bring | Message | Drawer |
|---|---|---|---|---|---|---|---|---|---|
| R1 | none | none | — | no | not typed | none | ₹0 | Accounts Balanced! | ₹0 |
| R2 | ₹400 | none | — | no | not typed | none | ₹0 | Accounts Balanced! | ₹400 |
| R3 | none | ₹400 | none | no | not typed | none | ₹400 | Accounts Balanced! | ₹400 |
| R4 | ₹400 | ₹400 | none | no | not typed | ₹100 | ₹400 | Accounts Balanced! | ₹700 |
| R5 | ₹400 | ₹400 | Balaji (₹150) | no | not typed | ₹100 | ₹250 | Accounts Balanced! | ₹550 |
| R6 | ₹400 | ₹400 | Balaji (₹150) | yes (₹300) | not typed | ₹100 | ₹550 | Accounts Balanced! | ₹850 |
| R7 | ₹400 | ₹400 | all (₹400) | no | not typed | ₹100 | ₹0 | Accounts Balanced! | ₹300 |
| R8 | ₹400 | ₹400 | none | no | ₹350 (less) | ₹100 | ₹400 | ₹50 short | ₹650 |
| R9 | ₹400 | ₹400 | none | no | ₹450 (more) | ₹100 | ₹400 | ₹50 extra | ₹750 |
| R10 | ₹400 | ₹400 | none | no | ₹350, then "Use this" | ₹100 | ₹400 | Accounts Balanced! | ₹700 |
| R11 | ₹400 | ₹400 | Balaji, marked **after** ₹400 was typed | no | ₹400 | ₹100 | ₹250 | ₹150 extra | ₹700 |
| R12 | none | none | — | yes (₹300) | not typed | none | ₹300 | Accounts Balanced! | ₹300 |

## Test cases

| ID | Rule | Steps | Expected result |
|---|---|---|---|
| DT-01 | R1 | Open Accounts on an empty day | Counter Cash ₹0, no "Today's To-Pay" list, Driver should bring ₹0, "Accounts Balanced!", drawer ₹0 |
| DT-02 | R2 | Only the Paid booking exists | Counter Cash ₹400; no To-Pay list; drawer ₹400 |
| DT-03 | R3 | Only the two To-Pay bookings exist | To-Pay list shows both shops as "Paid"; Driver should bring ₹400; drawer ₹400 |
| DT-04 | R4 | All three bookings + ₹100 toll | Counter Cash ₹400, Driver should bring ₹400, Total Expenses −₹100, drawer ₹700 |
| DT-05 | R5 | R4, then tap Balaji Stores in the To-Pay list | Balaji shows "Not paid" with ₹150 struck through; Driver should bring ₹250; drawer ₹550 |
| DT-06 | R6 | R5, then open Pending dues and tap Collected on Siva Traders | "Old dues collected" lists Siva Traders + ₹300; Driver should bring ₹550; drawer ₹850 |
| DT-07 | R7 | R4, then mark both To-Pay shops "Not paid" | Driver should bring ₹0; drawer ₹300 (counter cash − expenses only) |
| DT-08 | R8 | R4, type driver cash 350 | "₹50 short"; "Use this" button shown; drawer ₹650 |
| DT-09 | R9 | R4, type driver cash 450 | "₹50 extra"; drawer ₹750 |
| DT-10 | R10 | R8, then tap "Use this" | Field back to 400; "Accounts Balanced!"; "Use this" gone; drawer ₹700 |
| DT-11 | R11 | R4, type 400, then mark Balaji "Not paid" | Typed cash stays 400; Driver should bring ₹250; "₹150 extra"; drawer ₹700 |
| DT-12 | R12 | Empty day; collect Siva Traders' old due | Driver should bring ₹300; drawer ₹300 (a day with no bookings can still receive old dues) |
| DT-13 | R6 | R6, then close the app and open it again | Not-paid mark, collected old due and drawer ₹850 are all still there |
| DT-14 | R8 | R8, then close the app and open it again | Driver cash still 350; "₹50 short"; drawer ₹650 |

## Notes for the product owner

- Clearing the driver cash field is read as **₹0 handed over** (the whole To-Pay shows as short),
  not as "nothing typed yet". Only "Use this" goes back to the expected amount. Covered as ₹0 in BVA-09.
