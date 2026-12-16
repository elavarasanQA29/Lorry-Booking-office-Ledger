import React, { useState, useRef } from 'react';
import {
  Check,
  ChevronRight,
  CircleCheck,
  Fuel,
  HandCoins,
  HardHat,
  Lock,
  LockOpen,
  Pencil,
  Plus,
  Receipt,
  RotateCcw,
  Trash2,
  Utensils,
  Users,
  X,
} from 'lucide-react';
import type {
  Language,
  ExpenseEntry,
  ExpenseCategory,
  BookingEntry,
  StaffMasterItem,
  DaySettlement,
} from '../types';
import { translations } from '../i18n/translations';
import { formatINR, splitName } from '../lib/format';
import { driverExpected } from '../lib/settlement';
import { shortDate } from '../lib/date';
import { ConfirmSheet } from './ui/ConfirmSheet';
import { UndoBar } from './ui/UndoBar';
import { toast } from './ui/Toast';
import { NumberField } from './ui/NumberField';
import { EditExpenseSheet } from './EditExpenseSheet';

interface Props {
  lang: Language;
  expenses: ExpenseEntry[];
  bookings: BookingEntry[];
  staff: StaffMasterItem[];
  onAddExpense: (
    entry: Omit<ExpenseEntry, 'id' | 'createdAt'>,
  ) => Promise<void>;
  onUpdateExpense: (
    id: number,
    changes: Pick<ExpenseEntry, 'category' | 'amount' | 'notes'>,
  ) => Promise<void>;
  onDeleteExpense: (id: number) => Promise<void>;
  onRestoreExpense: (entry: ExpenseEntry) => Promise<void>;
  // This night's settlement, kept per day so it is still there after the app closes
  settlement?: DaySettlement;
  onUpdateSettlement: (
    change: (current: DaySettlement) => Partial<DaySettlement>,
  ) => Promise<void>;
  // Earlier days' To-Pay that the shop did not pay
  pendingCount: number;
  pendingTotal: number;
  onOpenPending: () => void;
  currentDate: string;
  // A closed day's expenses and settlement are shown, not changed
  dayClosed: boolean;
  onSetDayClosed: (closed: boolean) => Promise<void>;
  // Dues collected on a later night (booking uuid → that night): locked here
  collectedOn: Map<string, string>;
}

