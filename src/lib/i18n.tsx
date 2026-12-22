import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import arMessages from '../messages/ar.json';
import enMessages from '../messages/en.json';
import { Locale } from '../shared/types';
import { THEME_COLORS } from '../config/palette';

type Messages = typeof arMessages;
export type ThemeMode = 'light' | 'dark' | 'system';

interface I18nContextValue {
  locale: Locale;
  dir: 'rtl' | 'ltr';
  t: Messages;
  setLocale: (next: Locale) => void;
  theme: ThemeMode;
  resolvedDark: boolean;
  setTheme: (next: ThemeMode) => void;
}

const I18nContext = createContext<I18nContextValue | null>(null);

function detectInitialLocale(): Locale {
  if (typeof window === 'undefined') return 'ar';
  const pathSeg = window.location.pathname.split('/')[1];
  if (pathSeg === 'en' || pathSeg === 'ar') return pathSeg;
  const match = document.cookie.match(/(?:^|;\s*)wijaha_locale=(ar|en)/);
  if (match && (match[1] === 'ar' || match[1] === 'en')) return match[1];
  return 'ar';
}

/**
 * Appearance: «تلقائي» (follow the device) is the default; «نهاري» / «ليلي» are explicit choices kept in
 * localStorage['wijaha_theme'] ("system" | "light" | "dark"). index.html applies the same rule before first paint;
 * keep the two in step. Old values: "light"/"dark" were set only by a person's own click, so they are kept;
 * "auto" (or anything unknown) becomes "system".
 */
export const THEME_STORAGE_KEY = 'wijaha_theme';

function readStoredTheme(): ThemeMode {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // Storage blocked (private mode): follow the device.
  }
  return 'system';
}

function detectInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'system';
  return readStoredTheme();
}

function systemPrefersDark(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
}

/** Puts a resolved mode on <html> and the browser chrome (theme-color, color-scheme). */
export function applyThemeToDocument(theme: ThemeMode, isDark: boolean) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.classList.toggle('dark', isDark);
  // glisse reads the resolved mode from data-theme (the app's own CSS reads .dark).
  root.dataset.theme = isDark ? 'dark' : 'light';
  // «only» stops Safari's Adaptive Dark Mode from recolouring «نهاري» on a dark device.
  root.style.colorScheme = isDark ? 'dark' : 'only light';
  root.dataset.themePref = theme;
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((m) => {
    const media = m.getAttribute('media') || '';
    const forDark = media.includes('dark');
    // «تلقائي»: each tag keeps its own mode's colour and the browser picks by media; an explicit choice wins both.
    m.content = theme === 'system' ? THEME_COLORS[forDark ? 'dark' : 'light'] : THEME_COLORS[isDark ? 'dark' : 'light'];
  });
}

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(detectInitialLocale);
  const [theme, setThemeState] = useState<ThemeMode>(detectInitialTheme);
  const [resolvedDark, setResolvedDark] = useState<boolean>(() => {
    const initial = detectInitialTheme();
    return initial === 'dark' || (initial === 'system' && systemPrefersDark());
  });

  const setLocale = (next: Locale) => {
    setLocaleState(next);
    document.cookie = `wijaha_locale=${next}; path=/; max-age=31536000; SameSite=Lax`;
  };

  const setTheme = (next: ThemeMode) => {
    setThemeState(next);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Storage blocked: the choice lasts for this visit only.
    }
  };

  useEffect(() => {
    const dir = locale === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.lang = locale;
    document.documentElement.dir = dir;
  }, [locale]);

  useEffect(() => {
    const applyTheme = () => {
      const isDark = theme === 'dark' || (theme === 'system' && systemPrefersDark());
      setResolvedDark(isDark);
      applyThemeToDocument(theme, isDark);
    };
    applyTheme();
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', applyTheme);
    // Another tab changed the choice.
    const onStorage = (e: StorageEvent) => {
      if (e.key === THEME_STORAGE_KEY) setThemeState(readStoredTheme());
    };
    window.addEventListener('storage', onStorage);
    return () => {
      mq.removeEventListener('change', applyTheme);
      window.removeEventListener('storage', onStorage);
    };
  }, [theme]);

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      dir: locale === 'ar' ? 'rtl' : 'ltr',
      t: locale === 'ar' ? arMessages : enMessages,
      setLocale,
      theme,
      resolvedDark,
      setTheme,
    }),
    [locale, theme, resolvedDark],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error('useI18n must be used within I18nProvider');
  }
  return ctx;
}
