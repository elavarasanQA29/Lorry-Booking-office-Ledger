# 05. Step-by-Step Implementation Roadmap

Each step below builds a working, tangible part of the system that matches the office's real 24-hour day.

---

## 🗺️ Step-by-Step Execution Plan

### Step 1: Mobile App Scaffolding & Tamil Typography Setup
- Initialize mobile-optimized web app (Next.js + Tailwind CSS).
- Install `Noto Sans Tamil` font, high-contrast colors, and mobile viewport locking (prevents awkward zooming).
- Setup local-first offline storage (`Dexie.js` / IndexedDB).

---

### Step 2: The Daytime Booking Screen (10:00 AM – 4:00 AM)
- Top Bar: Business name (லாரி லெட்ஜர்) + Date.
- **Frequent Customer Avatars**: 1-Tap bubbles for top regular shops.
- **3 Route Buttons**: `[ 📍 செங்கிப்பட்டி ]` `[ 📍 வல்லம் ]` `[ 📍 தஞ்சாவூர் ]`.
- **UPI-Style Keypad**: Big 0–9 keypad for entering quantity and freight ₹ without keyboard struggles.
- **Payment Mode**: 🟢 Paid / 🟡 To-Pay / 🔵 Account.
- Large Green Save button with sound chime & visual confirmation.

---

### Step 3: Today's "Ruled Paper Ledger" (இன்றைய நோட்டு)
- Shows today's bookings sequentially (1, 2, 3...) just like the paper notebook.
- Live running counter totals (Total Parcels, Cash in Hand from counter bookings).
- Quick edit/undo for mistakes.

---

### Step 4: 4:00 AM "தபால்" (Tabhal) Manifest & Loadmen Wages
- **தபால் (Tabhal)**: Auto-generated driver delivery sheet grouped by town (Sengipatti ➔ Vallam ➔ Thanjavur) highlighting To-Pay amounts to collect.
- **சுமை தூக்கும் கூலி (Loadmen Wages)**: Quick entry at 4 AM to record wages paid to loading workers.

---

### Step 5: Night Settlement Screen (இரவு கல்லா கணக்கு)
- When driver returns at night:
  - Record To-Pay cash handed over by driver.
  - Record vehicle expenses (Diesel, batta, toll).
  - App calculates the exact **கல்லா இருப்பு (Closing Cash in the drawer)**:
    $$\text{Cash in Hand} = (\text{Counter Paid} + \text{Driver Cash}) - (\text{Loadmen Wages} + \text{Vehicle Expenses})$$
  - 1-Tap "கணக்கு முடி (Close Day)".

---

### Step 6: Mobile Installation on the Office Phone & Cloud Sync
- Configure PWA manifest (App icon on the phone's home screen, full screen mode).
- Real-time cloud sync with Supabase so operations can be reviewed from a second phone anywhere.
- Test on the office phone and adjust based on the owner's hands-on feedback.
