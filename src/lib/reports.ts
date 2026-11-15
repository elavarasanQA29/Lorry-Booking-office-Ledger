import type { BookingEntry, DaySettlement, ExpenseEntry } from '../types';
import { driverCashOf } from './settlement';

// The cash is counted the way the night settlement counts it: counter cash, plus what
// the driver handed over each night (or, where that was never typed, what he should
// have brought), minus expenses. `settlements` are those of the same days as the rows.
export function reportTotals(
  bookings: BookingEntry[],
  expenses: ExpenseEntry[],
  settlements: DaySettlement[] = [],
) {
  const parcels = bookings.reduce((n, b) => n + b.quantity, 0);
  const paid = bookings
    .filter((b) => b.paymentStatus === 'PAID')
    .reduce((n, b) => n + b.amount, 0);
  const toPay = bookings
    .filter((b) => b.paymentStatus === 'TO_PAY')
    .reduce((n, b) => n + b.amount, 0);
  const spent = expenses.reduce((n, e) => n + e.amount, 0);
  const dates = new Set([
    ...bookings.map((b) => b.date),
    ...settlements.map((s) => s.date),
  ]);
  let driver = 0;
  for (const date of dates)
    driver += driverCashOf(
      bookings.filter((b) => b.date === date),
      settlements.find((s) => s.date === date),
    );
  const marked = new Set(settlements.flatMap((s) => s.unpaid ?? []));
  const unpaid = bookings
    .filter((b) => b.paymentStatus === 'TO_PAY' && marked.has(b.uuid ?? ''))
    .reduce((n, b) => n + b.amount, 0);
  return {
    parcels,
    paid,
    toPay,
    driver,
    unpaid,
    expenses: spent,
    net: paid + driver - spent,
  };
}

export function monthlyRows(
  month: string,
  bookings: BookingEntry[],
  expenses: ExpenseEntry[],
  settlements: DaySettlement[] = [],
) {
  const inMonth = <T extends { date: string }>(rows: T[]) =>
    rows.filter((r) => r.date.startsWith(`${month}-`));
  const filteredBookings = inMonth(bookings);
  const filteredExpenses = inMonth(expenses);
  const filteredSettlements = inMonth(settlements);
  const dates = [
    ...new Set([
      ...filteredBookings.map((b) => b.date),
      ...filteredExpenses.map((e) => e.date),
      ...filteredSettlements.map((s) => s.date),
    ]),
  ].sort();
  return dates.map((date) => ({
    date,
    ...reportTotals(
      filteredBookings.filter((b) => b.date === date),
      filteredExpenses.filter((e) => e.date === date),
      filteredSettlements.filter((s) => s.date === date),
    ),
  }));
}

// Quote every cell, escape embedded quotes/newlines, and stop spreadsheet formulas
// in user-entered names. A UTF-8 BOM keeps Tamil readable in Excel.
export function csvDocument(rows: (string | number)[][]) {
  return (
    '\uFEFF' +
    rows
      .map((row) =>
        row
          .map((value) => {
            const text = String(value);
            const safe =
              typeof value === 'string' && /^\s*[=+\-@]/.test(text)
                ? `'${text}`
                : text;
            return `"${safe.replace(/"/g, '""')}"`;
          })
          .join(','),
      )
      .join('\r\n')
  );
}
