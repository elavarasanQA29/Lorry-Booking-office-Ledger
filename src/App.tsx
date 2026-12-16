import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, tidyMasters, createUuid } from './db';
import { fullSync, pushRow, pushRows, deleteRow, type SyncState } from './lib/sync';
import { isSupabaseConfigured } from './lib/supabaseClient';
import { signOutHere, type Account } from './lib/auth';
import type {
  Language,
  Theme,
  ThemeChoice,
  StaffMasterItem,
  BookingEntry,
  ExpenseEntry,
  ReceiverMasterItem,
  GoodsMasterItem,
  PaymentStatus,
  DaySettlement,
} from './types';
import { TopHeader } from './components/TopHeader';
import { NavigationTabs, type ActiveTab } from './components/NavigationTabs';
import { BookingForm } from './components/BookingForm';
import { RuledNoteView } from './components/RuledNoteView';
import { ExpensesAndSettlement } from './components/ExpensesAndSettlement';
import { MastersModule } from './components/MastersModule';
import { ReportModal } from './components/ReportModal';
import { TabhalSheet } from './components/TabhalSheet';
import { PendingDuesSheet } from './components/PendingDuesSheet';
import {
  SearchAllSheet,
  ShopAccountSheet,
  type ShopRef,
} from './components/HistorySheets';
import { openUnpaid, pendingDues, updateSettlement } from './lib/settlement';
import {
  saveBooking,
  restoreBooking,
  rememberMasters,
  rememberMastersFromBookings,
  renameShop,
  renameGoods,
} from './lib/bookings';
import { celebrate } from './lib/celebrate';
import { AboutModal } from './components/AboutModal';
import { SettingsSheet } from './components/SettingsSheet';
import { InstallPrompt } from './components/InstallPrompt';
import { Toaster, toast } from './components/ui/Toast';
import { translations } from './i18n/translations';
import { businessToday, shortDate } from './lib/date';
import { pushBackLayer, watchBack } from './lib/backStack';
import { formatINR, splitName } from './lib/format';

// Helper: Transport Business Day (If between 12 AM and 5 AM, default to yesterday's date so night load doesn't collapse)
const THEME_CHOICE_KEY = 'ledger-theme-choice';
const LANG_KEY = 'ledger-lang';
// Set once this phone has added the shops and goods of its older bookings to the masters
const PAST_MASTERS_KEY = 'ledger-masters-from-bookings';

// New shops and goods that a booking added to the masters go to the cloud backup too
function uploadMasters(added: { receivers: string[]; goods: string[] }) {
  return Promise.all([
    ...added.receivers.map((uuid) => pushRow('receivers', uuid)),
    ...added.goods.map((uuid) => pushRow('goods', uuid)),
  ]);
}

// Bookings saved before shops and goods were remembered: once per phone, add what
// they name to the masters
async function rememberPastBookings() {
  try {
    if (localStorage.getItem(PAST_MASTERS_KEY)) return;
  } catch {
    return;
  }
  await uploadMasters(await rememberMastersFromBookings());
  try {
    localStorage.setItem(PAST_MASTERS_KEY, '1');
  } catch {
    // Without storage it runs again next start; it adds nothing the masters already have
  }
}

function getInitialBusinessDate(): string {
  return businessToday();
}

