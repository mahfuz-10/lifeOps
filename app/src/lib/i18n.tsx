import { createContext, Fragment, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

// Two languages, English first. Every string is written next to its translation:
//   tr('প্ল্যান দেখুন', 'View plan')
// so a screen never shows a missing key, and both versions are reviewed together.

export type Lang = 'en' | 'bn';
export type Theme = 'system' | 'dark' | 'light';

const PREFS = 'lifeops.prefs';

interface Prefs {
  lang: Lang;
  theme: Theme;
  notify: boolean;
}

function loadPrefs(): Prefs {
  const base: Prefs = { lang: 'en', theme: 'system', notify: false };
  try {
    const raw = localStorage.getItem(PREFS);
    const v = raw ? (JSON.parse(raw) as Partial<Prefs> | null) : null;
    if (v && typeof v === 'object') {
      // keep only values we understand, so a damaged entry can't break the app
      return {
        lang: v.lang === 'bn' || v.lang === 'en' ? v.lang : base.lang,
        theme: v.theme === 'dark' || v.theme === 'light' || v.theme === 'system' ? v.theme : base.theme,
        notify: typeof v.notify === 'boolean' ? v.notify : base.notify,
      };
    }
  } catch {
    /* blocked storage → defaults */
  }
  return base;
}

let prefs: Prefs = loadPrefs();

/** Current language, readable outside React (formatters, seed data). */
export const getLang = (): Lang => prefs.lang;
export const isBn = (): boolean => prefs.lang === 'bn';

/** Pick the string for the current language. */
export const tr = (bn: string, en: string): string => (prefs.lang === 'bn' ? bn : en);

/** Theme the page should use right now ("system" resolved). */
export function resolvedTheme(t: Theme = prefs.theme): 'dark' | 'light' {
  if (t !== 'system') return t;
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

/** Sets lang, theme and the browser bar colour. Crisis screens are always dark. */
export function applyDocument() {
  const root = document.documentElement;
  root.lang = prefs.lang;
  const theme = resolvedTheme();
  root.dataset.theme = theme;
  const crisis = root.dataset.mode === 'crisis';
  const look = crisis ? 'dark' : theme;
  document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', look);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', crisis ? '#0D0609' : theme === 'light' ? '#F4F3FA' : '#06070F');
}
if (typeof document !== 'undefined') applyDocument();

interface Ctx extends Prefs {
  setLang: (l: Lang) => void;
  setTheme: (t: Theme) => void;
  setNotify: (on: boolean) => void;
}
const PrefsCtx = createContext<Ctx | null>(null);

/**
 * Holds language/theme/notification preferences. A language change remounts the
 * tree below it (key), so every string and formatter re-reads the new language.
 */
export function PrefsProvider({ children, onLang }: { children: ReactNode; onLang?: (l: Lang) => void }) {
  const [p, setP] = useState<Prefs>(prefs);

  const update = useCallback((patch: Partial<Prefs>) => {
    prefs = { ...prefs, ...patch };
    try {
      localStorage.setItem(PREFS, JSON.stringify(prefs));
    } catch {
      /* in-memory only */
    }
    applyDocument();
    setP(prefs);
  }, []);

  // follow the OS when theme is "system"
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: light)');
    if (!mq) return;
    const on = () => applyDocument();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);

  const value: Ctx = {
    ...p,
    setLang: (lang) => {
      if (lang === prefs.lang) return;
      update({ lang });
      onLang?.(lang);
    },
    setTheme: (theme) => update({ theme }),
    setNotify: (notify) => update({ notify }),
  };

  return (
    <PrefsCtx.Provider value={value}>
      <Fragment key={p.lang}>{children}</Fragment>
    </PrefsCtx.Provider>
  );
}

export function usePrefs(): Ctx {
  const v = useContext(PrefsCtx);
  if (!v) throw new Error('usePrefs outside PrefsProvider');
  return v;
}

/** Brand line, in one place. */
export const slogan = () => tr('নোটিশ থেকে সমাধান', 'From notice to done');
