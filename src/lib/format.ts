import type { DestinationTown, Language } from '../types';

// Indian digit grouping (₹1,50,000). A drawer that comes out short reads "−₹500", not "₹-500".
export function formatINR(amount: number): string {
  const sign = amount < 0 ? '−' : '';
  return `${sign}₹${Math.abs(amount).toLocaleString('en-IN')}`;
}

// The towns in the order the lorry reaches them
export const TOWNS: { key: DestinationTown; ta: string; en: string }[] = [
  { key: 'SENGIPATTI', ta: 'செங்கிப்பட்டி', en: 'Sengipatti' },
  { key: 'VALLAM', ta: 'வல்லம்', en: 'Vallam' },
  { key: 'THANJAVUR', ta: 'தஞ்சாவூர்', en: 'Thanjavur' }
];

export function townLabel(town: DestinationTown, lang: Language): string {
  const found = TOWNS.find((t) => t.key === town);
  return found ? found[lang] : town;
}

// Master names are stored as "தமிழ் பெயர் (English Name)". Show the reader's own
// language first and keep the other one as the small second line.
export function splitName(full: string, lang: Language): { primary: string; secondary?: string } {
  const match = full.match(/^(.*?)\s*\(([^()]*)\)\s*$/);
  if (!match || !match[1]) return { primary: full };
  const [, tamil, english] = match;
  return lang === 'ta' ? { primary: tamil, secondary: english } : { primary: english, secondary: tamil };
}

// First letter for an avatar. Tamil letters are often two code points (ரா = ர + ா),
// so take a whole grapheme, not a single character.
type GraphemeSegmenter = new (
  locale: string,
  options: { granularity: 'grapheme' }
) => { segment(text: string): Iterable<{ segment: string }> };

export function initialOf(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return '?';
  // Intl.Segmenter is newer than this project's TS lib target, hence the manual type
  const Segmenter = (Intl as unknown as { Segmenter?: GraphemeSegmenter }).Segmenter;
  if (Segmenter) {
    for (const part of new Segmenter('ta', { granularity: 'grapheme' }).segment(trimmed)) {
      return part.segment;
    }
  }
  return trimmed.charAt(0);
}