export function App({ account }: { account: Account | null }) {
  // Tamil until English is picked, and the pick is kept for the next time the app opens
  const [lang, setLang] = useState<Language>(() => {
    try {
      return localStorage.getItem(LANG_KEY) === 'en' ? 'en' : 'ta';
    } catch {
      return 'ta';
    }
  });
  // Appearance starts on "automatic" (follow the phone). Only a deliberate pick is stored.
  const [themeChoice, setThemeChoice] = useState<ThemeChoice>(() => {
    try {
      const saved = localStorage.getItem(THEME_CHOICE_KEY);
      return saved === 'dark' || saved === 'light' ? saved : 'system';
    } catch {
      return 'system';
    }
  });
  const [systemDark, setSystemDark] = useState(
    () => window.matchMedia('(prefers-color-scheme: dark)').matches,
  );
  const theme: Theme =
    themeChoice === 'system' ? (systemDark ? 'dark' : 'light') : themeChoice;
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isReportOpen, setIsReportOpen] = useState(false);
  const [isTabhalOpen, setIsTabhalOpen] = useState(false);
  const [isPendingOpen, setIsPendingOpen] = useState(false);
  // Search of every day: the text it opens with, or null while it is closed
  const [searchAllText, setSearchAllText] = useState<string | null>(null);
  const [shopAccount, setShopAccount] = useState<ShopRef | null>(null);
  // While the choice is automatic, a phone that switches to dark at night takes the app with it
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    document.documentElement.style.colorScheme = theme;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', theme === 'dark' ? '#0F131C' : '#F5EFE3');
  }, [theme]);
  useEffect(() => {
    try {
      if (themeChoice === 'system') localStorage.removeItem(THEME_CHOICE_KEY);
      else localStorage.setItem(THEME_CHOICE_KEY, themeChoice);
      // The old key was rewritten with whatever was showing on every load, so it was
      // never a choice; dropping it is what lets everyone start on automatic.
      localStorage.removeItem('ledger-theme');
    } catch {
      /* the app still works when browser storage is restricted */
    }
  }, [themeChoice]);
  useEffect(() => {
    document.documentElement.lang = lang;
    try {
      localStorage.setItem(LANG_KEY, lang);
    } catch {
      /* the app still works when browser storage is restricted */
    }
  }, [lang]);
  const [activeTab, setActiveTab] = useState<ActiveTab>('booking');
  const [selectedDate, setSelectedDate] = useState<string>(
    getInitialBusinessDate,
  );
  const [isAboutOpen, setIsAboutOpen] = useState(false);

  const [syncState, setSyncState] = useState<SyncState>('disabled');

  // True when the backup is now up to date on this phone, or there is no backup
  const runSync = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setSyncState('disabled');
      return true;
    }
    let synced = false;
    await fullSync((s) => {
      setSyncState(s);
      synced = s === 'idle';
    });
    return synced;
  }, []);

  // Signing out removes this phone's copy of the records, so it waits until the backup
  // holds all of them
  const handleSignOut = async () => {
    if (!(await runSync())) {
      toast(translations[lang].signOutNotSynced);
      return;
    }
    await signOutHere();
  };

  // First cloud sync + tidy the masters + re-sync when back online
  useEffect(() => {
    // The sync tidies the masters too (see fullSync); this one is for a phone with no
    // backup, or one that is offline when it starts. Older bookings fill the masters
    // only after a sync, so the backup's shops are here first and are not added twice.
    (navigator.onLine ? runSync() : Promise.resolve(!isSupabaseConfigured))
      .then(async (synced) => {
        await tidyMasters();
        if (synced) await rememberPastBookings();
      })
      .catch(() => toast(translations[lang].saveFailed));
    const onOnline = () => runSync();
    window.addEventListener('online', onOnline);
    const timer = window.setInterval(() => {
      if (navigator.onLine) runSync();
    }, 60000);
    return () => {
      window.removeEventListener('online', onOnline);
      window.clearInterval(timer);
    };
  }, [runSync]);

  // Every tab opens from its top, not wherever the last one was scrolled to
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [activeTab]);

  // The phone's back gesture: an open sheet closes (see Sheet), any other tab goes
  // back to the first, and from there it takes a second back to leave the app
  const langRef = useRef(lang);
  langRef.current = lang;
  useEffect(
    () => watchBack(() => toast(translations[langRef.current].backAgainToExit)),
    [],
  );
  const awayFromFirstTab = activeTab !== 'booking';
  useEffect(() => {
    if (!awayFromFirstTab) return;
    return pushBackLayer(() => setActiveTab('booking'));
  }, [awayFromFirstTab]);

  // Live queries from local IndexedDB filtered by the active business date
  const bookings =
    useLiveQuery(
      () => db.bookings.where('date').equals(selectedDate).sortBy('serialNo'),
      [selectedDate],
    ) || [];

  const expenses =
    useLiveQuery(
      () => db.expenses.where('date').equals(selectedDate).toArray(),
      [selectedDate],
    ) || [];

  const receivers = useLiveQuery(() => db.receivers.toArray()) || [];

  const goods = useLiveQuery(() => db.goods.toArray()) || [];

  const staff = useLiveQuery(() => db.staff.toArray()) || [];

  // Night settlements: one small row per day, so all of them are cheap to keep in view
  const allSettlements = useLiveQuery(() => db.settlements.toArray()) || [];
  const settlement = allSettlements.find((s) => s.date === selectedDate);
  // A closed day's entries are shown but not changed, until it is opened again
  const dayClosed = settlement?.closed === true;
  const unpaidOpen = useMemo(() => openUnpaid(allSettlements), [allSettlements]);
  // Dues already collected on a later night: booking uuid → that night. Their own day
  // cannot mark them paid as well, or the same money is counted on two nights.
  const collectedOn = useMemo(
    () =>
      new Map(
        allSettlements.flatMap((s) =>
          (s.oldCollected ?? []).map((c) => [c.uuid, s.date] as const),
        ),
      ),
    [allSettlements],
  );
  // Earlier days' To-Pay that the shop did not pay and nobody has collected since
  const pending =
    useLiveQuery(async () => {
      const settlements = await db.settlements.toArray();
      const open = [...openUnpaid(settlements)];
      const rows = open.length
        ? await db.bookings.where('uuid').anyOf(open).toArray()
        : [];
      return pendingDues(rows, settlements, selectedDate);
    }, [selectedDate]) || [];
  const pendingTotal = pending.reduce((n, b) => n + b.amount, 0);

  const allBookings =
    useLiveQuery(
      () => (isReportOpen ? db.bookings.toArray() : []),
      [isReportOpen],
    ) || [];
  const allExpenses =
    useLiveQuery(
      () => (isReportOpen ? db.expenses.toArray() : []),
      [isReportOpen],
    ) || [];

  const handleUpdateBooking = async (
    id: number,
    updated: Partial<BookingEntry>,
  ) => {
    const { row, added } = await db.transaction('rw', db.bookings, db.receivers, db.goods, async () => {
      await db.bookings.update(id, updated);
      const row = await db.bookings.get(id);
      if (!row) throw new Error('Booking no longer exists');
      return { row, added: await rememberMasters(row) };
    });
    if (row.uuid) pushRow('bookings', row.uuid).catch(() => setSyncState('error'));
    uploadMasters(added).catch(() => setSyncState('error'));
    toast(translations[lang].editSuccess);
    celebrate('edit');
  };
  const handleRestoreBooking = async (entry: BookingEntry) => {
    const uuid = entry.uuid || createUuid();
    await restoreBooking({ ...entry, uuid });
    pushRow('bookings', uuid).catch(() => setSyncState('error'));
    toast(translations[lang].restoredSuccess);
    celebrate('undo');
  };
  const handleAddStaff = async (item: Omit<StaffMasterItem, 'id'>) => {
    const uuid = (item as StaffMasterItem).uuid || createUuid();
    await db.staff.add({ ...item, uuid });
    pushRow('staff', uuid).catch(() => setSyncState('error'));
    toast(translations[lang].staffSaved, item.name);
  };
  const handleDeleteStaff = async (id: number) => {
    const row = await db.staff.get(id);
    await db.staff.delete(id);
    if (row?.uuid) deleteRow('staff', row.uuid).catch(() => setSyncState('error'));
    toast(translations[lang].staffDeleted, row?.name);
  };

  // Add a new booking entry
  const handleSaveBooking = async (
    entry: Omit<BookingEntry, 'id' | 'serialNo' | 'createdAt'>,
  ) => {
    const uuid = (entry as BookingEntry).uuid || createUuid();
    // A failed save invites a retry. Never leave an extra booking behind when
    // remembering a shop or goods fails. Cloud writes start only after commit.
    const { nextSerial, added } = await db.transaction('rw', db.bookings, db.receivers, db.goods, async () => {
      const nextSerial = await saveBooking({ ...entry, uuid });
      return { nextSerial, added: await rememberMasters(entry) };
    });
    pushRow('bookings', uuid).catch(() => setSyncState('error'));
    uploadMasters(added).catch(() => setSyncState('error'));
    celebrate('booking');

    toast(
      translations[lang].savingSuccess,
      `#${nextSerial} · ${splitName(entry.receiverShop, lang).primary} · ${formatINR(entry.amount)}`,
    );
  };

  // Delete an entry
  const handleDeleteBooking = async (id: number) => {
    const row = await db.bookings.get(id);
    await db.bookings.delete(id);
    if (row?.uuid) deleteRow('bookings', row.uuid).catch(() => setSyncState('error'));
  };

  // 1-Tap Toggle To-Pay -> Paid
  const handleTogglePaymentStatus = async (
    id: number,
    currentStatus: PaymentStatus,
  ) => {
    const nextStatus: PaymentStatus =
      currentStatus === 'TO_PAY' ? 'PAID' : 'TO_PAY';
    await db.bookings.update(id, {
      paymentStatus: nextStatus,
      isCollected: nextStatus === 'PAID',
    });
    const row = await db.bookings.get(id);
    if (row?.uuid) pushRow('bookings', row.uuid).catch(() => setSyncState('error'));
    toast(
      nextStatus === 'PAID'
        ? translations[lang].markPaidSuccess
        : translations[lang].markToPaySuccess,
      row ? `#${row.serialNo} · ${splitName(row.receiverShop, lang).primary}` : undefined,
    );
  };

  // Add an expense entry
  const handleAddExpense = async (
    entry: Omit<ExpenseEntry, 'id' | 'createdAt'>,
  ) => {
    const uuid = (entry as ExpenseEntry).uuid || createUuid();
    await db.expenses.add({
      ...entry,
      uuid,
      createdAt: Date.now(),
    });
    pushRow('expenses', uuid).catch(() => setSyncState('error'));
    toast(
      translations[lang].expenseSaved,
      [entry.notes, formatINR(entry.amount)].filter(Boolean).join(' · '),
    );
  };

  const handleUpdateExpense = async (
    id: number,
    changes: Pick<ExpenseEntry, 'category' | 'amount' | 'notes'>,
  ) => {
    await db.expenses.update(id, changes);
    const row = await db.expenses.get(id);
    if (row?.uuid) pushRow('expenses', row.uuid).catch(() => setSyncState('error'));
    toast(
      translations[lang].editSuccess,
      [changes.notes, formatINR(changes.amount)].filter(Boolean).join(' · '),
    );
  };

  // Delete an expense
  const handleDeleteExpense = async (id: number) => {
    const row = await db.expenses.get(id);
    await db.expenses.delete(id);
    if (row?.uuid) deleteRow('expenses', row.uuid).catch(() => setSyncState('error'));
    // No toast: the screen shows its own "deleted · Undo" bar
  };
  // Undo puts the same row back, with its id and cloud key
  const handleRestoreExpense = async (entry: ExpenseEntry) => {
    const uuid = entry.uuid || createUuid();
    await db.expenses.put({ ...entry, uuid });
    pushRow('expenses', uuid).catch(() => setSyncState('error'));
    toast(translations[lang].restoredSuccess);
  };

  // The night settlement is written on every keystroke of the driver's cash, so the
  // cloud copy waits until the typing stops
  const settlementPush = useRef(new Map<string, number>());
  const handleUpdateSettlement = async (
    date: string,
    change: (current: DaySettlement) => Partial<DaySettlement>,
  ) => {
    const uuid = await updateSettlement(date, change);
    const timers = settlementPush.current;
    window.clearTimeout(timers.get(uuid));
    timers.set(
      uuid,
      window.setTimeout(() => {
        timers.delete(uuid);
        pushRow('settlements', uuid).catch(() => setSyncState('error'));
      }, 800),
    );
  };
  const handleSetDayClosed = async (closed: boolean) => {
    await handleUpdateSettlement(selectedDate, () => ({ closed }));
    navigator.vibrate?.(15);
    toast(
      closed ? translations[lang].dayClosed : translations[lang].dayReopened,
      shortDate(selectedDate, lang),
    );
  };

  // An earlier day's due collected tonight: added to this night's driver cash
  const handleCollectDue = async (b: BookingEntry) => {
    if (!b.uuid) return;
    if (dayClosed) {
      toast(translations[lang].dayClosedNoSave);
      return;
    }
    const uuid = b.uuid;
    try {
      await handleUpdateSettlement(selectedDate, (s) => ({
        oldCollected: s.oldCollected.some((c) => c.uuid === uuid)
          ? s.oldCollected
          : [
              ...s.oldCollected,
              { uuid, date: b.date, receiverShop: b.receiverShop, amount: b.amount },
            ],
      }));
      navigator.vibrate?.(15);
      celebrate('paid');
      toast(
        translations[lang].dueCollected,
        `${splitName(b.receiverShop, lang).primary} · ${formatINR(b.amount)}`,
      );
    } catch {
      toast(translations[lang].saveFailed);
    }
  };

  // A booking found in the search or a shop's account: its day opens in the notebook
  const openDay = (date: string) => {
    setSearchAllText(null);
    setShopAccount(null);
    setIsPendingOpen(false);
    setSelectedDate(date);
    setActiveTab('note');
  };

  // Master handlers
  const handleAddReceiver = async (item: Omit<ReceiverMasterItem, 'id'>) => {
    const uuid = (item as ReceiverMasterItem).uuid || createUuid();
    await db.receivers.add({ ...item, uuid });
    pushRow('receivers', uuid).catch(() => setSyncState('error'));
    toast(translations[lang].shopSaved, splitName(item.shopName, lang).primary);
  };

  const handleDeleteReceiver = async (id: number) => {
    const row = await db.receivers.get(id);
    await db.receivers.delete(id);
    if (row?.uuid) deleteRow('receivers', row.uuid).catch(() => setSyncState('error'));
    toast(
      translations[lang].shopDeleted,
      row ? splitName(row.shopName, lang).primary : undefined,
    );
  };

  const handleAddGoods = async (item: Omit<GoodsMasterItem, 'id'>) => {
    const uuid = (item as GoodsMasterItem).uuid || createUuid();
    await db.goods.add({ ...item, uuid });
    pushRow('goods', uuid).catch(() => setSyncState('error'));
    toast(translations[lang].goodsSaved, splitName(item.name, lang).primary);
  };

  // Editing a master. A new name is carried to the bookings that use the old one.
  const handleUpdateReceiver = async (
    id: number,
    changes: Pick<ReceiverMasterItem, 'shopName' | 'town' | 'phone'>,
  ) => {
    const before = await db.receivers.get(id);
    await db.receivers.update(id, changes);
    if (before?.uuid) pushRow('receivers', before.uuid).catch(() => setSyncState('error'));
    if (before && before.shopName !== changes.shopName) {
      const renamed = await renameShop(before.shopName, before.town, changes.shopName);
      pushRows('bookings', renamed).catch(() => setSyncState('error'));
    }
    toast(translations[lang].editSuccess, splitName(changes.shopName, lang).primary);
  };

  const handleUpdateGoods = async (
    id: number,
    changes: Pick<GoodsMasterItem, 'name' | 'defaultRate'>,
  ) => {
    const before = await db.goods.get(id);
    await db.goods.update(id, changes);
    if (before?.uuid) pushRow('goods', before.uuid).catch(() => setSyncState('error'));
    if (before && before.name !== changes.name) {
      const renamed = await renameGoods(before.name, changes.name);
      pushRows('bookings', renamed).catch(() => setSyncState('error'));
    }
    toast(translations[lang].editSuccess, splitName(changes.name, lang).primary);
  };

  const handleUpdateStaff = async (
    id: number,
    changes: Omit<StaffMasterItem, 'id' | 'uuid'>,
  ) => {
    const before = await db.staff.get(id);
    await db.staff.update(id, changes);
    if (before?.uuid) pushRow('staff', before.uuid).catch(() => setSyncState('error'));
    toast(translations[lang].editSuccess, splitName(changes.name, lang).primary);
  };

  const handleDeleteGoods = async (id: number) => {
    const row = await db.goods.get(id);
    await db.goods.delete(id);
    if (row?.uuid) deleteRow('goods', row.uuid).catch(() => setSyncState('error'));
    toast(
      translations[lang].goodsDeleted,
      row ? splitName(row.name, lang).primary : undefined,
    );
  };

  return (
    <div className="relative mx-auto flex min-h-dvh w-full max-w-[480px] flex-col bg-paper font-tamil shadow-lift selection:bg-pen-200">
      {/* Top Mobile Header with LorryLedger Logo, Settings & Calendar Navigator */}
      <TopHeader
        lang={lang}
        onOpenSettings={() => setIsSettingsOpen(true)}
        selectedDate={selectedDate}
        onSelectDate={setSelectedDate}
      />

      {/* PWA install banner (Android prompt + iOS manual hint) */}
      <InstallPrompt lang={lang} />

      {/* Main Screen Content */}
      <main key={activeTab} className="screen-in flex-1">
        {activeTab === 'booking' && (
          <BookingForm
            lang={lang}
            receivers={receivers}
            goods={goods}
            onSave={handleSaveBooking}
            currentDate={selectedDate}
            dayClosed={dayClosed}
          />
        )}

        {activeTab === 'note' && (
          <RuledNoteView
            lang={lang}
            bookings={bookings}
            onDelete={handleDeleteBooking}
            onTogglePaymentStatus={handleTogglePaymentStatus}
            selectedDate={selectedDate}
            onNewBooking={() => setActiveTab('booking')}
            onUpdateBooking={handleUpdateBooking}
            onRestoreBooking={handleRestoreBooking}
            onOpenReport={() => setIsReportOpen(true)}
            onOpenTabhal={() => setIsTabhalOpen(true)}
            pendingCount={pending.length}
            pendingTotal={pendingTotal}
            onOpenPending={() => setIsPendingOpen(true)}
            onOpenSearchAll={(text) => setSearchAllText(text)}
            dayClosed={dayClosed}
            unpaidOpen={unpaidOpen}
            collectedOn={collectedOn}
            receivers={receivers}
            goods={goods}
          />
        )}

        {activeTab === 'expenses' && (
          <ExpensesAndSettlement
            key={selectedDate}
            lang={lang}
            expenses={expenses}
            bookings={bookings}
            staff={staff}
            onAddExpense={handleAddExpense}
            onUpdateExpense={handleUpdateExpense}
            onDeleteExpense={handleDeleteExpense}
            onRestoreExpense={handleRestoreExpense}
            settlement={settlement}
            onUpdateSettlement={(change) =>
              handleUpdateSettlement(selectedDate, change)
            }
            pendingCount={pending.length}
            pendingTotal={pendingTotal}
            onOpenPending={() => setIsPendingOpen(true)}
            currentDate={selectedDate}
            dayClosed={dayClosed}
            onSetDayClosed={handleSetDayClosed}
            collectedOn={collectedOn}
          />
        )}

        {activeTab === 'masters' && (
          <MastersModule
            lang={lang}
            receivers={receivers}
            goods={goods}
            staff={staff}
            onAddStaff={handleAddStaff}
            onUpdateStaff={handleUpdateStaff}
            onDeleteStaff={handleDeleteStaff}
            onAddReceiver={handleAddReceiver}
            onUpdateReceiver={handleUpdateReceiver}
            onDeleteReceiver={handleDeleteReceiver}
            onAddGoods={handleAddGoods}
            onUpdateGoods={handleUpdateGoods}
            onDeleteGoods={handleDeleteGoods}
          />
        )}
      </main>

      {/* Bottom Navigation Bar */}
      <NavigationTabs
        activeTab={activeTab}
        onTabChange={setActiveTab}
        lang={lang}
        todayCount={bookings.length}
      />

      <SettingsSheet
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        lang={lang}
        onLang={setLang}
        themeChoice={themeChoice}
        onThemeChoice={setThemeChoice}
        onOpenAbout={() => setIsAboutOpen(true)}
        syncState={syncState}
        onRetrySync={runSync}
        account={account}
        onSignOut={handleSignOut}
      />

      {/* About Us: opened from Settings, and sits over it */}
      <AboutModal
        isOpen={isAboutOpen}
        onClose={() => setIsAboutOpen(false)}
        lang={lang}
      />

      {isTabhalOpen && (
        <TabhalSheet
          open
          onClose={() => setIsTabhalOpen(false)}
          lang={lang}
          date={selectedDate}
          bookings={bookings}
          pending={pending}
        />
      )}

      <PendingDuesSheet
        open={isPendingOpen}
        onClose={() => setIsPendingOpen(false)}
        lang={lang}
        dues={pending}
        receivers={receivers}
        onOpenShop={(b) =>
          setShopAccount({ name: b.receiverShop, town: b.destination })
        }
        collectDate={selectedDate}
        onCollect={handleCollectDue}
      />

      {searchAllText !== null && (
        <SearchAllSheet
          onClose={() => setSearchAllText(null)}
          lang={lang}
          initialText={searchAllText}
          unpaidOpen={unpaidOpen}
          onOpenDay={openDay}
          onOpenShop={setShopAccount}
        />
      )}

      {shopAccount && (
        <ShopAccountSheet
          key={`${shopAccount.town}|${shopAccount.name}`}
          shop={shopAccount}
          onClose={() => setShopAccount(null)}
          lang={lang}
          receivers={receivers}
          unpaidOpen={unpaidOpen}
          onOpenDay={openDay}
        />
      )}

      {isReportOpen && (
        <ReportModal
          isOpen
          onClose={() => setIsReportOpen(false)}
          lang={lang}
          selectedDate={selectedDate}
          dailyBookings={bookings}
          dailyExpenses={expenses}
          allBookings={allBookings}
          allExpenses={allExpenses}
          settlements={allSettlements}
        />
      )}
      <Toaster />
    </div>
  );
}

export default App;
