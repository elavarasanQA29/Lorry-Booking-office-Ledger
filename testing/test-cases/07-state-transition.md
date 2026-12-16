# 07 · State Transition Testing — Dues, the Day and Wages

**Idea:** some things in the app have a *state* that changes when the owner does something
(a To-Pay becomes "Not paid", a day becomes "Closed"). Draw the states and the arrows between
them, then test every arrow, including the ones that must **not** be possible.

**Automated in:** `tests/state-transition.spec.ts` (written in phase 2) · run with `npm run test:st`

---

## A. The money of one To-Pay booking

```
                    tap shop in "Today's To-Pay"
   ┌──────────────┐ ───────────────────────────► ┌──────────────┐
   │ TO-PAY       │                              │ NOT PAID     │
   │ (counted as  │ ◄─────────────────────────── │ (same day)   │
   │ driver cash) │        tap shop again        └──────┬───────┘
   └──────┬───────┘                                     │ next business day
          │ "Mark Paid" on the Note                     ▼
          ▼                                      ┌──────────────┐  tap "Collected"  ┌──────────────┐
   ┌──────────────┐      "Mark Paid" on Note     │ PENDING DUE  │ ────────────────► │ COLLECTED    │
   │ PAID         │ ◄─────────────────────────── │ (every later │                   │ (on the night│
   │ (counter)    │                              │  day)        │ ◄──────────────── │  it came in) │
   └──────────────┘                              └──────────────┘   undo arrow      └──────────────┘
```

| State | Where the owner sees it |
|---|---|
| To-Pay | Note: "Mark Paid" button · Accounts: switch reads "Paid", amount added to "Driver should bring" |
| Not paid | Accounts: switch reads "Not paid", amount struck through · Note: "Pending" badge |
| Pending due | From the next day on: "Pending dues · n" bar on Note and Accounts, and the Pending dues sheet |
| Collected | Accounts of the night it came in: "Old dues collected" list, added to "Driver should bring" |
| Paid | Note: "Paid" stamp · counted in Counter Cash of its own day |

**Test data:** 14 Oct: Siva Traders (Sengipatti) To-Pay ₹300 and Balaji Stores (Vallam) To-Pay ₹150. 15 Oct is today.

| ID | Transition | Steps | Expected result |
|---|---|---|---|
| ST-01 | To-Pay → Not paid | On 14 Oct, Accounts → tap Siva Traders in "Today's To-Pay" | Switch reads "Not paid", ₹300 struck through; Driver should bring ₹450 → ₹150; Note shows "Pending" on Siva Traders |
| ST-02 | Not paid → To-Pay | Tap Siva Traders again | Switch reads "Paid"; Driver should bring back to ₹450; "Pending" badge gone |
| ST-03 | Not paid stays off the same day's pending list | ST-01, stay on 14 Oct | No "Pending dues" bar on 14 Oct (a due is only *pending* from the next day) |
| ST-04 | Not paid → Pending due | ST-01, go to 15 Oct | "Pending dues · 1" with ₹300 on Note and on Accounts; sheet lists Siva Traders, Sengipatti, "14 Oct · #1" |
| ST-05 | Pending due → Collected | On 15 Oct open Pending dues → Collected | Toast "Due collected"; sheet says "No pending dues"; Accounts lists it under "Old dues collected" (+ ₹300, "Booked 14 Oct"); Driver should bring ₹300 |
| ST-06 | Collecting does not change the old day | ST-05, go back to 14 Oct | 14 Oct still shows Siva Traders "Not paid" and its drawer is unchanged (₹150) |
| ST-07 | Collected → Pending due | On 15 Oct tap the undo arrow next to the collected due | Toast "Moved back to pending dues"; "Old dues collected" list gone; "Pending dues · 1" back; Driver should bring ₹0 |
| ST-08 | Pending due → Paid | On 14 Oct's Note tap "Mark Paid" on Siva Traders | "Paid" stamp; 14 Oct Counter Cash ₹300; on 15 Oct no "Pending dues" bar |
| ST-09 | Two dues, one collected | Mark both shops "Not paid" on 14 Oct; on 15 Oct collect only Balaji | Pending dues · 1 (₹300, Siva Traders); Old dues collected: Balaji + ₹150 |
| ST-10 | Pending due is deleted | ST-04, then delete Siva Traders' booking on 14 Oct | On 15 Oct no "Pending dues" bar (nothing left to collect) |
| ST-11 | Pending due is edited | ST-04, then edit the booking's rate so the amount is ₹500 | On 15 Oct "Pending dues · 1" shows ₹500 |
| ST-12 | **Not allowed:** the same money counted twice | ST-05 (collected on 15 Oct), then on 14 Oct tap Siva Traders back to "Paid" | The switch is locked and reads "Collected 15 Oct"; the ₹300 is counted on **one** night only: 14 Oct + 15 Oct drawers together = ₹450, not ₹750; Undo on 15 Oct unlocks it |
| ST-13 | **Not allowed:** collected, then also ticked Paid | ST-05, then on 14 Oct's Note tap "Mark Paid" on Siva Traders | No "Mark Paid" on Siva Traders, a "Collected 15 Oct" label instead; the ₹300 is counted once across the two days (drawers ₹450 in all); Undo on 15 Oct brings "Mark Paid" back |
| ST-14 | States survive a restart | ST-09, close the app and open it again | The Not-paid marks, the collected due and the pending due are all as they were |