export const ExpensesAndSettlement: React.FC<Props> = ({
  lang,
  expenses,
  bookings,
  staff,
  onAddExpense,
  onUpdateExpense,
  onDeleteExpense,
  onRestoreExpense,
  settlement,
  onUpdateSettlement,
  pendingCount,
  pendingTotal,
  onOpenPending,
  currentDate,
  dayClosed,
  onSetDayClosed,
  collectedOn,
}) => {
  const t = translations[lang];
  const [confirmDay, setConfirmDay] = useState<'close' | 'reopen' | null>(null);
  const setClosed = async (closed: boolean) => {
    setConfirmDay(null);
    try {
      await onSetDayClosed(closed);
      if (closed) setUndoExpense(null);
    } catch {
      toast(t.saveFailed);
    }
  };

  const categories = [
    { key: 'OFFICE_ASSISTANT', label: t.officeAssistantWage, Icon: Users },
    { key: 'LOADMAN_WAGE', label: t.catLoadman, Icon: HardHat },
    { key: 'DIESEL', label: t.catDiesel, Icon: Fuel },
    { key: 'DRIVER_BATTA', label: t.catBatta, Icon: Utensils },
    { key: 'TOLL_OTHER', label: t.catToll, Icon: Receipt },
  ] as const;

  const categoryOf = (key: ExpenseCategory) =>
    categories.find((c) => c.key === key) ?? categories[4];

  // Expense form
  const [category, setCategory] = useState<ExpenseCategory>('LOADMAN_WAGE');
  const saving = useRef(false);
  // The amount follows the chosen category's usual wage until the owner types another
  const [amountEntered, setAmountEntered] = useState<number | null>(null);
  const [notes, setNotes] = useState('');
  const [amountMissing, setAmountMissing] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<ExpenseEntry | null>(null);
  const [undoExpense, setUndoExpense] = useState<ExpenseEntry | null>(null);
  const [editingExpense, setEditingExpense] = useState<ExpenseEntry | null>(
    null,
  );
  const [payAgain, setPayAgain] = useState<StaffMasterItem | null>(null);

  // Night settlement. The driver should bring the To-Pay of every shop that paid, plus
  // old dues collected on the way. What he did bring follows that until the owner types it,
  // and what is typed is saved for the day.
  const toPayBookings = bookings.filter((b) => b.paymentStatus === 'TO_PAY');
  const unpaid = new Set(settlement?.unpaid ?? []);
  const oldCollected = settlement?.oldCollected ?? [];
  const shouldBring = driverExpected(bookings, settlement);
  // What is being typed shows at once; the saved value catches up underneath
  const [cashDraft, setCashDraft] = useState<number | null>(null);
  const savedCash = settlement?.driverCash ?? null;
  const typedCash = cashDraft ?? savedCash;
  const driverReturnedCash = typedCash ?? shouldBring;
  const driverDifference = driverReturnedCash - shouldBring;
  const setDriverCash = (value: number | null) => {
    setCashDraft(value);
    onUpdateSettlement(() => ({ driverCash: value })).catch(() =>
      toast(t.saveFailed),
    );
  };
  const toggleUnpaid = (b: BookingEntry) => {
    const uuid = b.uuid;
    if (!uuid) return;
    navigator.vibrate?.(10);
    onUpdateSettlement((s) => ({
      unpaid: s.unpaid.includes(uuid)
        ? s.unpaid.filter((u) => u !== uuid)
        : [...s.unpaid, uuid],
    })).catch(() => toast(t.saveFailed));
  };
  const uncollect = (uuid: string) => {
    onUpdateSettlement((s) => ({
      oldCollected: s.oldCollected.filter((c) => c.uuid !== uuid),
    }))
      .then(() => toast(t.dueBackToPending))
      .catch(() => toast(t.saveFailed));
  };

  // Calculations
  const counterPaidCash = bookings
    .filter((b) => b.paymentStatus === 'PAID')
    .reduce((sum, b) => sum + b.amount, 0);

  const totalExpenses = expenses.reduce((sum, e) => sum + e.amount, 0);

  // Expected Cash Drawer Total = (Counter Paid + Driver Returned Cash) - Total Expenses
  const expectedCashInHand =
    counterPaidCash + driverReturnedCash - totalExpenses;

  const staffCategory = (member: StaffMasterItem): ExpenseCategory =>
    member.role === 'LOADMAN'
      ? 'LOADMAN_WAGE'
      : member.role === 'DRIVER'
        ? 'DRIVER_BATTA'
        : 'OFFICE_ASSISTANT';
  const staffFor = (key: ExpenseCategory) =>
    staff.find((s) => staffCategory(s) === key);
  const usualAmount = (key: ExpenseCategory) =>
    staffFor(key)?.defaultWage ??
    {
      OFFICE_ASSISTANT: 450,
      LOADMAN_WAGE: 700,
      DRIVER_BATTA: 600,
      DIESEL: 1000,
      TOLL_OTHER: 100,
    }[key];
  const amount = amountEntered ?? usualAmount(category);
  // Staff are stored as "Tamil (English)"; show only the reader's language
  const staffName = (member: StaffMasterItem) =>
    splitName(member.name, lang).primary;

  const handleExpenseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!Number.isFinite(amount) || amount <= 0) {
      setAmountMissing(true);
      return;
    }

    if (saving.current) return;
    saving.current = true;
    try {
      await onAddExpense({
        date: currentDate,
        category,
        amount,
        notes: notes.trim(),
      });

      navigator.vibrate?.(15);
      setNotes('');
    } catch {
      toast(t.saveFailed);
    } finally {
      saving.current = false;
    }
  };

  const selectCategory = (key: ExpenseCategory) => {
    setCategory(key);
    setAmountEntered(null);
    const member = staffFor(key);
    setNotes(member ? staffName(member) : '');
    setAmountMissing(false);
  };
  // A wage counts as paid when this day has an expense of the staff member's kind that
  // names them, in either language (the tap writes the name in the language showing)
  const paidToday = (member: StaffMasterItem) => {
    const names = [
      member.name,
      splitName(member.name, 'ta').primary,
      splitName(member.name, 'en').primary,
    ].map((n) => n.trim());
    return expenses.some(
      (e) =>
        e.category === staffCategory(member) &&
        names.includes((e.notes ?? '').trim()),
    );
  };
  // One tap pays; a second tap on someone already paid asks first
  const tapStaff = (member: StaffMasterItem) => {
    if (paidToday(member)) setPayAgain(member);
    else payStaff(member);
  };
  const payStaff = async (member: StaffMasterItem) => {
    if (saving.current || member.defaultWage <= 0) return;
    saving.current = true;
    try {
      await onAddExpense({
        date: currentDate,
        category: staffCategory(member),
        amount: member.defaultWage,
        notes: staffName(member),
      });
    } catch {
      toast(t.saveFailed);
    } finally {
      saving.current = false;
    }
  };

  return (
    <div
      className="space-y-5 px-4 pt-4"
      style={{ paddingBottom: 'calc(var(--nav-h) + var(--safe-b) + 28px)' }}
    >
      <h1 className="text-[21px] font-extrabold leading-tight text-ink">
        {t.expenseTitle}
      </h1>

      {/* A closed day: shown as it was left, with the way to open it again */}
      {dayClosed && (
        <div className="rounded-2xl border-2 border-leaf-600/50 bg-leaf-50 px-4 py-3">
          <div className="flex items-center gap-3">
            <Lock className="h-6 w-6 flex-shrink-0 text-leaf-700" />
            <div className="min-w-0 flex-1">
              <p className="text-[16px] font-extrabold text-leaf-800">{t.dayClosed}</p>
              <p className="text-[13.5px] font-semibold text-ink-600">
                {t.dayClosedNote}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setConfirmDay('reopen')}
            className="press mt-3 flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-full bg-paper-50 px-3.5 text-[14.5px] font-extrabold text-ink-700 shadow-card"
          >
            <LockOpen className="h-4 w-4" />
            {t.reopenDayBtn}
          </button>
        </div>
      )}

      {/* 1. Quick Add Expense (e.g. at 4 AM) */}
      {!dayClosed && (
      <form
        onSubmit={handleExpenseSubmit}
        noValidate
        className="rounded-3xl border border-paper-300 bg-paper-50 p-4 shadow-card"
      >
        <h2 className="text-[17px] font-extrabold text-ink">{t.addExpense}</h2>

        {/* Category */}
        <div
          role="radiogroup"
          aria-label={t.addExpense}
          className="mt-3 grid grid-cols-2 gap-2"
        >
          {categories.map(({ key, label, Icon }) => (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={category === key}
              onClick={() => selectCategory(key)}
              className={`tile min-h-[60px] flex-row justify-start gap-2.5 px-3 text-left ${key === 'OFFICE_ASSISTANT' ? 'col-span-2' : ''}`}
            >
              <Icon className="h-6 w-6 flex-shrink-0" />
              <span className="text-[15px] font-bold leading-tight">
                {label}
              </span>
            </button>
          ))}
        </div>

        {/* Amount */}
        <label htmlFor="expense-amount" className="label mt-4">
          {t.amount}
        </label>
        <div className="relative">
          <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[22px] font-bold text-ink-400">
            ₹
          </span>
          <NumberField
            id="expense-amount"
            value={amount}
            onChange={(value) => {
              setAmountEntered(value);
              setAmountMissing(false);
            }}
            invalid={amountMissing}
            className="field h-[60px] pl-11 text-[26px] font-extrabold"
          />
        </div>

        {/* Note */}
        <label
          htmlFor="expense-note"
          className="label mt-3 flex items-baseline justify-between gap-2"
        >
          <span>{t.expenseNote}</span>
          <span className="text-[13px] font-medium text-ink-400">
            {t.optional}
          </span>
        </label>
        <input
          id="expense-note"
          type="text"
          autoComplete="off"
          enterKeyHint="done"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className="field min-h-[50px] text-[16px]"
        />

        <button type="submit" className="btn btn-primary mt-4 w-full">
          <Plus className="h-5 w-5" strokeWidth={2.8} />
          <span>{t.saveExpense}</span>
        </button>
      </form>
      )}

      {staff.length > 0 && !dayClosed && (
        <section className="rounded-3xl border border-paper-300 bg-paper-50 p-4 shadow-card">
          <h2 className="mb-3 text-[17px] font-extrabold text-ink">
            {t.dailyWagesSection}
          </h2>
          <div className="space-y-2">
            {staff.map((member) => {
              const paid = paidToday(member);
              return (
                <button
                  key={member.id}
                  type="button"
                  onClick={() => tapStaff(member)}
                  className={`press flex min-h-[56px] w-full items-center justify-between gap-2 rounded-2xl p-3 text-left ${
                    paid ? 'border border-leaf-600/40 bg-leaf-50' : 'bg-paper-200'
                  }`}
                >
                  <span className="min-w-0 text-[15px] font-bold text-ink">
                    {staffName(member)}
                  </span>
                  <span className="flex flex-shrink-0 items-center gap-2">
                    {paid && (
                      <span className="inline-flex items-center gap-1 text-[13.5px] font-extrabold text-leaf-700">
                        <CircleCheck className="h-4 w-4" strokeWidth={2.6} />
                        {t.paidToday}
                      </span>
                    )}
                    <span
                      className={`text-[16px] font-extrabold ${paid ? 'text-ink-500' : 'text-pen-800'}`}
                    >
                      {formatINR(member.defaultWage)}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}
      {/* Today's expenses */}
      <section className="rounded-3xl border border-paper-300 bg-paper-50 px-4 shadow-card">
        {expenses.length === 0 ? (
          <p className="py-6 text-center text-[15px] font-semibold text-ink-400">
            {t.noExpenses}
          </p>
        ) : (
          <>
            <ul className="divide-y divide-paper-200">
              {expenses.map((e) => {
                const { label, Icon } = categoryOf(e.category);
                return (
                  <li key={e.id} className="flex items-center gap-1">
                    {/* Tapping the expense opens it to be corrected */}
                    <button
                      type="button"
                      disabled={dayClosed}
                      onClick={() => setEditingExpense(e)}
                      className="press -ml-2 flex min-w-0 flex-1 items-center gap-3 rounded-2xl py-2.5 pl-2 pr-1 text-left hover:bg-paper-200/60 disabled:hover:bg-transparent"
                    >
                      <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-paper-200 text-ink-600">
                        <Icon className="h-5 w-5" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[16px] font-bold leading-snug text-ink">
                          {label}
                        </span>
                        {e.notes && (
                          <span className="block truncate text-[13.5px] font-medium text-ink-500">
                            {e.notes}
                          </span>
                        )}
                      </span>
                      <span className="flex-shrink-0 text-[17px] font-extrabold text-kumkum-700">
                        − {formatINR(e.amount)}
                      </span>
                      {!dayClosed && (
                        <Pencil className="h-4 w-4 flex-shrink-0 text-ink-400" />
                      )}
                    </button>
                    {!dayClosed && (
                      <button
                        type="button"
                        onClick={() => setPendingDelete(e)}
                        aria-label={t.delete}
                        className="press -mr-2 flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full text-ink-400 hover:bg-kumkum-50 hover:text-kumkum-600"
                      >
                        <Trash2 className="h-[18px] w-[18px]" />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
            <div className="flex items-center justify-between border-t-2 border-paper-300 py-3">
              <span className="text-[15px] font-bold text-ink-600">
                {t.totalExpenses}
              </span>
              <span className="pr-8 text-[18px] font-extrabold text-kumkum-700">
                − {formatINR(totalExpenses)}
              </span>
            </div>
          </>
        )}
      </section>

      {/* 2. Night Cash Drawer Reconciliation, laid out like the slip it replaces */}
      <section className="overflow-hidden rounded-3xl border border-paper-300 bg-paper-50 shadow-card">
        <div className="px-4 pb-5 pt-4">
          <h2 className="text-[18px] font-extrabold leading-snug text-ink">
            {t.nightSettlementTitle}
          </h2>
          <p className="mt-0.5 text-[13px] font-medium text-ink-500">
            {t.formulaNote}
          </p>

          <dl className="mt-4 space-y-4">
            {/* Counter Cash */}
            <div className="flex items-center justify-between gap-3">
              <dt className="text-[15.5px] font-semibold leading-snug text-ink-700">
                {t.counterCash}
              </dt>
              <dd className="flex-shrink-0 text-[18px] font-extrabold text-leaf-700">
                + {formatINR(counterPaidCash)}
              </dd>
            </div>

            {/* This day's To-Pay, shop by shop. Every shop counts as paid until it
                is tapped to "not paid"; those go on the pending dues list. */}
            {toPayBookings.length > 0 && (
              <div>
                <dt className="text-[15.5px] font-semibold leading-snug text-ink-700">
                  {t.toPayListTitle}
                </dt>
                <dd>
                  <p className="mt-0.5 text-[13px] font-medium text-ink-500">
                    {t.toPayListHint}
                  </p>
                  <ul className="mt-2 space-y-1.5">
                    {toPayBookings.map((b) => {
                      const notPaid = unpaid.has(b.uuid ?? '');
                      // Collected on a later night: undo it there to change it here
                      const collectedNight = collectedOn.get(b.uuid ?? '');
                      return (
                        <li key={b.id}>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={!notPaid}
                            disabled={dayClosed || collectedNight !== undefined}
                            onClick={() => toggleUnpaid(b)}
                            className={`press flex min-h-[52px] w-full items-center gap-2.5 rounded-2xl border px-3 py-2 text-left ${
                              notPaid
                                ? 'border-kumkum-200 bg-kumkum-50'
                                : 'border-paper-300 bg-paper'
                            }`}
                          >
                            <span className="w-7 flex-shrink-0 text-center text-[14px] font-extrabold text-pen-700 dark:text-pen-800">
                              {b.serialNo}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="line-clamp-2 break-words text-[15px] font-bold leading-snug text-ink">
                                {splitName(b.receiverShop, lang).primary}
                              </span>
                              {collectedNight !== undefined && (
                                <span className="block text-[12.5px] font-semibold text-ink-500">
                                  {t.collectedBtn} {shortDate(collectedNight, lang)}
                                </span>
                              )}
                            </span>
                            <span
                              className={`flex-shrink-0 text-[15.5px] font-extrabold ${notPaid ? 'text-ink-400 line-through' : 'text-ink'}`}
                            >
                              {formatINR(b.amount)}
                            </span>
                            <span
                              className={`inline-flex min-w-[84px] flex-shrink-0 items-center justify-center gap-1 rounded-full px-2 py-1 text-[13px] font-extrabold ${
                                notPaid
                                  ? 'bg-kumkum-600 text-white'
                                  : 'bg-leaf-50 text-leaf-700'
                              }`}
                            >
                              {notPaid ? (
                                <X className="h-4 w-4" strokeWidth={3} />
                              ) : (
                                <Check className="h-4 w-4" strokeWidth={3} />
                              )}
                              {notPaid ? t.shopNotPaid : t.shopPaid}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </dd>
              </div>
            )}

            {/* Earlier days' dues the driver brought back tonight */}
            {oldCollected.length > 0 && (
              <div>
                <dt className="text-[15.5px] font-semibold leading-snug text-ink-700">
                  {t.oldDuesCollected}
                </dt>
                <dd>
                  <ul className="mt-2 space-y-1.5">
                    {oldCollected.map((c) => (
                      <li
                        key={c.uuid}
                        className="flex min-h-[48px] items-center gap-2.5 rounded-2xl border border-paper-300 bg-paper pl-3"
                      >
                        <span className="min-w-0 flex-1 leading-tight">
                          <span className="block truncate text-[15px] font-bold text-ink">
                            {splitName(c.receiverShop, lang).primary}
                          </span>
                          <span className="text-[12.5px] font-semibold text-ink-500">
                            {t.bookedOn} {shortDate(c.date, lang)}
                          </span>
                        </span>
                        <span className="flex-shrink-0 text-[15.5px] font-extrabold text-leaf-700">
                          + {formatINR(c.amount)}
                        </span>
                        {dayClosed ? (
                          <span className="w-3" />
                        ) : (
                          <button
                            type="button"
                            onClick={() => uncollect(c.uuid)}
                            aria-label={t.undoBtn}
                            className="icon-btn flex-shrink-0 text-ink-400"
                          >
                            <RotateCcw className="h-[18px] w-[18px]" />
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                </dd>
              </div>
            )}

            {pendingCount > 0 && (
              <div>
                <button
                  type="button"
                  onClick={onOpenPending}
                  className="press flex min-h-[48px] w-full items-center gap-2.5 rounded-2xl border border-kumkum-200 bg-kumkum-50 px-3 text-left"
                >
                  <HandCoins className="h-5 w-5 flex-shrink-0 text-kumkum-600 dark:text-kumkum-700" />
                  <span className="min-w-0 flex-1 text-[14.5px] font-bold text-ink">
                    {t.pendingDuesTitle} · {pendingCount}
                  </span>
                  <span className="flex-shrink-0 text-[15.5px] font-extrabold text-kumkum-700">
                    {formatINR(pendingTotal)}
                  </span>
                  <ChevronRight className="h-5 w-5 flex-shrink-0 text-ink-400" />
                </button>
              </div>
            )}

            {/* Driver Cash Returned */}
            <div>
              <div className="flex items-center justify-between gap-3">
                <dt className="min-w-0">
                  <label
                    htmlFor="driver-cash"
                    className="text-[15.5px] font-semibold leading-snug text-ink-700"
                  >
                    {t.driverReturned}
                  </label>
                </dt>
                <dd className="relative w-[136px] flex-shrink-0">
                  <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[18px] font-bold text-ink-400">
                    ₹
                  </span>
                  {dayClosed ? (
                    <output
                      id="driver-cash"
                      className="field flex h-[52px] min-h-0 items-center justify-end pl-8 pr-3 text-[20px] font-extrabold"
                    >
                      {driverReturnedCash.toLocaleString('en-IN')}
                    </output>
                  ) : (
                    <NumberField
                      id="driver-cash"
                      value={driverReturnedCash}
                      onChange={setDriverCash}
                      className="field h-[52px] min-h-0 pl-8 pr-3 text-right text-[20px] font-extrabold"
                    />
                  )}
                </dd>
              </div>
              {/* How that compares with what he should have brought */}
              <p className="mt-1.5 flex flex-wrap items-center justify-end gap-x-2 gap-y-1 text-[13.5px] font-semibold text-ink-500">
                <span>
                  {t.driverShouldBring}: {formatINR(shouldBring)}
                </span>
                {driverDifference === 0 ? (
                  <span className="inline-flex items-center gap-1 font-bold text-leaf-700">
                    <Check className="h-4 w-4" strokeWidth={3} />
                    {t.allMatch}
                  </span>
                ) : (
                  <>
                    <span className="rounded-md bg-marigold-100 px-1.5 font-bold text-marigold-900 dark:text-marigold-800">
                      {formatINR(Math.abs(driverDifference))}{' '}
                      {driverDifference < 0 ? t.shortBy : t.extraBy}
                    </span>
                    {/* Back to "he brought what he should", after a typo */}
                    {!dayClosed && (
                      <button
                        type="button"
                        onClick={() => setDriverCash(null)}
                        className="press rounded-full bg-paper-200 px-2.5 py-1 text-[13px] font-bold text-ink-700"
                      >
                        {t.useExpected}
                      </button>
                    )}
                  </>
                )}
              </p>
            </div>

            {/* Total Expenses */}
            <div className="flex items-center justify-between gap-3">
              <dt className="text-[15.5px] font-semibold leading-snug text-ink-700">
                {t.totalExpenses}
              </dt>
              <dd className="flex-shrink-0 text-[18px] font-extrabold text-kumkum-700">
                − {formatINR(totalExpenses)}
              </dd>
            </div>
          </dl>
        </div>

        {/* Expected Net Cash in Hand */}
        <div className="tear bg-pen-700 px-4 pb-5 pt-4 text-white">
          <div className="text-[14.5px] font-semibold text-pen-200 dark:text-pen-900">
            {t.expectedCash}
          </div>
          <div className="mt-1 text-[38px] font-extrabold leading-none">
            {formatINR(expectedCashInHand)}
          </div>
        </div>
      </section>

      {/* Once the drawer is counted: the day is done, and locked against slips */}
      {!dayClosed && (
        <button
          type="button"
          onClick={() => setConfirmDay('close')}
          className="btn btn-primary w-full"
        >
          <Lock className="h-5 w-5" />
          <span>{t.closeDayBtn}</span>
        </button>
      )}

      <ConfirmSheet
        open={confirmDay !== null}
        question={
          confirmDay === 'reopen' ? t.reopenDayQuestion : t.closeDayQuestion
        }
        detail={
          confirmDay === 'reopen'
            ? shortDate(currentDate, lang)
            : `${shortDate(currentDate, lang)} · ${t.closeDayDetail}`
        }
        confirmLabel={confirmDay === 'reopen' ? t.reopenDayBtn : t.closeDayBtn}
        cancelLabel={t.cancel}
        tone="primary"
        icon={confirmDay === 'reopen' ? LockOpen : Lock}
        onCancel={() => setConfirmDay(null)}
        onConfirm={() => setClosed(confirmDay !== 'reopen')}
      />

      <ConfirmSheet
        open={pendingDelete !== null}
        question={t.deleteExpenseConfirm}
        detail={
          pendingDelete
            ? `${categoryOf(pendingDelete.category).label} · ${formatINR(pendingDelete.amount)}`
            : undefined
        }
        confirmLabel={t.delete}
        cancelLabel={t.cancel}
        onCancel={() => setPendingDelete(null)}
        onConfirm={async () => {
          if (pendingDelete?.id === undefined || saving.current) return;
          saving.current = true;
          try {
            await onDeleteExpense(pendingDelete.id);
            setUndoExpense({ ...pendingDelete });
            setPendingDelete(null);
          } catch {
            toast(t.saveFailed);
          } finally {
            saving.current = false;
          }
        }}
      />

      <ConfirmSheet
        open={payAgain !== null}
        question={t.payAgainQuestion}
        detail={
          payAgain
            ? `${staffName(payAgain)} · ${formatINR(payAgain.defaultWage)}`
            : undefined
        }
        confirmLabel={t.payAgain}
        cancelLabel={t.cancel}
        tone="primary"
        icon={HandCoins}
        onCancel={() => setPayAgain(null)}
        onConfirm={() => {
          if (payAgain) payStaff(payAgain);
          setPayAgain(null);
        }}
      />

      {editingExpense && (
        <EditExpenseSheet
          key={editingExpense.id}
          expense={editingExpense}
          lang={lang}
          categories={categories}
          onClose={() => setEditingExpense(null)}
          onSave={onUpdateExpense}
        />
      )}

      {!dayClosed && undoExpense && (
        <UndoBar
          message={`${categoryOf(undoExpense.category).label} · ${t.expenseDeleted}`}
          undoLabel={t.undoBtn}
          onUndo={async () => {
            if (saving.current) return;
            saving.current = true;
            try {
              await onRestoreExpense(undoExpense);
              setUndoExpense(null);
            } catch {
              toast(t.saveFailed);
            } finally {
              saving.current = false;
            }
          }}
          onDone={() => setUndoExpense(null)}
        />
      )}
    </div>
  );
};
