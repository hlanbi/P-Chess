"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  DEFAULT_LOCALE,
  LOCALE_STORAGE_KEY,
  Locale,
  tx as translateText,
} from "@/lib/i18n";

interface LanguageContextValue {
  locale: Locale;
  setLocale: (next: Locale) => void;
  tx: (en: string, fr: string) => string;
}

const LanguageContext = createContext<LanguageContextValue>({
  locale: DEFAULT_LOCALE,
  setLocale: () => {},
  tx: (en) => en,
});

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(DEFAULT_LOCALE);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(LOCALE_STORAGE_KEY);
      if (saved === "fr" || saved === "en") {
        // Defer state sync via microtask to satisfy strict React effect rules
        queueMicrotask(() => {
          setLocaleState(saved);
          document.documentElement.lang = saved;
        });
      }
    } catch {
      // Ignore storage access errors in restricted browsers
    }
  }, []);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    try {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, next);
      document.documentElement.lang = next;
    } catch {
      // Ignore storage write errors
    }
  }, []);

  const tx = useCallback(
    (en: string, fr: string) => translateText(locale, en, fr),
    [locale]
  );

  const value = useMemo(
    () => ({ locale, setLocale, tx }),
    [locale, setLocale, tx]
  );

  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}
