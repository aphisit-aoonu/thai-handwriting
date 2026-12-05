export const SARA_AM = 'ำ';
export const NIKHAHIT = 'ํ';
export const SARA_AA = 'า';

const UPPER_VOWELS = new Set(['ั', 'ิ', 'ี', 'ึ', 'ื', '็', NIKHAHIT]);
const TOP_MARKS = new Set(['่', '้', '๊', '๋', '์', '๎']);
const LOWER_VOWELS = new Set(['ุ', 'ู', 'ฺ']);

export type MarkKind = 'upper' | 'top' | 'lower';

export function markKind(ch: string): MarkKind | null {
  if (UPPER_VOWELS.has(ch)) return 'upper';
  if (TOP_MARKS.has(ch)) return 'top';
  if (LOWER_VOWELS.has(ch)) return 'lower';
  return null;
}

/** ป ฝ ฟ ฬ: tall right stroke, upper marks must move left of it. */
export const ASCENDER = new Set(['ป', 'ฝ', 'ฟ', 'ฬ']);

/** Consonants with a descending tail that has a tail-less variant when a lower vowel follows. */
export const TAIL_VARIANT: Record<string, string> = {
  'ญ': 'yoYingthai.less',
  'ฐ': 'thoThanthai.less',
  'ฎ': 'doChadathai.short',
  'ฏ': 'toPatakthai.short',
};
