# 02. UX & Mobile Workflow

## 1. Updated Core Architecture (Based on Real Transport Operations)

### Key Realities Incorporated:
1. **Masters in Settings**: Receivers and Goods are managed in a dedicated **Masters Module (மாஸ்டர்ஸ்)** so the daily booking screen remains 100% clean and clutter-free.
2. **Receiver-First Mental Model**: In daily booking, the primary field the owner cares about is the **Receiver (பெறும் கடை / நபர்)** at the destination town.
3. **Diverse Goods (Iron, Steel, Heavy Loads, Rice Bags)**: Accommodates everything from 50 bags of rice to heavy iron & steel loads.
4. **Direct Quantity Typing**: Quantity has direct numeric typing (e.g., entering `50` directly instead of pressing `+` fifty times).
5. **Automatic Rate Multiplication**:
   $$\text{மொத்த வாடகை (Total Freight)} = \text{எண்ணிக்கை (Quantity)} \times \text{ஒரு பொருளின் வாடகை (Rate per Unit)}$$
   *(With an instant Lumpsum / மொத்த தொகை toggle for single heavy loads like steel).*
6. **Only 2 Payment Modes**:
   - 🟢 **Paid (ரொக்கம் / பணம் வந்தது)**
   - 🟡 **To-Pay (அங்கு வசூல்)**

---

## 2. Updated Daily Booking Screen Walkthrough

```
┌─────────────────────────────────────────────────────────────┐
│ 🚛 [LorryLedger LOGO] லாரி லெட்ஜர்              [ 🌐 EN | தமிழ் ]│
│ 📅 இன்று: 11 அக்டோபர்                                        │
├─────────────────────────────────────────────────────────────┤
│ 1. சேரும் ஊர் (Destination):                                 │
│    [ 📍 செங்கிப்பட்டி ]   [ 📍 வல்லம் ]   [ 📍 தஞ்சாவூர் ]     │
├─────────────────────────────────────────────────────────────┤
│ 2. பெறும் கடை (Receiver Shop from Masters):                 │
│    [ 🔍 ராஜா ஏஜென்சிஸ் (தஞ்சை) - Auto-suggested          ] │
│    அனுப்பும் கடை: [ காவேரி ஆட்டோ (திருச்சி)              ] │
├─────────────────────────────────────────────────────────────┤
│ 3. சரக்கு விபரம் (Goods from Master or Custom):              │
│    [ இரும்பு & ஸ்டீல் லோடு / அரிசி மூட்டை / பெட்டி / ... ] │
├─────────────────────────────────────────────────────────────┤
│ 4. எண்ணிக்கை & வாடகை கணக்கீடு (Qty & Rate Calculation):     │
│    எண்ணிக்கை (Quantity):          [  50  ] (Direct type)    │
│    ஒரு பொருளின் வாடகை (Rate/Unit): [ ₹ 20 ]                  │
│    ───────────────────────────────────────────────────────  │
│    = மொத்த வாடகை (Total Freight):   ₹ 1,000                  │
│    [ Lumpsum / மொத்த வாடகை மட்டும் உள்ளிடு ]                │
├─────────────────────────────────────────────────────────────┤
│ 5. கட்டணம் (Payment Mode - Only 2):                          │
│    [ 🟢 பணம் வந்தது (Paid) ]    [ 🟡 அங்கு வசூல் (To-Pay) ]  │
├─────────────────────────────────────────────────────────────┤
│           [ ✅ நோட்டில் சேமிக்க (SAVE TO NOTE) ]             │
└─────────────────────────────────────────────────────────────┘
```

---

## 3. Dedicated Masters Module (மாஸ்டர்ஸ்)
Accessible via the bottom navigation tab:
- **பெறும் கடைகள் மாஸ்டர் (Receivers Master)**: Manage regular shops by town (Sengipatti / Vallam / Thanjavur) with default rates.
- **பொருட்கள் மாஸ்டர் (Goods Master)**: Manage common freight items (இரும்பு கம்பிகள், ஸ்டீல் லோடு, அரிசி மூட்டை, சிமெண்ட், உதிரிபாகங்கள், முதலியன).
