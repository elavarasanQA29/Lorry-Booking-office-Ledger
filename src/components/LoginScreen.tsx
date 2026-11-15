import React, { useEffect, useState } from 'react';
import type { Language } from '../types';
import { translations } from '../i18n/translations';
import { listenForLoginReturn, signInWithGoogle } from '../lib/auth';
import { AppLogo } from './AppLogo';
import { Segmented } from './ui/Segmented';

// The same keys App uses, so the language picked here is the one the app opens in
const LANG_KEY = 'ledger-lang';
const THEME_CHOICE_KEY = 'ledger-theme-choice';

function readLang(): Language {
  try {
    return localStorage.getItem(LANG_KEY) === 'en' ? 'en' : 'ta';
  } catch {
    return 'ta';
  }
}

// App sets light or dark once it opens; before that this screen follows the same choice
function applyTheme() {
  let choice: string | null = null;
  try {
    choice = localStorage.getItem(THEME_CHOICE_KEY);
  } catch {
    /* automatic */
  }
  const dark = choice === 'dark' || (choice !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
}

// Google's "G", which its sign-in buttons carry
const GoogleMark = () => (
  <svg viewBox="0 0 48 48" className="h-5 w-5 flex-shrink-0" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </svg>
);

export const LoginScreen: React.FC = () => {
  const [lang, setLang] = useState<Language>(readLang);
  const [waiting, setWaiting] = useState(false);
  // Coming back from Google in a browser, a failed sign-in says why in the address
  const [failed, setFailed] = useState(() => new URLSearchParams(window.location.search).has('error'));
  const [offline, setOffline] = useState(!navigator.onLine);
  const t = translations[lang];

  useEffect(applyTheme, []);
  useEffect(() => {
    document.documentElement.lang = lang;
    try {
      localStorage.setItem(LANG_KEY, lang);
    } catch {
      /* the screen still works when browser storage is restricted */
    }
  }, [lang]);
  useEffect(
    () =>
      listenForLoginReturn(() => {
        setWaiting(false);
        setFailed(true);
      }),
    [],
  );
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  const signIn = async () => {
    setFailed(false);
    try {
      await signInWithGoogle();
      setWaiting(true);
    } catch {
      setWaiting(false);
      setFailed(true);
    }
  };

  return (
    <main className="mx-auto flex min-h-[100dvh] max-w-md flex-col justify-center gap-8 px-5 py-10 text-ink">
      <div className="flex flex-col items-center gap-4 text-center">
        <AppLogo className="h-20 w-20" />
        <div>
          <h1 className="text-[26px] font-bold leading-tight">{t.appName}</h1>
          <p className="mt-1 text-[15px] font-semibold text-ink-500">{t.appTagline}</p>
        </div>
      </div>

      <p className="text-center text-[16px] font-medium leading-snug text-ink-600">{t.signInHint}</p>

      <div>
        <button type="button" onClick={signIn} disabled={offline} className="btn btn-primary w-full">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white">
            <GoogleMark />
          </span>
          <span>{t.signInGoogle}</span>
        </button>
        {(offline || waiting || failed) && (
          <p
            role={failed ? 'alert' : 'status'}
            className={`mt-3 text-center text-[14px] font-semibold leading-snug ${
              failed ? 'text-kumkum-600' : 'text-ink-500'
            }`}
          >
            {offline ? t.signInOffline : failed ? t.signInFailed : t.signInWaiting}
          </p>
        )}
      </div>

      <Segmented
        ariaLabel={t.language}
        value={lang}
        onChange={setLang}
        options={[
          { value: 'ta', label: 'தமிழ்' },
          { value: 'en', label: 'English' },
        ]}
      />
    </main>
  );
};
