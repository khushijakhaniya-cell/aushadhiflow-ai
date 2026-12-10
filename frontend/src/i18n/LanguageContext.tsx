import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { en, type TranslationDict } from '@/i18n/en';
import { gu } from '@/i18n/gu';
import { hi } from '@/i18n/hi';
import { SUPPORTED_LANGUAGES, type LanguageCode } from '@/i18n/types';

const STORAGE_KEY = 'aushadhiflow_lang';

const DICTIONARIES: Record<LanguageCode, TranslationDict> = {
  en,
  hi,
  gu,
};

function resolvePath(obj: unknown, path: string): string | undefined {
  const segments = path.split('.');
  let current: unknown = obj;
  for (const seg of segments) {
    if (typeof current !== 'object' || current === null || !(seg in current)) {
      return undefined;
    }
    current = (current as Record<string, unknown>)[seg];
  }
  return typeof current === 'string' ? current : undefined;
}

export function interpolate(
  template: string,
  vars?: Record<string, string | number>,
): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (_match, key: string) =>
    key in vars ? String(vars[key]) : `{${key}}`,
  );
}

interface LanguageContextValue {
  language: LanguageCode;
  setLanguage: (lang: LanguageCode) => void;
  locale: string;
  dict: TranslationDict;
  t: (key: string, vars?: Record<string, string | number>) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

function getInitialLanguage(): LanguageCode {
  if (typeof window === 'undefined') return 'en';
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === 'en' || stored === 'hi' || stored === 'gu') {
      return stored;
    }
  } catch {
    // Ignore storage read errors
  }
  return 'en';
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<LanguageCode>(getInitialLanguage);

  const setLanguage = useCallback((lang: LanguageCode) => {
    setLanguageState(lang);
    try {
      window.localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      // Ignore storage write errors
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const activeOption =
    SUPPORTED_LANGUAGES.find((item) => item.code === language) ?? SUPPORTED_LANGUAGES[0];

  const dict = DICTIONARIES[language] ?? en;

  const t = useCallback(
    (key: string, vars?: Record<string, string | number>) => {
      const value = resolvePath(dict, key) ?? resolvePath(en, key) ?? key;
      return interpolate(value, vars);
    },
    [dict],
  );

  const contextValue = useMemo<LanguageContextValue>(
    () => ({
      language,
      setLanguage,
      locale: activeOption.locale,
      dict,
      t,
    }),
    [language, setLanguage, activeOption.locale, dict, t],
  );

  return (
    <LanguageContext.Provider value={contextValue}>{children}</LanguageContext.Provider>
  );
}

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return ctx;
}
