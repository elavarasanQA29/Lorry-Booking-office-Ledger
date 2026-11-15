import React, { useState } from 'react';
import { Printer } from 'lucide-react';
import type { BookingEntry, Language } from '../types';
import { translations } from '../i18n/translations';
import { TOWNS, formatINR, splitName } from '../lib/format';
import { shortDate } from '../lib/date';
import { isCancel, printPage } from '../lib/exportFile';
import { Sheet } from './ui/Sheet';
import { Segmented } from './ui/Segmented';
import { toast } from './ui/Toast';

interface Props {
  open: boolean;
  onClose: () => void;
  lang: Language;
  date: string;
  // The day's parcels
  bookings: BookingEntry[];
  // Earlier days' To-Pay still owed, for the driver to ask for on the same route
  pending: BookingEntry[];
}

const sum = (rows: BookingEntry[]) => rows.reduce((n, b) => n + b.amount, 0);

// The driver's delivery sheet for the 4 AM loading: the parcels town by town in the
// order the lorry reaches them, what to collect at each shop, and a box to tick.
export const TabhalSheet: React.FC<Props> = ({ open, onClose, lang, date, bookings, pending }) => {
  const t = translations[lang];
  // Printed in the driver's language without switching the whole app
  const [sheetLang, setSheetLang] = useState<Language>(lang);
  const r = translations[sheetLang];
  const [busy, setBusy] = useState(false);

  const stops = TOWNS.map((town) => ({
    town,
    rows: bookings.filter((b) => b.destination === town.key),
    old: pending.filter((b) => b.destination === town.key),
  })).filter((stop) => stop.rows.length > 0 || stop.old.length > 0);

  const toPay = (rows: BookingEntry[]) => rows.filter((b) => b.paymentStatus === 'TO_PAY');
  const todayToCollect = sum(toPay(bookings));
  const oldToCollect = sum(pending);
  const parcels = bookings.reduce((n, b) => n + b.quantity, 0);

  const print = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await printPage(`ALS_Tabhal_${sheetLang}_${date}`);
    } catch (err) {
      if (!isCancel(err)) toast(t.printFailed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onClose={onClose} title={t.tabhalTitle} closeLabel={t.close}>
      <div className="report-controls space-y-3 pb-4">
        <div>
          <h3 className="label">{t.reportLanguage}</h3>
          <Segmented
            ariaLabel={t.reportLanguage}
            value={sheetLang}
            onChange={setSheetLang}
            options={[
              { value: 'ta', label: 'தமிழ்' },
              { value: 'en', label: 'English' },
            ]}
          />
        </div>
        <button type="button" onClick={print} disabled={busy} className="btn btn-primary w-full">
          <Printer className="h-5 w-5" />
          {t.printPdfBtn}
        </button>
      </div>

      {/* Same id as the report, so the print styles that give a clean page apply */}
      <article id="ledger-report" className="space-y-4 text-ink">
        <header className="border-b border-paper-300 pb-3">
          <img src="/logo-horizontal.svg" alt="LorryLedger" className="mb-2 w-full rounded-lg" />
          <h2 className="text-[19px] font-extrabold">{r.tabhalTitle}</h2>
          <p className="text-[16px] font-semibold">{date}</p>
        </header>

        <dl className="grid grid-cols-3 gap-2 rounded-2xl bg-paper-200 p-3 text-[14px]">
          <div>
            <dt className="text-ink-500">{r.totalParcels}</dt>
            <dd className="text-[18px] font-extrabold">{parcels}</dd>
          </div>
          <div>
            <dt className="text-ink-500">{r.toCollect}</dt>
            <dd className="text-[18px] font-extrabold">{formatINR(todayToCollect)}</dd>
          </div>
          <div>
            <dt className="text-ink-500">{r.oldDuesOnRoute}</dt>
            <dd className="text-[18px] font-extrabold">{formatINR(oldToCollect)}</dd>
          </div>
        </dl>

        {stops.length === 0 && <p className="py-3 text-[15px] text-ink-500">{r.emptyNote}</p>}

        {stops.map(({ town, rows, old }) => (
          <section key={town.key}>
            <h3 className="flex items-baseline justify-between gap-2 text-[17px] font-extrabold">
              <span>{town[sheetLang]}</span>
              <span className="text-[14px] font-bold text-ink-500">
                {r.toCollect}: {formatINR(sum(toPay(rows)) + sum(old))}
              </span>
            </h3>
            {/* On the phone the goods and date ride under the shop name so a row fits the
                screen; on paper they get their own columns again */}
            {rows.length > 0 && (
              <div className="report-table mt-2">
                <table className="report-grid">
                  <thead>
                    <tr>
                      <th className="num w-8">{r.sNo}</th>
                      <th>{r.shop}</th>
                      <th className="hidden print:table-cell">{r.items}</th>
                      <th className="num hidden print:table-cell">{r.qty}</th>
                      <th className="num">{r.toCollect}</th>
                      <th className="w-10 text-center">✓</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((b) => {
                      const item = splitName(b.itemType, sheetLang).primary;
                      return (
                        <tr key={b.id}>
                          <td className="num">{b.serialNo}</td>
                          <td className="[overflow-wrap:anywhere]">
                            <b>{splitName(b.receiverShop, sheetLang).primary}</b>
                            <span className="block text-[13px] text-ink-500 print:hidden">
                              {item} × {b.quantity}
                            </span>
                          </td>
                          <td className="hidden print:table-cell">{item}</td>
                          <td className="num hidden print:table-cell">{b.quantity}</td>
                          {b.paymentStatus === 'TO_PAY' ? (
                            <td className="num font-bold">{formatINR(b.amount)}</td>
                          ) : (
                            <td className="num text-[13px] font-bold">{r.payPaid}</td>
                          )}
                          <td />
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {old.length > 0 && (
              <div className="report-table mt-2">
                <table className="report-grid">
                  <thead>
                    <tr>
                      <th>{r.oldDuesOnRoute}</th>
                      <th className="hidden print:table-cell">{r.bookedOn}</th>
                      <th className="num">{r.toCollect}</th>
                      <th className="w-10 text-center">✓</th>
                    </tr>
                  </thead>
                  <tbody>
                    {old.map((b) => {
                      const booked = `${shortDate(b.date, sheetLang)} · #${b.serialNo}`;
                      return (
                        <tr key={b.uuid ?? b.id}>
                          <td className="[overflow-wrap:anywhere]">
                            <b>{splitName(b.receiverShop, sheetLang).primary}</b>
                            <span className="block text-[13px] text-ink-500 print:hidden">
                              {booked}
                            </span>
                          </td>
                          <td className="hidden whitespace-nowrap print:table-cell">{booked}</td>
                          <td className="num font-bold">{formatINR(b.amount)}</td>
                          <td />
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        ))}

        <p className="flex justify-between gap-3 border-t-2 border-paper-300 pt-3 text-[18px] font-extrabold">
          <span>{r.totalToCollect}</span>
          <span>{formatINR(todayToCollect + oldToCollect)}</span>
        </p>
        <p className="pt-6 text-[14px] text-ink-500">
          {r.driverSignature}: __________________
        </p>
      </article>
    </Sheet>
  );
};
