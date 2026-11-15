import React, { useState } from 'react';
import { Printer, Download } from 'lucide-react';
import type {
  Language,
  BookingEntry,
  ExpenseEntry,
  ExpenseCategory,
  DaySettlement,
} from '../types';
import { translations } from '../i18n/translations';
import { formatINR, splitName, townLabel } from '../lib/format';
import { csvDocument, monthlyRows, reportTotals } from '../lib/reports';
import { Sheet } from './ui/Sheet';
import { Segmented } from './ui/Segmented';
import { toast } from './ui/Toast';
import { isCancel, printPage, saveTextFile } from '../lib/exportFile';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  lang: Language;
  selectedDate: string;
  dailyBookings: BookingEntry[];
  dailyExpenses: ExpenseEntry[];
  allBookings: BookingEntry[];
  allExpenses: ExpenseEntry[];
  settlements: DaySettlement[];
}
export const ReportModal: React.FC<Props> = ({
  isOpen,
  onClose,
  lang,
  selectedDate,
  dailyBookings,
  dailyExpenses,
  allBookings,
  allExpenses,
  settlements,
}) => {
  // Hooks run on every render, including while data queries resolve.
  const [reportType, setReportType] = useState<'daily' | 'monthly'>('daily');
  const [month, setMonth] = useState(selectedDate.slice(0, 7));
  // The report can be printed in the other language without switching the whole app
  const [reportLang, setReportLang] = useState<Language>(lang);
  const t = translations[lang];
  const r = translations[reportLang];
  const monthly = reportType === 'monthly';
  const bookings = monthly
    ? allBookings.filter((b) => b.date.startsWith(`${month}-`))
    : dailyBookings;
  const expenses = monthly
    ? allExpenses.filter((e) => e.date.startsWith(`${month}-`))
    : dailyExpenses;
  const scopeSettlements = settlements.filter((s) =>
    monthly ? s.date.startsWith(`${month}-`) : s.date === selectedDate,
  );
  const totals = reportTotals(bookings, expenses, scopeSettlements);
  const days = monthlyRows(month, allBookings, allExpenses, settlements);
  const categories: { key: ExpenseCategory; label: string }[] = [
    { key: 'OFFICE_ASSISTANT', label: r.officeAssistantWage },
    { key: 'LOADMAN_WAGE', label: r.loadmanWages },
    { key: 'DRIVER_BATTA', label: r.driverBatta },
    { key: 'DIESEL', label: r.diesel },
    { key: 'TOLL_OTHER', label: r.tollOther },
  ];
  // A booking saved without a sender carries this label; it is not worth a line
  const hasSender = (sender?: string) =>
    !!sender &&
    sender !== translations.ta.counterBooking &&
    sender !== translations.en.counterBooking;
  // The print or share screen is up; a second tap would open another
  const [busy, setBusy] = useState(false);
  const fileName = `ALS_${monthly ? 'Monthly' : 'Daily'}_${reportLang}_${monthly ? month : selectedDate}`;
  const download = async () => {
    const rows: (string | number)[][] = [
      [r.appName],
      [monthly ? r.selectMonth : r.pickDate, monthly ? month : selectedDate],
      [],
    ];
    if (monthly) {
      rows.push([
        r.pickDate,
        r.totalParcels,
        r.counterCash,
        r.driverToPay,
        r.driverReturned,
        r.totalExpenses,
        r.reportNetCash,
      ]);
      days.forEach((day) =>
        rows.push([
          day.date,
          day.parcels,
          day.paid,
          day.toPay,
          day.driver,
          day.expenses,
          day.net,
        ]),
      );
    } else {
      rows.push([
        '#',
        r.receiverTitle,
        r.destinationTitle,
        r.senderTitle,
        r.goodsTitle,
        r.quantity,
        r.ratePerUnit,
        r.totalFreight,
        r.paymentTitle,
      ]);
      bookings.forEach((b) =>
        rows.push([
          b.serialNo,
          b.receiverShop,
          townLabel(b.destination, reportLang),
          b.senderShop ?? '',
          b.itemType,
          b.quantity,
          b.ratePerUnit,
          b.amount,
          b.paymentStatus === 'PAID' ? r.payPaid : r.payToPay,
        ]),
      );
      rows.push(
        [],
        [r.expenseTitle],
        [r.expenseNote, r.amount, r.expenseTitle],
      );
      expenses.forEach((e) =>
        rows.push([
          e.notes ?? '',
          e.amount,
          categories.find((c) => c.key === e.category)?.label ?? e.category,
        ]),
      );
    }
    rows.push(
      [],
      [r.summaryTitle],
      [r.totalParcels, totals.parcels],
      [r.counterCash, totals.paid],
      [r.driverToPay, totals.toPay],
      [r.driverReturned, totals.driver],
      [r.notPaidTotal, totals.unpaid],
    );
    categories.forEach((c) =>
      rows.push([
        c.label,
        expenses
          .filter((e) => e.category === c.key)
          .reduce((n, e) => n + e.amount, 0),
      ]),
    );
    rows.push(
      [r.totalExpenses, totals.expenses],
      [r.reportNetCash, totals.net],
    );
    if (busy) return;
    setBusy(true);
    try {
      await saveTextFile(
        `${fileName}.csv`,
        csvDocument(rows),
        'text/csv;charset=utf-8',
      );
      toast(t.csvReady, `${fileName}.csv`);
    } catch (err) {
      if (!isCancel(err)) toast(t.exportFailed);
    } finally {
      setBusy(false);
    }
  };
  const print = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await printPage(fileName);
    } catch (err) {
      if (!isCancel(err)) toast(t.printFailed);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet
      open={isOpen}
      onClose={onClose}
      title={t.reportBtn}
      closeLabel={t.close}
    >
      <div className="report-controls space-y-3 pb-4">
        <Segmented
          ariaLabel={t.reportBtn}
          value={reportType}
          onChange={setReportType}
          options={[
            { value: 'daily', label: t.dailyReport },
            { value: 'monthly', label: t.monthlyReport },
          ]}
        />
        <div>
          <h3 className="label">{t.reportLanguage}</h3>
          <Segmented
            ariaLabel={t.reportLanguage}
            value={reportLang}
            onChange={setReportLang}
            options={[
              { value: 'ta', label: 'தமிழ்' },
              { value: 'en', label: 'English' },
            ]}
          />
        </div>
        {monthly && (
          <div>
            <label htmlFor="report-month" className="label">
              {t.selectMonth}
            </label>
            <input
              id="report-month"
              type="month"
              value={month}
              onChange={(e) => {
                if (e.target.value) setMonth(e.target.value);
              }}
              className="field"
            />
          </div>
        )}
        <button
          type="button"
          onClick={print}
          disabled={busy}
          className="btn btn-primary w-full"
        >
          <Printer className="h-5 w-5" />
          {t.printPdfBtn}
        </button>
        <button
          type="button"
          onClick={download}
          disabled={busy}
          className="btn btn-quiet w-full"
        >
          <Download className="h-5 w-5" />
          {t.downloadCsvBtn}
        </button>
      </div>
      <article id="ledger-report" className="space-y-4 text-ink">
        <header className="border-b border-paper-300 pb-3">
          <img
            src="/logo-horizontal.svg"
            alt="LorryLedger"
            className="mb-2 w-full rounded-lg"
          />
          <h2 className="text-[19px] font-extrabold">
            {monthly ? r.monthlyReport : r.dailyReport}
          </h2>
          <p className="text-[16px] font-semibold">
            {monthly ? month : selectedDate}
          </p>
        </header>
        <dl className="grid grid-cols-2 gap-3 rounded-2xl bg-paper-200 p-3 text-[15px]">
          {[
            { label: r.totalParcels, value: totals.parcels },
            { label: r.counterCash, value: formatINR(totals.paid) },
            { label: r.driverToPay, value: formatINR(totals.toPay) },
            { label: r.driverReturned, value: formatINR(totals.driver) },
            { label: r.notPaidTotal, value: formatINR(totals.unpaid) },
            { label: r.totalExpenses, value: formatINR(totals.expenses) },
          ].map((item) => (
            <div key={item.label}>
              <dt className="text-ink-500">{item.label}</dt>
              <dd className="text-[18px] font-extrabold">{item.value}</dd>
            </div>
          ))}
        </dl>
        {monthly ? (
          <section>
            <h3 className="text-[17px] font-bold">{r.dailyTotalHeader}</h3>
            <div className="report-table mt-2 overflow-x-auto">
              <table className="report-grid min-w-[660px]">
                <thead>
                  <tr>
                    <th>{r.pickDate}</th>
                    {[
                      r.totalParcels,
                      r.counterCash,
                      r.driverToPay,
                      r.driverReturned,
                      r.totalExpenses,
                      r.reportNetCash,
                    ].map((label) => (
                      <th key={label} className="num">
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {days.map((day) => (
                    <tr key={day.date}>
                      <td className="whitespace-nowrap">{day.date}</td>
                      <td className="num">{day.parcels}</td>
                      {[day.paid, day.toPay, day.driver, day.expenses, day.net].map(
                        (value, i) => (
                          <td key={i} className="num">
                            {formatINR(value)}
                          </td>
                        ),
                      )}
                    </tr>
                  ))}
                </tbody>
                {days.length > 0 && (
                  <tfoot>
                    <tr>
                      <td>{r.total}</td>
                      <td className="num">{totals.parcels}</td>
                      {[
                        totals.paid,
                        totals.toPay,
                        totals.driver,
                        totals.expenses,
                        totals.net,
                      ].map((value, i) => (
                        <td key={i} className="num">
                          {formatINR(value)}
                        </td>
                      ))}
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
            {days.length === 0 && (
              <p className="py-3 text-[15px] text-ink-500">{r.emptyNote}</p>
            )}
          </section>
        ) : (
          <section>
            {/* One line per parcel, in columns: it is read across, like the trip sheet */}
            <div className="report-table overflow-x-auto">
              <table className="report-grid min-w-[640px]">
                <thead>
                  <tr>
                    <th className="num">{r.sNo}</th>
                    <th>{r.shop}</th>
                    <th>{r.town}</th>
                    <th>{r.items}</th>
                    <th className="num">{r.qty}</th>
                    <th className="num">{r.rate}</th>
                    <th className="num">{r.freight}</th>
                    <th>{r.status}</th>
                  </tr>
                </thead>
                <tbody>
                  {bookings.map((b) => (
                    <tr key={b.id}>
                      <td className="num">{b.serialNo}</td>
                      <td>
                        <b>{splitName(b.receiverShop, reportLang).primary}</b>
                        {hasSender(b.senderShop) && (
                          <span className="block text-[12.5px]">
                            {b.senderShop}
                          </span>
                        )}
                      </td>
                      <td>{townLabel(b.destination, reportLang)}</td>
                      <td>{splitName(b.itemType, reportLang).primary}</td>
                      <td className="num">{b.quantity}</td>
                      <td className="num">
                        {b.isLumpSum ? r.loadUnit : formatINR(b.ratePerUnit)}
                      </td>
                      <td className="num font-bold">{formatINR(b.amount)}</td>
                      <td>
                        {b.paymentStatus === 'PAID' ? r.payPaid : r.payToPay}
                      </td>
                    </tr>
                  ))}
                </tbody>
                {bookings.length > 0 && (
                  <tfoot>
                    <tr>
                      <td colSpan={4}>{r.total}</td>
                      <td className="num">{totals.parcels}</td>
                      <td />
                      <td className="num">
                        {formatINR(totals.paid + totals.toPay)}
                      </td>
                      <td />
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
            {bookings.length === 0 && (
              <p className="py-3 text-[15px] text-ink-500">{r.emptyNote}</p>
            )}
          </section>
        )}
        <section>
          <h3 className="mb-2 text-[17px] font-bold">{r.expenseTitle}</h3>
          <table className="report-grid">
            <tbody>
              {categories.map((c) => (
                <tr key={c.key}>
                  <td>{c.label}</td>
                  <td className="num">
                    {formatINR(
                      expenses
                        .filter((e) => e.category === c.key)
                        .reduce((n, e) => n + e.amount, 0),
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td>{r.totalExpenses}</td>
                <td className="num">{formatINR(totals.expenses)}</td>
              </tr>
            </tfoot>
          </table>
        </section>
        <p className="flex justify-between gap-3 border-t-2 border-paper-300 pt-3 text-[18px] font-extrabold">
          <span>{r.reportNetCash}</span>
          <span>{formatINR(totals.net)}</span>
        </p>
        <p className="text-[14px] text-ink-500">{r.reportCashNote}</p>
        <p className="pt-6 text-[14px] text-ink-500">
          {r.signatureLabel}: __________________
        </p>
      </article>
    </Sheet>
  );
};
