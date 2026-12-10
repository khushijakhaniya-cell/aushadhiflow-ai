export type LanguageCode = 'en' | 'hi' | 'gu';

export interface LanguageOption {
  code: LanguageCode;
  name: string;
  shortLabel: string;
  nativeLabel: string;
  locale: string;
}

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  { code: 'en', name: 'English', shortLabel: 'EN', nativeLabel: 'English', locale: 'en-US' },
  { code: 'hi', name: 'Hindi', shortLabel: 'हिं', nativeLabel: 'हिन्दी', locale: 'hi-IN' },
  { code: 'gu', name: 'Gujarati', shortLabel: 'ગુજ', nativeLabel: 'ગુજરાતી', locale: 'gu-IN' },
];
