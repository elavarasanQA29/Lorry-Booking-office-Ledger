import React, { useState, useRef } from 'react';
import {
  BookOpenText,
  Check,
  ChevronRight,
  CircleCheck,
  HandCoins,
  Lock,
  MapPin,
  Search,
  SearchX,
  SquarePen,
  Trash2,
  Truck,
  X,
  Printer,
  Pencil,
} from 'lucide-react';
import type {
  Language,
  BookingEntry,
  DestinationTown,
  PaymentStatus,
  ReceiverMasterItem,
  GoodsMasterItem,
} from '../types';
import { translations } from '../i18n/translations';
import { TOWNS, formatINR, splitName, townLabel } from '../lib/format';
import { shortDate } from '../lib/date';
import { celebrate } from '../lib/celebrate';
import { EditBookingModal } from './EditBookingModal';
import { toast } from './ui/Toast';
import { ConfirmSheet } from './ui/ConfirmSheet';
import { UndoBar } from './ui/UndoBar';

interface Props {
  lang: Language;
  bookings: BookingEntry[];
  onDelete: (id: number) => Promise<void>;
  onTogglePaymentStatus: (
    id: number,
    currentStatus: PaymentStatus,
  ) => Promise<void>;
  selectedDate: string;
  onNewBooking: () => void;
  onUpdateBooking: (id: number, entry: Partial<BookingEntry>) => Promise<void>;
  onRestoreBooking: (entry: BookingEntry) => Promise<void>;
  onOpenReport: () => void;
  onOpenTabhal: () => void;
  // Earlier days' To-Pay that the shop did not pay
  pendingCount: number;
  pendingTotal: number;
  onOpenPending: () => void;
  // Search every day's bookings, starting from what was typed here
  onOpenSearchAll: (text: string) => void;
  // A closed day's page is read, not changed
  dayClosed: boolean;
  // Bookings marked "not paid" at a night settlement and not collected since
  unpaidOpen: Set<string>;
  // Dues collected on a later night (booking uuid → that night): cannot be marked paid here
  collectedOn: Map<string, string>;
  receivers: ReceiverMasterItem[];
  goods: GoodsMasterItem[];
}

