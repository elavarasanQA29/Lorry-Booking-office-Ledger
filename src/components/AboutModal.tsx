import React from 'react';
import { Clock, MapPin } from 'lucide-react';
import type { Language } from '../types';
import { translations } from '../i18n/translations';
import { TOWNS } from '../lib/format';
import { AppLogo } from './AppLogo';
import { Sheet } from './ui/Sheet';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  lang: Language;
}

// The daily run, top to bottom the way the lorry drives it
const ROUTE = [{ key: 'TRICHY', ta: 'திருச்சி', en: 'Trichy' }, ...TOWNS];

export const AboutModal: React.FC<Props> = ({ isOpen, onClose, lang }) => {
  const t = translations[lang];
  const other = lang === 'ta' ? 'en' : 'ta';

  return (
    <Sheet open={isOpen} onClose={onClose} title={t.aboutUs} closeLabel={t.close} bare>
      <div className="pt-3">
        {/* Name plate */}
        <div className="flex items-center gap-3.5 pr-12">
          <AppLogo className="h-16 w-16" />
          <div className="min-w-0">
            <h2 className="text-[21px] font-extrabold leading-tight text-ink">{t.aboutTitle}</h2>
            <span className="mt-1.5 inline-flex rounded-full bg-marigold-100 px-2.5 py-0.5 text-[13px] font-bold text-marigold-900 dark:text-marigold-800">
              {t.aboutSince}
            </span>
          </div>
        </div>

        {/* About this app */}
        <h3 className="mt-5 text-[17px] font-extrabold text-ink">{t.aboutYearsHeading}</h3>
        <p className="mt-1 text-[15.5px] font-medium leading-relaxed text-ink-600">{t.aboutLegacy}</p>

        {/* Route */}
        <div className="mt-5 rounded-2xl border border-paper-300 bg-paper-100 p-4">
          <h3 className="text-[14px] font-bold text-ink-500">{t.aboutRouteHeading}</h3>
          <ol className="mt-3">
            {ROUTE.map((stop, i) => {
              const first = i === 0;
              const last = i === ROUTE.length - 1;
              return (
                <li key={stop.key} className="relative flex items-baseline gap-2 pb-4 pl-8 last:pb-0">
                  {/* Road down to the next stop */}
                  {!last && <span className="absolute bottom-0 left-[7px] top-3 w-[3px] rounded-full bg-pen-200" />}
                  <span
                    className={`absolute left-0 top-[5px] h-[17px] w-[17px] rounded-full border-[3px] border-pen-600 ${
                      first || last ? 'bg-pen-600' : 'bg-paper-50'
                    }`}
                  />
                  <span className="text-[17px] font-bold leading-snug text-ink">{stop[lang]}</span>
                  <span className="text-[13px] font-medium text-ink-400">{stop[other]}</span>
                </li>
              );
            })}
          </ol>
          <p className="mt-4 border-t border-paper-300 pt-3 text-[14px] font-medium leading-relaxed text-ink-600">
            {t.aboutServices}
          </p>
        </div>

        {/* Timing & Address */}
        <ul className="mt-4 space-y-3.5">
          <li className="flex items-start gap-3">
            <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-paper-200 text-ink-600">
              <Clock className="h-5 w-5" />
            </span>
            <div className="min-w-0 pt-0.5">
              <div className="text-[15px] font-bold text-ink">{t.aboutHoursHeading}</div>
              <div className="text-[14.5px] font-medium leading-relaxed text-ink-600">{t.aboutHours}</div>
            </div>
          </li>
          <li className="flex items-start gap-3">
            <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-paper-200 text-ink-600">
              <MapPin className="h-5 w-5" />
            </span>
            <div className="min-w-0 pt-0.5 text-[14.5px] font-medium leading-relaxed text-ink-600">
              {t.aboutAddress}
            </div>
          </li>
        </ul>
      </div>
    </Sheet>
  );
};
