# 04. Mobile App Tech Stack & Architecture

## 1. Mobile-First Architecture Choice

Because the owner will use this on an **Android mobile phone**, we need an architecture that:
1. Opens full-screen like a regular phone app (no browser search bar getting in the way).
2. Works 100% offline (local-first) if internet drops at the booking office.
3. Allows a second phone to view and back up the ledger anytime.

### Technology Stack
- **Frontend / App**: **Next.js (React 19) + Tailwind CSS**
  - Configured with mobile viewport defaults (`touch-action: manipulation`, no accidental double-tap zoom).
  - Large button component library designed with minimum 56px touch heights.
- **Mobile Container (PWA & Optional APK)**:
  - **PWA (Progressive Web App)**: Add to Home Screen in 5 seconds.
  - **Capacitor / TWA (Optional)**: If you prefer to install a real `.apk` file directly on the phone, we can generate one using Capacitor.
- **Local Storage (Offline-First)**:
  - **IndexedDB via Dexie.js**: All data is saved instantly on the device's storage in milliseconds.
- **Cloud Backup & Remote View**:
  - **Supabase (Free Tier PostgreSQL)**: Automatically mirrors the local data when online so the day's bookings can be seen from a second phone anywhere.
- **Typography & Localization**:
  - Google Noto Sans Tamil / Mukta Malar font loaded locally for crisp, readable Tamil text even on budget Android phones.

---

## 2. Office Phone vs Remote Phone (The Two Views)

```
       ┌───────────────────────────────┐
       │   Office Android Phone        │
       │   (Booking office, Trichy)    │
       │                               │
       │  • Ultra-simple Tamil UI      │
       │  • 1-tap regular customer     │
       │  • Large UPI dial pad         │
       │  • Works offline              │
       └──────────────┬────────────────┘
                      │ Local Storage (Instant)
                      │ Cloud Auto-Sync (Background)
                      ▼
       ┌───────────────────────────────┐
       │   Remote View (Anywhere)      │
       │                               │
       │  • Live cloud dashboard       │
       │  • Automated backups (Excel)  │
       │  • Add/edit regular customers │
       │  • Help troubleshoot          │
       └───────────────────────────────┘
```