> ST-12 and ST-13 are *negative* transitions: the test says what the business needs (money
> counted once). If the app counts it twice, that is a bug to log in phase 3.

### Bugs found by ST-12 and ST-13 (14 Nov 2026, app 2.3.0) — both fixed the same day

**Fix (owner's choice: block, don't move the money):** once a due is collected on a later night,
its own day shows "Collected 15 Oct": the Accounts switch is locked and the Note shows that label
instead of "Mark Paid". To change it, tap Undo on 15 Oct's "Old dues collected" first; that
unlocks 14 Oct again. ST-12 and ST-13 now check exactly this and run as normal tests.

| ID | Severity | Steps | Expected | Actual |
|---|---|---|---|---|
| BUG-07 | Major | 14 Oct Accounts: tap Siva Traders (₹300) to "Not paid". 15 Oct: Pending dues → Collected. Back on 14 Oct Accounts: tap Siva Traders back to "Paid" | The ₹300 counted on one night: 14 Oct drawer ₹450 + 15 Oct drawer ₹0 (or ₹150 + ₹300) = ₹450 | 14 Oct drawer ₹450 **and** 15 Oct drawer ₹300 = ₹750; the switch is still allowed and the 15 Oct "Old dues collected" line stays |
| BUG-08 | Major | Same as BUG-07 up to Collected on 15 Oct. Then 14 Oct Note: tap "Mark Paid" on Siva Traders | ₹300 counted once | 14 Oct Counter Cash ₹300 (drawer ₹450) **and** 15 Oct old due ₹300 = ₹750 |

Likely cause (for the developer): the 15 Oct settlement keeps its `oldCollected` copy of the due
whatever later happens to the booking on 14 Oct, and neither the Not-paid switch nor "Mark Paid"
looks at whether a later night has already collected it.

---

## B. The business day

```
   ┌────────┐  "Close the Day" → confirm   ┌────────┐
   │ OPEN   │ ───────────────────────────► │ CLOSED │
   │        │ ◄─────────────────────────── │        │
   └────────┘   "Open Again" → confirm     └────────┘
        ▲  Cancel on either question keeps the current state
```

