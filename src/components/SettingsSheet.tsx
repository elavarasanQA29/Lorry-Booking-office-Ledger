import React, { useState } from 'react';
import { ChevronRight, Info, LogOut, Moon, RotateCcw, Smartphone, Sun } from 'lucide-react';
import type { Language, ThemeChoice } from '../types';
import type { SyncState } from '../lib/sync';
import type { Account } from '../lib/auth';
import { translations } from '../i18n/translations';
import { Sheet } from './ui/Sheet';
import { Segmented } from './ui/Segmented';
import { ConfirmSheet } from './ui/ConfirmSheet';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  lang: Language;
  onLang: (lang: Language) => void;
  themeChoice: ThemeChoice;
  onThemeChoice: (choice: ThemeChoice) => void;
  onOpenAbout: () => void;
  syncState: SyncState;
  onRetrySync: () => void;
  account: Account | null;
  onSignOut: () => Promise<void>;
}

// Everything that is set once and then left alone lives here, so the header keeps one button
export const SettingsSheet: React.FC<Props> = ({
  isOpen,
  onClose,
  lang,
  onLang,
  themeChoice,
  onThemeChoice,
  onOpenAbout,
  syncState,
  onRetrySync,
  account,
  onSignOut
}) => {
  const t = translations[lang];
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const signOut = async () => {
    setConfirmSignOut(false);
    setSigningOut(true);
    await onSignOut();
    // Still here: the backup was not up to date, and the app said so
    setSigningOut(false);
  };

  const appearances = [
    { key: 'system', label: t.themeSystem, Icon: Smartphone },
    { key: 'light', label: t.themeLight, Icon: Sun },
    { key: 'dark', label: t.themeDark, Icon: Moon }
  ] as const;

  const backup = {
    idle: { label: t.backupOn, dot: 'bg-pen-500' },
    syncing: { label: t.backupSyncing, dot: 'bg-ink-400' },
    error: { label: t.backupError, dot: 'bg-kumkum-500' },
    disabled: null
  }[syncState];

  return (
    <Sheet open={isOpen} onClose={onClose} title={t.settingsTitle} closeLabel={t.close}>
      <div className="space-y-5 pb-1 pt-2">
        <section>
          <h3 className="label">{t.language}</h3>
          {/* Each language is named in itself, so it can be found from the other one */}
          <Segmented
            ariaLabel={t.language}
            value={lang}
            onChange={onLang}
            options={[
              { value: 'ta', label: 'தமிழ்' },
              { value: 'en', label: 'English' }
            ]}
          />
        </section>

        <section>
          <h3 className="label">{t.appearance}</h3>
          <div role="radiogroup" aria-label={t.appearance} className="grid grid-cols-3 gap-2">
            {appearances.map(({ key, label, Icon }) => (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={themeChoice === key}
                onClick={() => onThemeChoice(key)}
                className="tile min-h-[84px] gap-2 px-1 py-2.5"
              >
                <Icon className="h-6 w-6" />
                <span className="text-center text-[13.5px] font-bold leading-tight">{label}</span>
              </button>
            ))}
          </div>
          {/* What "automatic" means, since it is the one option that is not self-explanatory */}
          <p className="mt-2.5 text-[13.5px] font-medium leading-snug text-ink-500">
            {t.themeSystem}: {t.themeSystemHint}
          </p>
        </section>

        {account && (
          <section>
            <h3 className="label">{t.accountTitle}</h3>
            <div className="flex min-h-[56px] items-center rounded-2xl border border-paper-300 bg-paper-50 px-4 py-2">
              <span className="min-w-0 flex-1 truncate text-[16px] font-bold leading-snug text-ink">{account.email}</span>
            </div>
            <button
              type="button"
              onClick={() => setConfirmSignOut(true)}
              disabled={signingOut}
              className="btn btn-quiet mt-2 w-full"
            >
              <LogOut className="h-5 w-5" />
              <span>{t.signOut}</span>
            </button>
          </section>
        )}

        {/* Only where a cloud backup is set up; without one there is nothing to report */}
        {backup && (
          <section>
            <h3 className="label">{t.backupTitle}</h3>
            <div className="flex min-h-[56px] items-center gap-3 rounded-2xl border border-paper-300 bg-paper-50 px-4 py-2">
              <span className={`h-2.5 w-2.5 flex-shrink-0 rounded-full ${backup.dot}`} />
              <span role="status" className="min-w-0 flex-1 text-[16px] font-bold leading-snug text-ink">
                {backup.label}
              </span>
            </div>
            {syncState === 'error' && (
              <button type="button" onClick={onRetrySync} className="btn btn-quiet mt-2 w-full">
                <RotateCcw className="h-5 w-5" />
                <span>{t.backupRetry}</span>
              </button>
            )}
          </section>
        )}

        <button type="button" onClick={onOpenAbout} className="btn btn-quiet w-full justify-between px-4">
          <span className="flex min-w-0 items-center gap-2.5">
            <Info className="h-5 w-5 flex-shrink-0" />
            <span className="truncate">{t.aboutUs}</span>
          </span>
          <ChevronRight className="h-5 w-5 flex-shrink-0 text-ink-400" />
        </button>
      </div>
      <ConfirmSheet
        open={confirmSignOut}
        question={t.signOutQuestion}
        detail={t.signOutDetail}
        confirmLabel={t.signOut}
        cancelLabel={t.cancel}
        tone="primary"
        icon={LogOut}
        onCancel={() => setConfirmSignOut(false)}
        onConfirm={signOut}
      />
    </Sheet>
  );
};
