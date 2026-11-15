import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronRight, MapPin, Search, SearchX, Store, X } from 'lucide-react';
import type {
  BookingEntry,
  DestinationTown,
  Language,
  ReceiverMasterItem,
} from '../types';
import { db } from '../db';
import { translations } from '../i18n/translations';
import { formatINR, splitName, townLabel } from '../lib/format';
import { parseISODate, shortDate } from '../lib/date';
import { sameName } from '../lib/bookings';
import { Sheet } from './ui/Sheet';
import { CallLink } from './ui/CallLink';

export interface ShopRef {
  name: string;
  town: DestinationTown;
}

const locale = (lang: Language) => (lang === 'ta' ? 'ta-IN' : 'en-IN');
const newestFirst = (a: BookingEntry, b: BookingEntry) =>
  a.date === b.date ? b.serialNo - a.serialNo : a.date < b.date ? 1 : -1;

// One booking in a list of many days. Tapping it opens its day in the notebook.
const BookingLine: React.FC<{
  b: BookingEntry;
  lang: Language;
  lead: string;
  showShop: boolean;
  owed: boolean;
  onOpen: () => void;
}> = ({ b, lang, lead, showShop, owed, onOpen }) => {
  const t = translations[lang];
  const status =
    b.paymentStatus === 'PAID'
      ? { label: t.paidStamp, className: 'text-leaf-700' }
      : owed
        ? { label: t.pendingBadge, className: 'text-kumkum-700' }
        : { label: t.payToPay, className: 'text-marigold-700' };
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="press flex min-h-[56px] w-full items-center gap-3 rounded-xl py-2 text-left"
      >
        <span className="w-12 flex-shrink-0 text-center text-[13.5px] font-extrabold leading-tight text-pen-700 dark:text-pen-800">
          {lead}
        </span>
        <span className="min-w-0 flex-1">
          {showShop && (
            <span className="block truncate text-[15.5px] font-bold leading-snug text-ink">
              {splitName(b.receiverShop, lang).primary}
            </span>
          )}
          <span className="block truncate text-[13.5px] font-medium leading-snug text-ink-500">
            {splitName(b.itemType, lang).primary || '—'} ·{' '}
            {b.isLumpSum
              ? `${b.quantity} ${t.loadUnit}`
              : `${b.quantity} × ${formatINR(b.ratePerUnit)}`}
          </span>
        </span>
        <span className="flex-shrink-0 text-right leading-tight">
          <span className="block text-[16px] font-extrabold text-ink">
            {formatINR(b.amount)}
          </span>
          <span className={`block text-[12.5px] font-bold ${status.className}`}>
            {status.label}
          </span>
        </span>
      </button>
    </li>
  );
};

// Every booking ever made, searched by shop, sender or goods. A shop that matches can
// be opened for its account; a booking opens its day.
const MAX_RESULTS = 200;

