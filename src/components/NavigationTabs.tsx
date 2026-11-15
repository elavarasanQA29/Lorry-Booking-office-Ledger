import React from 'react';
import { BookOpenText, SquarePen, Store, Wallet } from 'lucide-react';
import type { Language } from '../types';
import { translations } from '../i18n/translations';

export type ActiveTab = 'booking' | 'note' | 'expenses' | 'masters';

interface Props {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  lang: Language;
  todayCount: number;
}

export const NavigationTabs: React.FC<Props> = ({ activeTab, onTabChange, lang, todayCount }) => {
  const t = translations[lang];

  const tabs = [
    { key: 'booking', label: t.tabNew, Icon: SquarePen, badge: 0 },
    { key: 'note', label: t.tabNoteShort, Icon: BookOpenText, badge: todayCount },
    { key: 'expenses', label: t.tabExpensesShort, Icon: Wallet, badge: 0 },
    { key: 'masters', label: t.tabMasters, Icon: Store, badge: 0 }
  ] as const;

  const activeIndex = tabs.findIndex((tab) => tab.key === activeTab);

  // No fade behind the dock: a wash of page colour there also lands on whatever is under
  // it (the save bar, a button scrolling past) and reads as a glow coming off the dock.
  return (
    <>
      {/* A floating dock. Only the pill takes taps; the margin around it lets them through. */}
      <nav
        className="pointer-events-none fixed bottom-0 left-1/2 z-40 w-full max-w-[480px] -translate-x-1/2 px-3"
        style={{ paddingBottom: 'calc(var(--dock-gap) + var(--safe-b))' }}
      >
        <div className="dock pointer-events-auto relative grid h-[var(--dock-h)] grid-cols-4 rounded-[24px] p-1.5">
          {/* The marker slides to the open tab */}
          <span
            aria-hidden="true"
            className="dock-marker absolute bottom-1.5 left-1.5 top-1.5 rounded-[18px] bg-pen-500 dark:bg-pen-600"
            style={{ width: 'calc((100% - 0.75rem) / 4)', transform: `translateX(${activeIndex * 100}%)` }}
          />

          {tabs.map(({ key, label, Icon, badge }) => {
            const active = activeTab === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => onTabChange(key)}
                aria-current={active ? 'page' : undefined}
                className={`press relative z-10 flex min-w-0 flex-col items-center justify-center gap-[3px] rounded-[18px] ${
                  active ? 'text-white' : 'text-white/65 dark:text-ink-500'
                }`}
              >
                <span className="relative">
                  <Icon className="h-[23px] w-[23px]" strokeWidth={active ? 2.4 : 2} />
                  {badge > 0 && (
                    // Re-keyed on every change so a newly saved entry makes the count pop
                    <span
                      key={badge}
                      className="pop absolute -right-3.5 -top-1.5 min-w-[20px] rounded-full bg-marigold-400 px-1.5 text-center text-[12px] font-extrabold leading-5 text-marigold-900"
                    >
                      {badge > 99 ? '99+' : badge}
                    </span>
                  )}
                </span>
                <span
                  className={`max-w-full truncate px-0.5 text-[12.5px] leading-tight ${
                    active ? 'font-extrabold' : 'font-semibold'
                  }`}
                >
                  {label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
};
