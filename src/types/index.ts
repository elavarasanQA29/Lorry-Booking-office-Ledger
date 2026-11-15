export type Language = 'ta' | 'en';
export type Theme = 'dark' | 'light';
// What the person picked. 'system' follows the phone and is where everyone starts.
export type ThemeChoice = 'system' | Theme;

export type DestinationTown = 'SENGIPATTI' | 'VALLAM' | 'THANJAVUR';

// Only TWO payment modes as requested!
export type PaymentStatus = 'PAID' | 'TO_PAY';

export type ExpenseCategory = 
  | 'LOADMAN_WAGE'       // லோடிங் கூலி
  | 'OFFICE_ASSISTANT'   // அலுவலக உதவியாளர் தினக்கூலி (Office Assistant Wage)
  | 'DRIVER_BATTA'       // டிரைவர் படி / தினக்கூலி (Driver Batta / Wage)
  | 'DIESEL'             // டீசல்
  | 'TOLL_OTHER';        // டோல் / இதர செலவு

export type StaffRole = 'OFFICE_ASSISTANT' | 'DRIVER' | 'LOADMAN';

// Staff Master for daily wages
export interface StaffMasterItem {
  id?: number;
  uuid?: string;              // Cloud sync key (client-generated, matches Supabase PK)
  name: string;             // Staff name (e.g. கணேஷ், செல்வம், குமார்)
  role: StaffRole;          // Role type
  phone?: string;
  defaultWage: number;      // Regular daily wage in ₹
  notes?: string;
}

export interface BookingEntry {
  id?: number;
  uuid?: string;              // Cloud sync key (client-generated, matches Supabase PK)
  date: string;               // YYYY-MM-DD
  serialNo: number;           // 1, 2, 3... sequential for today
  destination: DestinationTown;
  receiverShop: string;       // Primary recipient
  senderShop?: string;        // Optional sender
  itemType: string;           // Goods (e.g., அரிசி மூட்டை, இரும்பு லோடு, பெட்டி)
  quantity: number;           // Count / quantity
  ratePerUnit: number;        // Rate for 1 unit (₹)
  isLumpSum: boolean;         // True if entered directly as lumpsum
  amount: number;             // Total freight in ₹ (qty * rate or lumpsum)
  paymentStatus: PaymentStatus; // 'PAID' | 'TO_PAY'
  isCollected?: boolean;      // For TO_PAY: true once driver hands over cash
  notes?: string;
  createdAt: number;
}

export interface ExpenseEntry {
  id?: number;
  uuid?: string;              // Cloud sync key (client-generated, matches Supabase PK)
  date: string;               // YYYY-MM-DD
  category: ExpenseCategory;
  amount: number;
  notes?: string;
  createdAt: number;
}

// Master for regular receivers
export interface ReceiverMasterItem {
  id?: number;
  uuid?: string;              // Cloud sync key (client-generated, matches Supabase PK)
  shopName: string;
  town: DestinationTown;
  phone?: string;
  defaultGoods?: string;
}

// Master for regular goods
export interface GoodsMasterItem {
  id?: number;
  uuid?: string;              // Cloud sync key (client-generated, matches Supabase PK)
  name: string;
  defaultUnit?: string;
  defaultRate?: number;
}

// An earlier day's unpaid To-Pay, collected on a later night. The shop and amount are
// copied in so the night's list still reads right if the booking is edited or removed.
export interface OldDueCollected {
  uuid: string;               // the booking's uuid
  date: string;               // the day it was booked
  receiverShop: string;
  amount: number;
}

// One night's settlement, one row per business day (its uuid comes from the date, so
// every phone writes the same row)
export interface DaySettlement {
  id?: number;
  uuid?: string;
  date: string;               // YYYY-MM-DD
  driverCash?: number | null; // what the driver handed over; empty = what he should bring
  unpaid: string[];           // uuids of this day's To-Pay bookings the shop did not pay
  oldCollected: OldDueCollected[];
  // The day's accounts are done: its bookings, expenses and settlement are locked
  // until it is opened again
  closed?: boolean;
  updatedAt: number;
}
