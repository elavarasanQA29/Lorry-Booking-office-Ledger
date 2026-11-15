import type { SyncState } from '../lib/sync';
import { isSupabaseConfigured } from '../lib/supabaseClient';

export function SyncBadge({
  state,
  lang,
  onRetry,
}: {
  state: SyncState;
  lang: 'ta' | 'en';
  onRetry: () => void;
}) {
  if (!isSupabaseConfigured) {
    return (
      <span
        title={lang === 'ta' ? 'Cloud backup off — .env-ல் Supabase key இல்லை' : 'Cloud backup off — no Supabase key in .env'}
        className="inline-flex items-center gap-1 rounded-full bg-slate-200 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300"
      >
        <span className="h-1.5 w-1.5 rounded-full bg-slate-400" /> offline
      </span>
    );
  }
  if (state === 'syncing') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 dark:bg-amber-900/40 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
        <span className="h-1.5 w-1.5 rounded-full bg-amber-500 animate-pulse" /> {lang === 'ta' ? 'ஒத்திசைவு…' : 'syncing…'}
      </span>
    );
  }
  if (state === 'error') {
    return (
      <button
        onClick={onRetry}
        title={lang === 'ta' ? 'மீண்டும் முயலவும்' : 'Tap to retry'}
        className="inline-flex items-center gap-1 rounded-full bg-red-100 dark:bg-red-900/40 px-2 py-0.5 text-[11px] font-medium text-red-700 dark:text-red-300"
      >
        <span className="h-1.5 w-1.5 rounded-full bg-red-500" /> {lang === 'ta' ? 'பிழை — தட்டவும்' : 'error — retry'}
      </button>
    );
  }
  return (
    <span
      title={lang === 'ta' ? 'Cloud backup இயக்கத்தில்' : 'Cloud backup on'}
      className="inline-flex items-center gap-1 rounded-full bg-emerald-100 dark:bg-emerald-900/40 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300"
    >
      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> cloud ✓
    </span>
  );
}
