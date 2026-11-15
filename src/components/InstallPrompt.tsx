import { useEffect, useState } from 'react';
import { Download, X, Share, PlusSquare } from 'lucide-react';
import type { Language } from '../types';
import { translations } from '../i18n/translations';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface Props {
  lang: Language;
}

const DISMISS_KEY = 'ledger-pwa-dismissed-at';
const DISMISS_DAYS = 7;

function wasRecentlyDismissed(): boolean {
  try {
    const raw = localStorage.getItem(DISMISS_KEY);
    if (!raw) return false;
    const at = Number(raw);
    if (!Number.isFinite(at)) return false;
    return Date.now() - at < DISMISS_DAYS * 24 * 60 * 60 * 1000;
  } catch {
    return false;
  }
}

function isStandalone(): boolean {
  // Android / Desktop: display-mode standalone. iOS Safari: navigator.standalone
  if (window.matchMedia('(display-mode: standalone)').matches) return true;
  if ((window.navigator as unknown as { standalone?: boolean }).standalone === true) return true;
  return false;
}

function isIOS(): boolean {
  return /iphone|ipad|ipod/i.test(window.navigator.userAgent);
}

export function InstallPrompt({ lang }: Props) {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showIOSHint, setShowIOSHint] = useState(false);
  const [dismissed, setDismissed] = useState(() => wasRecentlyDismissed());
  const [installed, setInstalled] = useState(() => (typeof window !== 'undefined' ? isStandalone() : false));

  useEffect(() => {
    if (isStandalone()) {
      setInstalled(true);
      return;
    }
    if (isIOS()) {
      // iOS Safari has no beforeinstallprompt — show manual instructions
      setShowIOSHint(true);
      return;
    }

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setDeferredPrompt(null);
      setShowIOSHint(false);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (installed || dismissed) return null;
  // Android/Chrome: only show once the browser fires beforeinstallprompt.
  // iOS: show manual hint.
  if (!deferredPrompt && !showIOSHint) return null;

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setDeferredPrompt(null);
    }
  };

  const handleDismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      /* ignore */
    }
    setDismissed(true);
  };

  const title = lang === 'ta' ? 'ஆப்பை நிறுவுக' : 'Install App';
  const subtitle =
    lang === 'ta'
      ? 'ஆஃப்லைனிலும் வேகமாக பயன்படுத்த Home Screen-ல் சேர்க்கவும்'
      : 'Add to Home Screen for fast offline access';
  const installLabel = lang === 'ta' ? 'நிறுவு' : 'Install';
  const iosSteps =
    lang === 'ta'
      ? 'Share → Home Screen-ல் சேர் என்பதை தட்டவும்'
      : 'Tap Share → Add to Home Screen';

  // Sits in the page under the date strip, so it never covers the dock or the save bar
  return (
    <div className="px-4 pt-3">
      <div className="rounded-2xl border border-paper-300 bg-paper-50 p-3 shadow-card">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl bg-pen-100 text-pen-700 dark:text-pen-800">
            <Download className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1 pt-0.5">
            <p className="text-[15.5px] font-bold leading-tight text-ink">{title}</p>
            <p className="mt-1 text-[13.5px] font-medium leading-snug text-ink-600">{subtitle}</p>
            {showIOSHint && !deferredPrompt && (
              <p className="mt-1.5 flex items-center gap-1.5 text-[13.5px] font-semibold leading-snug text-pen-700 dark:text-pen-800">
                <Share className="h-4 w-4 flex-shrink-0" />
                <PlusSquare className="h-4 w-4 flex-shrink-0" />
                <span>{iosSteps}</span>
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label={translations[lang].close}
            className="icon-btn -mr-1.5 -mt-1.5"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {deferredPrompt && (
          <button type="button" onClick={handleInstall} className="btn btn-primary mt-3 min-h-[48px] w-full">
            <Download className="h-5 w-5" />
            {installLabel}
          </button>
        )}
      </div>
    </div>
  );
}