| ID | Transition | Steps | Expected result |
|---|---|---|---|
| ST-15 | Open → Closed | Accounts → Close the Day → confirm | Toast "Day closed"; green "Day closed · Entries of this day are locked." on Accounts and Note |
| ST-16 | Open → (Cancel) → Open | Close the Day → Cancel | Day still open; expense form and Close the Day button still there |
| ST-17 | Closed: Accounts is read-only | After ST-15 | No expense form, no 1-tap wages, no Close the Day button; expenses have no edit or delete; To-Pay switches disabled; driver cash shown as text, not a field |
| ST-18 | Closed: Note is read-only | After ST-15, open Note | No "Mark Paid", Edit or Delete on any entry; To-Pay entries show a plain "To-Pay" label |
| ST-19 | Closed: no new booking | After ST-15, New Booking → fill → Save | Warning on the form; toast "This day is closed. Open it again on the Accounts page to add to it."; nothing saved |
| ST-20 | Closed: no old due can be added | Close 15 Oct, then Pending dues → Collected | Same "This day is closed…" toast; the due stays pending |
| ST-21 | Closing keeps the figures | Note the drawer before closing; close | Drawer, Driver Returned Cash and Total Expenses are the same after closing |
| ST-22 | Closed → Open | Open Again → confirm | Toast "Day opened again"; expense form, wages and Close the Day button are back; Note has Edit/Delete again |
| ST-23 | Closed → (Cancel) → Closed | Open Again → Cancel | Day still closed |
| ST-24 | Closing is per day | Close 14 Oct; go to 15 Oct | 15 Oct is open: a booking can be saved; 14 Oct still shows "Day closed" |
| ST-25 | Closed survives a restart | Close the day; close the app and open it again | Still "Day closed" |
| ST-26 | Reports still open on a closed day | Close the day → Note → Reports & Print | Daily report opens with the day's figures; CSV downloads |

---

## C. A staff member's wage for the day

```
   ┌──────────┐   tap the name    ┌──────────┐  tap again → "Pay again?" → Pay again
   │ NOT PAID │ ────────────────► │ PAID     │ ──────────────────────────────────────► PAID (2 expenses)
   │ TODAY    │ ◄──────────────── │ TODAY    │
   └──────────┘ delete the expense└──────────┘  tap again → Cancel → PAID (1 expense)
```

| ID | Transition | Steps | Expected result |
|---|---|---|---|
| ST-27 | Not paid → Paid | Accounts → tap "Driver" in the 1-tap wages list | Expense "Driver Batta − ₹600" added; the name gets a green "Paid" mark |
| ST-28 | Paid → asks before paying twice | Tap "Driver" again | Question "Already paid today. Pay again?" with "Driver · ₹600"; no expense added yet |
| ST-29 | Paid → (Cancel) → Paid | ST-28 → Cancel | Still one Driver Batta expense |
| ST-30 | Paid → paid twice | ST-28 → Pay again | Two Driver Batta expenses; Total Expenses −₹1,200 |
| ST-31 | Paid → Not paid | Delete the Driver Batta expense | "Paid" mark gone from the name |
| ST-32 | Paid is per day | Pay the driver on 15 Oct; go to 16 Oct | Driver has no "Paid" mark on 16 Oct |
| ST-33 | Paid mark follows the language | Pay the driver in English; switch the app to Tamil | The Tamil name still shows the paid mark (same person, either language) |

## D. Cross-day collection and closing edge cases

| ID | Transition | Steps | Expected result |
|---|---|---|---|
| ST-34 | Collected → editing locked | ST-05, return to 14 Oct Note; undo the collection in 15 Oct Accounts and return | Only the collected entry has no Edit, Delete or Mark Paid. All three return after undo. |
| ST-35 | Closed → due collected later | ST-01, close 14 Oct; collect Siva on 15 Oct; view 14 Oct Note | Siva shows Collected 15 Oct, not To-Pay. Balaji still shows To-Pay. |
| ST-36 | Expense deleted → day closed | Delete the ₹100 toll in section B, immediately close the day before Undo expires | No Undo on the locked day. Expense remains deleted and drawer remains ₹650. |
