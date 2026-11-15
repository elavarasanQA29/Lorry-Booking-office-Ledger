# 01. Project Overview & Business Context

## 1. Business Profile
- **Business Name**: LorryLedger Booking Office (லாரி லெட்ஜர் புக்கிங் அலுவலகம்)
- **Base Location**: A booking office in Tiruchirappalli (Trichy), Tamil Nadu (demo: not a real address)
- **Core Daily Route**:
  $$\text{திருச்சி (Trichy)} \longrightarrow \text{செங்கிப்பட்டி (Sengipatti)} \longrightarrow \text{வல்லம் (Vallam)} \longrightarrow \text{தஞ்சாவூர் (Thanjavur)}$$

---

## 2. The 24-Hour Business Day Reality (12:00 AM ≠ Next Day)

In transport logistics:
- The counter opens at **10:00 AM**.
- Goods are continuously received and booked through the afternoon, evening, and late night until **4:00 AM next morning**!
- Because standard computer clocks tick over to "Tomorrow" at 12:00 midnight, ordinary software breaks the day's single lorry manifest into two separate dates.
- **The Solution**: 
  - **Explicit Business Date Control**: The app keeps the business date open until the owner deliberately advances to the next day.
  - **1-Tap `[ அடுத்த நாள் ▶ (Next Day) ]` & `[ ◀ முந்தைய நாள் (Prev Day) ]`**: The owner easily sets the active business sheet.
  - **Integrated Calendar**: Allows the owner to inspect past days' ledgers, collections, and expenses at any time.

---

## 3. Two-Way "To-Pay" Settlement (The 1-Tap Tick Button)
- When parcels are booked as **`TO_PAY` (அங்கு வசூல்)**, they remain highlighted in yellow.
- At night, when the driver returns with the cash or a shop settles their bill, the owner simply taps the **`[ ✓ வசூலானது (Mark Paid) ]`** button on that entry.
- The entry flips to **`PAID` (ரொக்கம்)**, and today's cash drawer balance updates in real time!
