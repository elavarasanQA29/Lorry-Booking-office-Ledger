import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as NativeApp } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { db } from '../db';
import { getSupabase, isSupabaseConfigured } from './supabaseClient';

// Where Google sends the phone's browser back to. Android opens the app for it (the
// intent filter is added in .github/workflows/build-apk.yml), and Supabase must list it
// under Authentication → URL Configuration → Redirect URLs.
export const NATIVE_REDIRECT = 'com.lorryledger.demo://login-callback';

// Who is signed in on this phone. The app goes by this note, not by the Supabase session:
// a phone that is offline for more than an hour cannot renew its session, and the
// office must still be able to work. The session renews once the phone is back online.
const ACCOUNT_KEY = 'ledger-account';
// Whose records the phone holds, so another account never gets them uploaded into it
const DATA_OWNER_KEY = 'ledger-data-owner';

export interface Account {
  id: string;
  email: string;
}

// Only an app with a backup to sign in to is locked; without one it keeps everything
// on the phone, as before
export const loginRequired = isSupabaseConfigured;

export function readAccount(): Account | null {
  try {
    const raw = localStorage.getItem(ACCOUNT_KEY);
    return raw ? (JSON.parse(raw) as Account) : null;
  } catch {
    return null;
  }
}

// A phone that held another account's records starts empty; the first account to sign
// in on a phone (or on one updated from before the login) keeps what is there and
// uploads it
async function adoptAccount(account: Account) {
  const owner = localStorage.getItem(DATA_OWNER_KEY);
  if (owner && owner !== account.id) await clearPhoneData();
  localStorage.setItem(DATA_OWNER_KEY, account.id);
  localStorage.setItem(ACCOUNT_KEY, JSON.stringify(account));
}

async function clearPhoneData() {
  await Promise.all(db.tables.map((table) => table.clear()));
}

// After this the phone shows the sign-in screen, and the next account to sign in takes
// whatever records are still on it
export function forgetAccount() {
  localStorage.removeItem(ACCOUNT_KEY);
  localStorage.removeItem(DATA_OWNER_KEY);
}

// The account signed in on this phone, kept up to date with Supabase
export function useAccount(): Account | null {
  const [account, setAccount] = useState<Account | null>(readAccount);
  useEffect(() => {
    const sb = getSupabase();
    if (!sb) return;
    const { data } = sb.auth.onAuthStateChange((event, session) => {
      // Supabase calls must not be awaited inside this callback, so the work runs after it
      setTimeout(async () => {
        // Signed out here, or the account was removed or blocked in Supabase
        if (event === 'SIGNED_OUT') {
          localStorage.removeItem(ACCOUNT_KEY);
          setAccount(null);
          return;
        }
        const user = session?.user;
        if (!user || readAccount()?.id === user.id) return;
        await adoptAccount({ id: user.id, email: user.email ?? '' });
        setAccount(readAccount());
      }, 0);
    });
    return () => data.subscription.unsubscribe();
  }, []);
  return account;
}

export async function signInWithGoogle() {
  const sb = getSupabase();
  if (!sb) return;
  if (Capacitor.isNativePlatform()) {
    // Google refuses sign-in inside an app's own web view, so it opens in the phone's browser
    const { data, error } = await sb.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: NATIVE_REDIRECT, skipBrowserRedirect: true },
    });
    if (error) throw error;
    await Browser.open({ url: data.url });
  } else {
    // In a browser the page itself goes to Google and comes back here; Supabase finishes
    // the sign-in from the address it comes back with
    const { error } = await sb.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin + window.location.pathname },
    });
    if (error) throw error;
  }
}

// Android: the browser comes back to NATIVE_REDIRECT with a one-time code, swapped here
// for the session. onError gets Google's or Supabase's reason when it does not work out.
export function listenForLoginReturn(onError: (reason: string) => void): () => void {
  if (!Capacitor.isNativePlatform()) return () => {};
  const listener = NativeApp.addListener('appUrlOpen', async ({ url }) => {
    if (!url.startsWith(NATIVE_REDIRECT)) return;
    Browser.close().catch(() => {});
    const [beforeHash, hash = ''] = url.split('#');
    const query = new URLSearchParams(beforeHash.split('?')[1] ?? '');
    const code = query.get('code');
    if (!code) {
      onError(query.get('error_description') ?? new URLSearchParams(hash).get('error_description') ?? '');
      return;
    }
    const { error } = await getSupabase()!.auth.exchangeCodeForSession(code);
    if (error) onError(error.message);
  });
  return () => {
    listener.then((l) => l.remove());
  };
}

// Only after the backup is up to date: the phone's copy of the records is removed, so
// the next person to sign in on it does not get them
export async function signOutHere() {
  await getSupabase()?.auth.signOut({ scope: 'local' });
  await clearPhoneData();
  forgetAccount();
  window.location.reload();
}