export const RuledNoteView: React.FC<Props> = ({
  lang,
  bookings,
  onDelete,
  onTogglePaymentStatus,
  onNewBooking,
  onUpdateBooking,
  onRestoreBooking,
  onOpenReport,
  onOpenTabhal,
  pendingCount,
  pendingTotal,
  onOpenPending,
  onOpenSearchAll,
  dayClosed,
  unpaidOpen,
  collectedOn,
  receivers,
  goods,
}) => {
  const t = translations[lang];
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedTown, setSelectedTown] = useState<DestinationTown | 'ALL'>(
    'ALL',
  );
  const [pendingDelete, setPendingDelete] = useState<BookingEntry | null>(null);
  const [editingBooking, setEditingBooking] = useState<BookingEntry | null>(
    null,
  );
  const [undoEntry, setUndoEntry] = useState<BookingEntry | null>(null);
  // Once collected on another night, changing the original booking could
  // duplicate its cash or leave a collection without a matching booking.
  const canChange = (b: BookingEntry) => !dayClosed && !collectedOn.has(b.uuid ?? '');
  const busy = useRef(false);
  const remove = async () => {
    if (!pendingDelete || pendingDelete.id === undefined || !canChange(pendingDelete) || busy.current)
      return;
    busy.current = true;
    try {
      await onDelete(pendingDelete.id);
      setUndoEntry({ ...pendingDelete });
      setPendingDelete(null);
    } catch {
      toast(t.saveFailed);
    } finally {
      busy.current = false;
    }
  };
  const undo = async () => {
    if (!undoEntry || busy.current) return;
    busy.current = true;
    try {
      await onRestoreBooking(undoEntry);
      setUndoEntry(null);
    } catch {
      toast(t.saveFailed);
    } finally {
      busy.current = false;
    }
  };
  // Only the entry that was just ticked gets the stamp animation, not the whole list
  const [justPaidId, setJustPaidId] = useState<number | null>(null);

  // Filter bookings
  const filteredBookings = bookings.filter((b) => {
    const matchesSearch =
      b.receiverShop.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (b.senderShop &&
        b.senderShop.toLowerCase().includes(searchTerm.toLowerCase())) ||
      b.itemType.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesTown =
      selectedTown === 'ALL' || b.destination === selectedTown;
    return matchesSearch && matchesTown;
  });

  // Calculate live totals
  const totalQuantity = bookings.reduce((sum, b) => sum + b.quantity, 0);
  const paidCash = bookings
    .filter((b) => b.paymentStatus === 'PAID')
    .reduce((sum, b) => sum + b.amount, 0);
  const toPayCash = bookings
    .filter((b) => b.paymentStatus === 'TO_PAY')
    .reduce((sum, b) => sum + b.amount, 0);

  const townFilters = [
    { key: 'ALL' as const, label: t.allTowns, count: bookings.length },
    ...TOWNS.map((town) => ({
      key: town.key,
      label: town[lang],
      count: bookings.filter((b) => b.destination === town.key).length,
    })),
  ];

  // A booking saved without a sender carries this label; it is not worth a line of its own
  const isCounterBooking = (sender?: string) =>
    !sender ||
    sender === translations.ta.counterBooking ||
    sender === translations.en.counterBooking;

  const handleTogglePaid = async (b: BookingEntry) => {
    if (b.id === undefined || !canChange(b) || busy.current) return;
    busy.current = true;
    try {
      await onTogglePaymentStatus(b.id, b.paymentStatus);
      if (b.paymentStatus === 'TO_PAY') {
        setJustPaidId(b.id);
        navigator.vibrate?.(15);
        celebrate('paid');
      } else setJustPaidId(null);
    } catch {
      toast(t.saveFailed);
    } finally {
      busy.current = false;
    }
  };

  return (
    <div
      className="px-4 pt-4"
      style={{ paddingBottom: 'calc(var(--nav-h) + var(--safe-b) + 92px)' }}
    >
      <div className="flex items-end justify-between gap-3">
        <h1 className="text-[21px] font-extrabold leading-tight text-ink">
          {t.tabNote}
        </h1>
        <span className="flex-shrink-0 pb-0.5 text-[14px] font-semibold text-ink-500">
          {bookings.length} {t.entries}
        </span>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2">
        {/* The driver's sheet for the 4 AM loading */}
        <button
          type="button"
          onClick={onOpenTabhal}
          className="chip w-full text-pen-800"
        >
          <Truck className="h-5 w-5" />
          {t.tabhalBtn}
        </button>
        <button
          type="button"
          onClick={onOpenReport}
          className="chip w-full text-pen-800"
        >
          <Printer className="h-5 w-5" />
          {t.reportBtn}
        </button>
        {/* Bookings of any day, by shop, sender or goods */}
        <button
          type="button"
          onClick={() => onOpenSearchAll('')}
          className="chip col-span-2 w-full text-pen-800"
        >
          <Search className="h-5 w-5" />
          {t.searchAllBtn}
        </button>
      </div>

      {dayClosed && (
        <div className="mt-2 flex items-center gap-2.5 rounded-2xl border-2 border-leaf-600/50 bg-leaf-50 px-4 py-2.5">
          <Lock className="h-5 w-5 flex-shrink-0 text-leaf-700" />
          <p className="text-[14.5px] font-bold leading-snug text-ink-700">
            <span className="text-leaf-800">{t.dayClosed}</span> ·{' '}
            {t.dayClosedNote}
          </p>
        </div>
      )}

      {/* Money still owed from earlier days, so it is not forgotten on an old page */}
      {pendingCount > 0 && (
        <button
          type="button"
          onClick={onOpenPending}
          className="press mt-2 flex min-h-[52px] w-full items-center gap-3 rounded-2xl border border-kumkum-200 bg-kumkum-50 px-4 py-2 text-left"
        >
          <HandCoins className="h-6 w-6 flex-shrink-0 text-kumkum-600 dark:text-kumkum-700" />
          <span className="min-w-0 flex-1 text-[15px] font-bold leading-snug text-ink">
            {t.pendingDuesTitle}
            <span className="ml-1.5 font-semibold text-ink-500">· {pendingCount}</span>
          </span>
          <span className="flex-shrink-0 text-[17px] font-extrabold text-kumkum-700">
            {formatINR(pendingTotal)}
          </span>
          <ChevronRight className="h-5 w-5 flex-shrink-0 text-ink-400" />
        </button>
      )}
      {bookings.length > 0 && (
        <>
          {/* Search */}
          <div className="relative mt-3">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-ink-400" />
            <input
              type="text"
              autoComplete="off"
              enterKeyHint="search"
              aria-label={t.searchNote}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={t.searchNote}
              className="field min-h-[50px] pl-12 pr-12 text-[16px]"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                aria-label={t.close}
                className="icon-btn absolute right-1 top-1/2 -translate-y-1/2"
              >
                <X className="h-5 w-5" />
              </button>
            )}
          </div>

          {/* Town filter, with how many entries each town has */}
          <div
            role="radiogroup"
            aria-label={t.town}
            className="no-scrollbar -mx-4 mt-2.5 flex gap-2 overflow-x-auto px-4"
          >
            {townFilters.map((item) => (
              <button
                key={item.key}
                type="button"
                role="radio"
                aria-checked={selectedTown === item.key}
                onClick={() => setSelectedTown(item.key)}
                className="chip min-h-[40px] flex-shrink-0 px-3.5 text-[14.5px]"
              >
                <span>{item.label}</span>
                <span className="font-extrabold opacity-60 dark:opacity-100">{item.count}</span>
              </button>
            ))}
          </div>
        </>
      )}

      {/* The ledger page */}
      <div className="ledger mt-3.5 overflow-hidden rounded-2xl border border-paper-300 shadow-card">
        {bookings.length === 0 ? (
          <div className="relative flex min-h-[320px] flex-col items-center justify-center px-6 py-10 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-pen-50 text-pen-600 dark:text-pen-800">
              <BookOpenText className="h-8 w-8" />
            </div>
            <p className="mt-4 text-[16px] font-semibold leading-relaxed text-ink-600">
              {t.emptyNote}
            </p>
            <button
              type="button"
              onClick={onNewBooking}
              className="btn btn-primary mt-5"
            >
              <SquarePen className="h-5 w-5" />
              <span>{t.tabNew}</span>
            </button>
          </div>
        ) : filteredBookings.length === 0 ? (
          <div className="flex min-h-[200px] flex-col items-center justify-center px-6 py-10 text-center">
            <SearchX className="h-9 w-9 text-ink-300" />
            <p className="mt-3 text-[16px] font-semibold text-ink-500">
              {t.noMatches}
            </p>
            {/* Not on this page: perhaps on another day's */}
            {searchTerm.trim() && (
              <button
                type="button"
                onClick={() => onOpenSearchAll(searchTerm.trim())}
                className="btn btn-primary mt-4"
              >
                <Search className="h-5 w-5" />
                <span>{t.searchAllBtn}</span>
              </button>
            )}
          </div>
        ) : (
          filteredBookings.map((b) => {
            const toPay = b.paymentStatus === 'TO_PAY';
            const collectedNight = collectedOn.get(b.uuid ?? '');
            return (
              <article key={b.id} className="ledger-row flex">
                {/* Margin: serial number, as written in the notebook */}
                <div className="flex w-[52px] flex-shrink-0 justify-center pt-3">
                  <span className="text-[17px] font-extrabold leading-snug text-pen-700 dark:text-pen-800">
                    {b.serialNo}
                  </span>
                </div>

                <div className="min-w-0 flex-1 pb-1.5 pl-3.5 pr-3.5 pt-3">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="min-w-0 text-[16.5px] font-bold leading-snug text-ink">
                      {splitName(b.receiverShop, lang).primary}
                    </h3>
                    <span className="flex-shrink-0 text-[18px] font-extrabold leading-snug text-ink">
                      <span className={toPay ? 'highlight' : undefined}>
                        {formatINR(b.amount)}
                      </span>
                    </span>
                  </div>

                  <p className="mt-1.5 text-[14px] font-medium leading-relaxed text-ink-600">
                    <span className="mr-1.5 inline-flex items-center gap-1 rounded-md bg-paper-200 px-1.5 align-baseline text-[13px] font-bold text-ink-700">
                      <MapPin className="h-3.5 w-3.5" />
                      {townLabel(b.destination, lang)}
                    </span>
                    {splitName(b.itemType, lang).primary || '—'}
                    <span className="mx-1.5 text-ink-300">·</span>
                    <span className="whitespace-nowrap font-bold text-ink-700">
                      {b.isLumpSum
                        ? `${b.quantity} ${t.loadUnit}`
                        : `${b.quantity} × ${formatINR(b.ratePerUnit)}`}
                    </span>
                  </p>

                  <div className="mt-2 flex min-h-[44px] items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-2">
                      {/* Marked "not paid" at a night settlement and still owed */}
                      {toPay && unpaidOpen.has(b.uuid ?? '') && (
                        <span className="flex-shrink-0 rounded-md bg-kumkum-50 px-1.5 text-[13px] font-extrabold leading-6 text-kumkum-700">
                          {t.pendingBadge}
                        </span>
                      )}
                      <span className="min-w-0 truncate text-[13px] font-medium text-ink-400">
                        {isCounterBooking(b.senderShop) ? '' : b.senderShop}
                      </span>
                    </span>

                    {/* 1-tap tick: To-Pay becomes Paid when the cash comes in (tap the stamp to undo) */}
                    {collectedNight ? (
                      <span className="flex-shrink-0 rounded-full bg-leaf-50 px-3 py-1 text-[14px] font-extrabold text-leaf-700">
                        {t.collectedBtn} {shortDate(collectedNight, lang)}
                      </span>
                    ) : dayClosed ? (
                      toPay ? (
                        <span className="flex-shrink-0 rounded-full bg-marigold-50 px-3 py-1 text-[14px] font-extrabold text-marigold-800">
                          {t.payToPay}
                        </span>
                      ) : (
                        <span className="stamp flex-shrink-0">
                          <CircleCheck className="h-4 w-4" strokeWidth={2.6} />
                          {t.paidStamp}
                        </span>
                      )
                    ) : toPay ? (
                      <button
                        type="button"
                        onClick={() => handleTogglePaid(b)}
                        className="press inline-flex min-h-[44px] flex-shrink-0 items-center gap-1.5 rounded-full bg-marigold-400 pl-3.5 pr-4 text-[15px] font-extrabold text-marigold-900"
                      >
                        <Check className="h-5 w-5" strokeWidth={3} />
                        <span>{t.markPaid}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleTogglePaid(b)}
                        className="press flex min-h-[44px] flex-shrink-0 items-center"
                      >
                        <span
                          className={`stamp ${justPaidId === b.id ? 'stamp-in' : ''}`}
                        >
                          <CircleCheck className="h-4 w-4" strokeWidth={2.6} />
                          {t.paidStamp}
                        </span>
                      </button>
                    )}
                  </div>

                  {/* Edit and delete sit under the entry and say what they do, away
                      from the payment tick so a thumb aiming for one cannot hit the other */}
                  {collectedNight && !dayClosed && (
                    <p className="pb-2 text-[13px] font-medium text-ink-600">{t.undoCollectionFirst}</p>
                  )}
                  {canChange(b) && (
                  <div className="-ml-2.5 mt-0.5 flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setEditingBooking(b)}
                      className="press inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-2.5 text-[14px] font-bold text-ink-600 hover:bg-paper-200"
                    >
                      <Pencil className="h-4 w-4" />
                      <span>{t.editBooking}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingDelete(b)}
                      className="press inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-2.5 text-[14px] font-bold text-ink-500 hover:bg-kumkum-50 hover:text-kumkum-600"
                    >
                      <Trash2 className="h-4 w-4" />
                      <span>{t.delete}</span>
                    </button>
                  </div>
                  )}
                </div>
              </article>
            );
          })
        )}
      </div>

      {/* Day totals: docked above the tabs, like the running total at the foot of the page */}
      <div
        className="fixed left-1/2 z-30 w-full max-w-[480px] -translate-x-1/2 border-t border-paper-300 bg-paper-50 shadow-bar"
        // Runs to the bottom edge so the dock floats over the bar, not over a gap of page
        style={{ bottom: 0, paddingBottom: 'calc(var(--nav-h) + var(--safe-b))' }}
      >
        <dl className="grid grid-cols-3 divide-x divide-paper-300">
          <div className="px-1 py-2.5 text-center">
            <dt className="text-[12.5px] font-semibold leading-tight text-ink-500">
              {t.totalParcels}
            </dt>
            <dd className="mt-0.5 text-[19px] font-extrabold leading-tight text-ink">
              {totalQuantity}
            </dd>
          </div>
          <div className="px-1 py-2.5 text-center">
            <dt className="text-[12.5px] font-semibold leading-tight text-ink-500">
              {t.counterCash}
            </dt>
            <dd className="mt-0.5 text-[19px] font-extrabold leading-tight text-leaf-700">
              {formatINR(paidCash)}
            </dd>
          </div>
          <div className="px-1 py-2.5 text-center">
            <dt className="text-[12.5px] font-semibold leading-tight text-ink-500">
              {t.driverToPay}
            </dt>
            <dd className="mt-0.5 text-[19px] font-extrabold leading-tight text-marigold-700">
              {formatINR(toPayCash)}
            </dd>
          </div>
        </dl>
      </div>

      {undoEntry && (
        <UndoBar
          message={`#${undoEntry.serialNo} · ${t.deletedEntryToast}`}
          undoLabel={t.undoBtn}
          onUndo={undo}
          onDone={() => setUndoEntry(null)}
        />
      )}
      {editingBooking && canChange(editingBooking) && (
        <EditBookingModal
          booking={editingBooking}
          lang={lang}
          receivers={receivers}
          goods={goods}
          onClose={() => setEditingBooking(null)}
          onSave={onUpdateBooking}
        />
      )}
      <ConfirmSheet
        open={pendingDelete !== null && canChange(pendingDelete)}
        question={t.deleteConfirm}
        detail={
          pendingDelete
            ? `#${pendingDelete.serialNo} · ${splitName(pendingDelete.receiverShop, lang).primary} · ${formatINR(pendingDelete.amount)}`
            : undefined
        }
        confirmLabel={t.delete}
        cancelLabel={t.cancel}
        onCancel={() => setPendingDelete(null)}
        onConfirm={remove}
      />
    </div>
  );
};
