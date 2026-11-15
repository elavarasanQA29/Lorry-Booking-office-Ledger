import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
// New publishable-key format (sb_publishable_...) + legacy anon-key format both work.
// Accept either env name so copy-paste mistakes don't silently break sync.
const key = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  import.meta.env.VITE_SUPABASE_ANON_KEY) as string | undefined;

export const isSupabaseConfigured = Boolean(url && key);

let client: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient | null {
  if (!isSupabaseConfigured) return null;
  if (!client) {
    // pkce: Google sends back a one-time code, which the app swaps for the session (see auth.ts)
    client = createClient(url as string, key as string, { auth: { flowType: 'pkce' } });
  }
  return client;
}
