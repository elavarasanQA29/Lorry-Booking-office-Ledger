import React from 'react';
import { Check, MapPin } from 'lucide-react';
import type { BookingEntry, Language, ReceiverMasterItem } from '../types';
import { translations } from '../i18n/translations';
import { formatINR, splitName, townLabel } from '../lib/format';
import { shortDate } from '../lib/date';
import { Sheet } from './ui/Sheet';
import { CallLink } from './ui/CallLink';

interface Props {
  open: boolean;
  onClose: () => void;
  lang: Language;
  // Earlier days' To-Pay marked "not paid" and not collected since, oldest first
  dues: BookingEntry[];
  // For the shop's phone number, to call about the money
  receivers: ReceiverMasterItem[];
  // Opens the shop's account: all its bookings and what it still owes
  onOpenShop: (booking: BookingEntry) => void;
  // The night a collected due is added to (the day open in the app)
  collectDate: string;
  onCollect: (booking: BookingEntry) => void;
}

// Every shop that still owes from an earlier day, in one place. Tapping Collected adds
// the money to this night's driver cash; the old day's page is left as it was.
export const PendingDuesSheet: React.FC<Props> = ({
  open,
  onClose,
  lang,
  dues,
  receivers,
  onOpenShop,
  collectDate,
  onCollect,
}) => {
  const t = translations[lang];
  const phoneOf = (b: BookingEntry) =>
    receivers.find(
      (r) => r.town === b.destination && r.shopName === b.receiverShop,
    )?.phone;
  const total = dues.reduce((n, b) => n + b.amount, 0);

  return (
    <Sheet open={open} onClose={onClose} title={t.pendingDuesTitle} closeLabel={t.close}>
      {dues.length === 0 ? (
        <p className="py-10 text-center text-[16px] font-semibold text-ink-500">
          {t.pendingDuesEmpty}
        </p>
      ) : (
        <div className="pb-2">
          <div className="flex items-baseline justify-between gap-3 rounded-2xl bg-kumkum-50 px-4 py-3">
            <span className="text-[15px] font-bold text-ink-700">
              {dues.length} {t.entries}
            </span>
            <span className="text-[24px] font-extrabold leading-none text-kumkum-700">
              {formatINR(total)}
            </span>
          </div>
          <p className="mt-2.5 text-[13.5px] font-medium leading-snug text-ink-500">
            {t.pendingCollectNote}{' '}
            <b className="text-ink-700">{shortDate(collectDate, lang)}</b>
          </p>

          <ul className="mt-3 divide-y divide-paper-300/70">
            {dues.map((b) => {
              const phone = phoneOf(b);
              return (
              <li key={b.uuid ?? b.id} className="flex items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  {/* The shop's name opens its account */}
                  <button
                    type="button"
                    onClick={() => onOpenShop(b)}
                    className="line-clamp-2 break-words text-left text-[16px] font-bold leading-snug text-pen-800 underline decoration-pen-300 underline-offset-4"
                  >
                    {splitName(b.receiverShop, lang).primary}
                  </button>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[13px] font-semibold text-ink-500">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5" />
                      {townLabel(b.destination, lang)}
                    </span>
                    <span>
                      {shortDate(b.date, lang)} · #{b.serialNo}
                    </span>
                  </div>
                  {phone && (
                    <CallLink phone={phone} label={t.callBtn} className="-ml-1 mt-1.5" />
                  )}
                </div>
                <span className="flex-shrink-0 text-[17px] font-extrabold text-ink">
                  {formatINR(b.amount)}
                </span>
                <button
                  type="button"
                  onClick={() => onCollect(b)}
                  className="press inline-flex min-h-[44px] flex-shrink-0 items-center gap-1 rounded-full bg-marigold-400 pl-3 pr-3.5 text-[14.5px] font-extrabold text-marigold-900"
                >
                  <Check className="h-5 w-5" strokeWidth={3} />
                  {t.collectedBtn}
                </button>
              </li>
              );
            })}
          </ul>
        </div>
      )}
    </Sheet>
  );
};
