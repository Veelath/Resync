// A person's name kept as parts (first, middle initial, last, suffix) on the account, and shown the same way everywhere.
// Older accounts only have one full name: it is split as a first guess, flagged for the person to review, and nothing is saved until they do.

export interface NameParts { first: string; middle: string; last: string; suffix: string }
export interface ReadName extends NameParts {
  fullName: string;
  /** True when the parts were guessed from one full name, so the person should check them. */
  needsReview: boolean;
}

export const NAME_SUFFIXES = ['Jr.', 'Sr.', 'II', 'III', 'IV', 'V'];

const clean = (value: unknown) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '');
const SUFFIX_WORD = /^(jr|sr|ii|iii|iv|v)\.?$/i;

/** One period after a lone initial ("N" shows as "N."); anything longer is shown as it was saved. */
function middleForDisplay(middle: string): string {
  return /^\p{L}$/u.test(middle) ? `${middle}.` : middle;
}

/** The name as it is shown: First M. Last Suffix. */
export function formatName(parts: NameParts): string {
  return [parts.first, middleForDisplay(parts.middle), parts.last, parts.suffix].map(clean).filter(Boolean).join(' ');
}

/** The first letter of the first and last name, for the round avatar. */
export function initialsOf(parts: NameParts, fallback = 'U'): string {
  const letters = [parts.first, parts.last].map(part => Array.from(clean(part))[0] ?? '').join('');
  return (letters || Array.from(clean(parts.first || parts.last))[0] || fallback).toUpperCase();
}

/** The name from the account's metadata (parts when Resync saved them, else the provider's given/family name, else one full name to review). */
export function readName(meta?: Record<string, unknown> | null, email?: string | null): ReadName {
  const saved = { first: clean(meta?.first_name), middle: clean(meta?.middle_name), last: clean(meta?.last_name), suffix: clean(meta?.suffix) };
  if (saved.first || saved.last) {
    return { ...saved, fullName: formatName(saved), needsReview: false };
  }
  const given = clean(meta?.given_name), family = clean(meta?.family_name);
  if (given && family) {
    const parts = { first: given, middle: '', last: family, suffix: '' };
    return { ...parts, fullName: formatName(parts), needsReview: false };
  }
  const full = clean(meta?.full_name) || clean(meta?.name);
  if (!full) {
    const fromEmail = clean(email?.split('@')[0]);
    return { first: '', middle: '', last: '', suffix: '', fullName: fromEmail || 'User', needsReview: false };
  }
  const words = full.split(' ');
  let suffix = '';
  if (words.length > 1 && SUFFIX_WORD.test(words[words.length - 1])) suffix = words.pop() as string;
  const parts = { first: words[0] ?? '', middle: '', last: words.slice(1).join(' '), suffix };
  // Two words (First Last) split reliably; a single word or three or more (middle names, "dela Cruz") cannot be told apart.
  return { ...parts, fullName: full, needsReview: words.length !== 2 };
}

const NAME_CHARS = /^\p{L}[\p{L}\p{M} .'’-]*$/u;

export interface NameErrors { first?: string; middle?: string; last?: string; suffix?: string }

/** Problems with the parts, or an empty object. Spaces, hyphens, apostrophes, periods and letters of any language (Niño, O'Brien, de la Cruz) are fine. */
export function validateName(parts: NameParts, savedMiddle = ''): NameErrors {
  const errors: NameErrors = {};
  const check = (value: string, label: string): string | undefined => {
    if (!value) return `Enter your ${label}.`;
    if (!NAME_CHARS.test(value)) return `${label[0].toUpperCase()}${label.slice(1)} can only have letters, spaces, hyphens, apostrophes and periods.`;
    if (value.length > 60) return `${label[0].toUpperCase()}${label.slice(1)} is too long.`;
    return undefined;
  };
  const first = check(clean(parts.first), 'first name');
  if (first) errors.first = first;
  const last = check(clean(parts.last), 'last name');
  if (last) errors.last = last;
  const middle = clean(parts.middle);
  // A middle name saved at sign-up stays as it is; a new entry is an initial.
  if (middle && middle !== savedMiddle && !/^\p{L}\.?$/u.test(middle)) errors.middle = 'Enter just the initial, for example N or N.';
  const suffix = clean(parts.suffix);
  if (suffix && !/^[\p{L}\d][\p{L}\d.]{0,9}$/u.test(suffix)) errors.suffix = 'Use a suffix such as Jr., Sr. or III.';
  return errors;
}

/** What to save on the account. Every part is written, so clearing the middle initial or suffix sticks. */
export function nameToMetadata(parts: NameParts) {
  const clear = { first: clean(parts.first), middle: clean(parts.middle), last: clean(parts.last), suffix: clean(parts.suffix) };
  return { first_name: clear.first, middle_name: clear.middle, last_name: clear.last, suffix: clear.suffix, full_name: formatName(clear) };
}
