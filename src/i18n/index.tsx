import React, { createContext, useContext, useEffect, useState } from 'react';
import { APP_CONFIG, APP_NAME, APP_NAME_TA, STORAGE_KEYS } from '../config';
import type { Language } from '../types';
import en from './en.json';
import ta from './ta.json';

type Dict = Record<string, string>;
const DICTS: Record<Language, Dict> = { en, ta };

interface I18nValue {
  lang: Language;
  setLang: (lang: Language) => void;
  toggleLang: () => void;
  t: (key: string, vars?: Record<string, string | number>) => string;
  appName: string;
}

const I18nContext = createContext<I18nValue | null>(null);

function readInitialLang(): Language {
  try {
    const saved = localStorage.getItem(STORAGE_KEYS.language);
    if (saved === 'en' || saved === 'ta') return saved;
  } catch {
    // ignore storage errors
  }
  return APP_CONFIG.localeDefault;
}

export const I18nProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<Language>(readInitialLang);

  const setLang = (next: Language) => {
    setLangState(next);
    try {
      localStorage.setItem(STORAGE_KEYS.language, next);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    document.documentElement.lang = lang;
    const label = lang === 'ta' ? APP_NAME_TA : APP_NAME;
    document.title = `${label} — ${DICTS[lang]['app.tagline'] || ''}`;
  }, [lang]);

  const appName = lang === 'ta' ? APP_NAME_TA : APP_NAME;

  const t = (key: string, vars?: Record<string, string | number>) => {
    let text = DICTS[lang][key] ?? DICTS.en[key] ?? key;
    const allVars: Record<string, string | number> = { appName, ...vars };
    for (const [k, v] of Object.entries(allVars)) {
      text = text.replaceAll(`{{${k}}}`, String(v));
    }
    return text;
  };

  return (
    <I18nContext.Provider value={{ lang, setLang, toggleLang: () => setLang(lang === 'en' ? 'ta' : 'en'), t, appName }}>
      {children}
    </I18nContext.Provider>
  );
};

export function useI18n(): I18nValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider');
  return ctx;
}