export const SearchAllSheet: React.FC<{
  onClose: () => void;
  lang: Language;
  initialText: string;
  unpaidOpen: Set<string>;
  onOpenDay: (date: string) => void;
  onOpenShop: (shop: ShopRef) => void;
}> = ({ onClose, lang, initialText, unpaidOpen, onOpenDay, onOpenShop }) => {
  const t = translations[lang];
  const [text, setText] = useState(initialText);
  const inputRef = useRef<HTMLInputElement>(null);
  // The sheet takes focus as it opens; the keyboard comes up once it has
  useEffect(() => {
    const timer = window.setTimeout(() => inputRef.current?.focus(), 260);
    return () => window.clearTimeout(timer);
  }, []);

  const all = useLiveQuery(() => db.bookings.toArray(), []);
  const term = text.trim().toLowerCase();
  const matches = useMemo(() => {
    if (!term || !all) return [];
    return all
      .filter((b) =>
        [b.receiverShop, b.senderShop ?? '', b.itemType].some((field) =>
          field.toLowerCase().includes(term),
        ),
      )
      .sort(newestFirst);
  }, [all, term]);

  // Shops whose name matches, each once, the most recently booked first
  const shops: ShopRef[] = [];
  for (const b of matches) {
    if (shops.length >= 6) break;
    if (!b.receiverShop.toLowerCase().includes(term)) continue;
    if (shops.some((s) => s.town === b.destination && s.name === b.receiverShop))
      continue;
    shops.push({ name: b.receiverShop, town: b.destination });
  }

  const shown = matches.slice(0, MAX_RESULTS);
  const days: { date: string; rows: BookingEntry[] }[] = [];
  for (const b of shown) {
    const last = days[days.length - 1];
    if (last?.date === b.date) last.rows.push(b);
    else days.push({ date: b.date, rows: [b] });
  }

  return (
    <Sheet open onClose={onClose} title={t.searchAllBtn} closeLabel={t.close}>
      <div className="relative">
        <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-ink-400" />
        <input
          ref={inputRef}
          type="text"
          autoComplete="off"
          enterKeyHint="search"
          aria-label={t.searchAllBtn}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t.searchAllPlaceholder}
          className="field min-h-[52px] pl-12 pr-12 text-[16px]"
        />
        {text && (
          <button
            type="button"
            onClick={() => {
              setText('');
              inputRef.current?.focus();
            }}
            aria-label={t.close}
            className="icon-btn absolute right-1 top-1/2 -translate-y-1/2"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      {!term ? (
        <p className="py-10 text-center text-[15.5px] font-semibold leading-relaxed text-ink-500">
          {t.searchAllHint}
        </p>
      ) : !all ? null : matches.length === 0 ? (
        <div className="flex flex-col items-center py-10 text-center">
          <SearchX className="h-9 w-9 text-ink-300" />
          <p className="mt-3 text-[16px] font-semibold text-ink-500">
            {t.noMatches}
          </p>
        </div>
      ) : (
        <div className="pb-2">
          {shops.length > 0 && (
            <section className="mt-4">
              <h3 className="mb-2 text-[14px] font-extrabold text-ink-600">
                {t.shopsFound} · {t.shopAccountTitle}
              </h3>
              <ul className="space-y-1.5">
                {shops.map((shop) => (
                  <li key={`${shop.town}|${shop.name}`}>
                    <button
                      type="button"
                      onClick={() => onOpenShop(shop)}
                      className="press flex min-h-[52px] w-full items-center gap-3 rounded-2xl border border-pen-200 bg-pen-50 px-3.5 text-left"
                    >
                      <Store className="h-5 w-5 flex-shrink-0 text-pen-700 dark:text-pen-800" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15.5px] font-bold text-ink">
                          {splitName(shop.name, lang).primary}
                        </span>
                        <span className="block text-[13px] font-semibold text-ink-500">
                          {townLabel(shop.town, lang)}
                        </span>
                      </span>
                      <ChevronRight className="h-5 w-5 flex-shrink-0 text-ink-400" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <p className="mt-4 text-[14px] font-semibold text-ink-500">
            {matches.length} {t.entries}
            {matches.length > MAX_RESULTS && ` · ${t.searchLatestOnly}`}
          </p>
          {days.map(({ date, rows }) => (
            <section key={date} className="mt-3">
              <h3 className="border-b border-paper-300 pb-1 text-[14.5px] font-extrabold text-ink-700">
                {parseISODate(date).toLocaleDateString(locale(lang), {
                  weekday: 'short',
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                })}
              </h3>
              <ul className="divide-y divide-paper-200">
                {rows.map((b) => (
                  <BookingLine
                    key={b.uuid ?? b.id}
                    b={b}
                    lang={lang}
                    lead={`#${b.serialNo}`}
                    showShop
                    owed={unpaidOpen.has(b.uuid ?? '')}
                    onOpen={() => onOpenDay(b.date)}
                  />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </Sheet>
  );
};

// One shop's account: every booking it has had, month by month, and what it still owes
export const ShopAccountSheet: React.FC<{
  shop: ShopRef;
  onClose: () => void;
  lang: Language;
  receivers: ReceiverMasterItem[];
  unpaidOpen: Set<string>;
  onOpenDay: (date: string) => void;
}> = ({ shop, onClose, lang, receivers, unpaidOpen, onOpenDay }) => {
  const t = translations[lang];
  // Bookings may name the shop by one half of its "Tamil (English)" name
  const bookings = useLiveQuery(
    () =>
      db.bookings
        .filter((b) => b.destination === shop.town && sameName(shop.name, b.receiverShop))
        .toArray(),
    [shop.name, shop.town],
  );
  const rows = (bookings ?? []).slice().sort(newestFirst);
  const owedRows = rows.filter(
    (b) => b.paymentStatus === 'TO_PAY' && unpaidOpen.has(b.uuid ?? ''),
  );
  const total = rows.reduce((n, b) => n + b.amount, 0);
  const owed = owedRows.reduce((n, b) => n + b.amount, 0);
  const phone = receivers.find(
    (r) => r.town === shop.town && sameName(r.shopName, shop.name),
  )?.phone;

  const months: { month: string; rows: BookingEntry[]; total: number }[] = [];
  for (const b of rows) {
    const month = b.date.slice(0, 7);
    const last = months[months.length - 1];
    if (last?.month === month) {
      last.rows.push(b);
      last.total += b.amount;
    } else months.push({ month, rows: [b], total: b.amount });
  }

  return (
    <Sheet open onClose={onClose} title={t.shopAccountTitle} closeLabel={t.close}>
      <div className="pb-2">
        <h3 className="text-[19px] font-extrabold leading-snug text-ink">
          {splitName(shop.name, lang).primary}
        </h3>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <span className="inline-flex items-center gap-1 text-[14px] font-semibold text-ink-500">
            <MapPin className="h-4 w-4" />
            {townLabel(shop.town, lang)}
          </span>
          {phone && <CallLink phone={phone} label={t.callBtn} />}
        </div>

        <dl className="mt-3 grid grid-cols-3 divide-x divide-paper-300 rounded-2xl border border-paper-300 bg-paper">
          <div className="px-1 py-2.5 text-center">
            <dt className="text-[12.5px] font-semibold leading-tight text-ink-500">
              {t.entries}
            </dt>
            <dd className="mt-0.5 text-[18px] font-extrabold text-ink">{rows.length}</dd>
          </div>
          <div className="px-1 py-2.5 text-center">
            <dt className="text-[12.5px] font-semibold leading-tight text-ink-500">
              {t.totalFreight}
            </dt>
            <dd className="mt-0.5 text-[18px] font-extrabold text-ink">{formatINR(total)}</dd>
          </div>
          <div className="px-1 py-2.5 text-center">
            <dt className="text-[12.5px] font-semibold leading-tight text-ink-500">
              {t.stillOwed}
            </dt>
            <dd
              className={`mt-0.5 text-[18px] font-extrabold ${owed > 0 ? 'text-kumkum-700' : 'text-leaf-700'}`}
            >
              {formatINR(owed)}
            </dd>
          </div>
        </dl>

        {bookings && rows.length === 0 && (
          <p className="py-8 text-center text-[15px] font-semibold text-ink-500">
            {t.noMatches}
          </p>
        )}
        {months.map(({ month, rows: monthRows, total: monthTotal }) => (
          <section key={month} className="mt-4">
            <h4 className="flex items-baseline justify-between gap-3 border-b border-paper-300 pb-1 text-[14.5px] font-extrabold text-ink-700">
              <span>
                {parseISODate(`${month}-01`).toLocaleDateString(locale(lang), {
                  month: 'long',
                  year: 'numeric',
                })}
              </span>
              <span>{formatINR(monthTotal)}</span>
            </h4>
            <ul className="divide-y divide-paper-200">
              {monthRows.map((b) => (
                <BookingLine
                  key={b.uuid ?? b.id}
                  b={b}
                  lang={lang}
                  lead={shortDate(b.date, lang)}
                  showShop={false}
                  owed={unpaidOpen.has(b.uuid ?? '')}
                  onOpen={() => onOpenDay(b.date)}
                />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Sheet>
  );
};
