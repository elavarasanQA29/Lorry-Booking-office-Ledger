import React from 'react';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Settings,
} from 'lucide-react';
import type { Language } from '../types';
import { translations } from '../i18n/translations';
import { businessToday, parseISODate, shiftISODate } from '../lib/date';
import { AppLogo } from './AppLogo';

interface Props {
  lang: Language;
  onOpenSettings: () => void;
  selectedDate: string;
  onSelectDate: (date: string) => void;
}

export const TopHeader: React.FC<Props> = ({
  lang,
  onOpenSettings,
  selectedDate,
  onSelectDate,
}) => {
  const t = translations[lang];

  // "Today" follows the business day: before 5 AM the office is still on yesterday's sheet
  const today = businessToday();
  const isToday = selectedDate === today;

  const locale = lang === 'ta' ? 'ta-IN' : 'en-IN';
  const date = parseISODate(selectedDate);
  const weekday = date.toLocaleDateString(locale, { weekday: 'long' });
  // The year is only worth the space when it is not this year
  const sameYear = date.getFullYear() === parseISODate(today).getFullYear();
  const fullDate = date.toLocaleDateString(locale, {
    day: 'numeric',
    month: 'long',
    ...(sameYear ? {} : { year: 'numeric' }),
  });

  return (
    <>
      {/* Brand row: scrolls away with the page so the sheet gets the room */}
      <header className="flex items-center justify-between gap-3 px-4 pb-1.5 pt-[max(env(safe-area-inset-top,0px),0.75rem)]">
        <div className="flex min-w-0 items-center gap-2.5 py-1">
          <AppLogo className="h-10 w-10" />
          <div className="min-w-0 leading-tight">
            <div className="truncate text-[16px] font-extrabold text-ink min-[375px]:text-[17px]">
              {t.appName}
            </div>
            <div className="truncate text-[13px] font-semibold text-ink-500">
              {t.appTagline}
            </div>
          </div>
        </div>

        {/* The one control up here. Language, appearance and About are all behind it. */}
        <button
          type="button"
          onClick={onOpenSettings}
          aria-label={t.settingsTitle}
          className="press flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full bg-paper-200 text-ink-700"
        >
          <Settings className="h-[22px] w-[22px]" strokeWidth={2.2} />
        </button>
      </header>

      {/* Date strip: always in view, because every entry lands on this day's sheet */}
      <div className="sticky top-0 z-30 border-b border-paper-300/80 bg-paper px-4 pb-2.5 pt-1.5">
        <div
          className={`flex items-center rounded-2xl border p-1 transition-colors duration-200 ${
            isToday
              ? 'border-paper-300 bg-paper-50'
              : 'border-marigold-300 bg-marigold-50'
          }`}
        >
          <button
            type="button"
            onClick={() => onSelectDate(shiftISODate(selectedDate, -1))}
            aria-label={t.prevDay}
            className="icon-btn"
          >
            <ChevronLeft className="h-6 w-6" />
          </button>

          {/* The whole centre opens the phone's date picker */}
          <div className="relative flex min-w-0 flex-1 items-center justify-center gap-2.5 px-1">
            {isToday && (
              <CalendarDays className="h-5 w-5 flex-shrink-0 text-pen-600 dark:text-pen-800" />
            )}
            <div className="min-w-0 text-center leading-tight">
              <div className="flex items-center justify-center gap-1.5 text-[13px] font-semibold text-ink-500">
                <span>{weekday}</span>
                {isToday && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 font-bold text-leaf-700">
                      <span className="h-1.5 w-1.5 rounded-full bg-leaf-500" />
                      {t.today}
                    </span>
                  </>
                )}
              </div>
              <div
                className={`truncate font-extrabold text-ink ${sameYear ? 'text-[19px]' : 'text-[16px]'}`}
              >
                {fullDate}
              </div>
            </div>
            <input
              type="date"
              aria-label={t.pickDate}
              value={selectedDate}
              onChange={(e) => {
                if (e.target.value) onSelectDate(e.target.value);
              }}
              onClick={(e) => {
                // Desktop browsers only open the calendar from its small icon unless asked
                try {
                  e.currentTarget.showPicker?.();
                } catch {
                  /* the native tap behaviour still works */
                }
              }}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            />
          </div>

          {/* Looking at another day: one tap back to today's sheet */}
          {!isToday && (
            <button
              type="button"
              onClick={() => onSelectDate(today)}
              className="press mr-0.5 inline-flex h-10 flex-shrink-0 items-center gap-1.5 rounded-full bg-marigold-400 px-3.5 text-[14.5px] font-bold text-marigold-900"
            >
              <RotateCcw className="h-4 w-4" strokeWidth={2.6} />
              <span>{t.setToday}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onSelectDate(shiftISODate(selectedDate, 1))}
            aria-label={t.nextDay}
            className="icon-btn"
          >
            <ChevronRight className="h-6 w-6" />
          </button>
        </div>
      </div>
    </>
  );
};
