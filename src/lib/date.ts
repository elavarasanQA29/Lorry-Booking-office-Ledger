// Business dates are plain local YYYY-MM-DD strings.
// Never build them with toISOString(): that is UTC, and in India (UTC+5:30) it still
// says "yesterday" until 5:30 AM, which is exactly when the lorry is being loaded.

import type { Language } from '../types';

const pad = (n: number) => String(n).padStart(2, '0');

// "12 Oct" / "12 அக்." for lists where the year goes without saying
export function shortDate(iso: string, lang: Language): string {
  return parseISODate(iso).toLocaleDateString(lang === 'ta' ? 'ta-IN' : 'en-IN', {
    day: 'numeric',
    month: 'short',
  });
}

export function toISODate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function shiftISODate(iso: string, days: number): string {
  const d = parseISODate(iso);
  d.setDate(d.getDate() + days);
  return toISODate(d);
}

// Transport business day: between 12 AM and 5 AM the office is still working on
// yesterday's sheet, so the night load does not split across two dates.
export function businessToday(now: Date = new Date()): string {
  const d = new Date(now);
  if (d.getHours() < 5) d.setDate(d.getDate() - 1);
  return toISODate(d);
}
