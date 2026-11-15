# 03. Data Schema & Simplified Requirements

## 1. Core Data Entities

### A. Daily Booking Entry (பார்சல் பதிவு)
- `id`: Auto-increment
- `date`: YYYY-MM-DD
- `serialNo`: 1, 2, 3...
- `destination`: SENGIPATTI | VALLAM | THANJAVUR
- `receiverShop`: Receiver business/person
- `senderShop`: Sender business/person
- `itemType`: Cargo description
- `quantity`: Count (direct type)
- `ratePerUnit`: Rate for 1 unit (₹)
- `isLumpSum`: Boolean
- `amount`: Total Freight (₹)
- `paymentStatus`: PAID | TO_PAY
- `isCollected`: Boolean

---

## 2. Reporting & Export Specifications

### A. Daily Trip Sheet (தினசரி அறிக்கை / PDF / Print)
- **Letterhead**: LorryLedger Booking Office (Trichy)
- **Route**: Trichy ➔ Sengipatti ➔ Vallam ➔ Thanjavur
- **Date**: Active business date
- **Columns**: S.No, Receiver Shop, Destination Town, Goods & Qty, Unit Rate, Freight Amount (₹), Payment Mode (Paid / To-Pay)
- **Totals**:
  - Total Parcels Count
  - Counter Paid Cash (₹)
  - Driver To-Pay Cash to Collect (₹)
  - Daily Expenses (Loadmen Wages, Diesel)
  - Net Cash in Hand

### B. Monthly Statement (மாதாந்திர அறிக்கை / PDF / Print)
- **Filter**: By Month (e.g., `2026-10`)
- **Day-by-Day Summary Table**:
  - Date (தேதி)
  - Total Parcels (பார்சல்கள்)
  - Paid Cash (ரொக்கம் வந்தது ₹)
  - To-Pay Due (டிரைவர் வசூல் ₹)
  - Expenses (செலவுகள் ₹)
  - Net Cash (நிகர வரவு ₹)
- **Monthly Grand Totals**: Complete monthly turnover, collections, and net profit.
- **Export Actions**:
  - Direct Print / Save as PDF (`window.print()`)
  - Direct CSV / Excel Download
