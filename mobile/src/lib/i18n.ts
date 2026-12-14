import { getLocales } from 'expo-localization';
import { I18n } from 'i18n-js';

import { ar } from '../locales/ar';
import { en } from '../locales/en';
import { useApp } from './store';

export const i18n = new I18n({ en, ar });
i18n.enableFallback = true;
i18n.defaultLocale = 'en';

const deviceLang = () => (getLocales()[0]?.languageCode === 'ar' ? 'ar' : 'en');

export function currentLanguage(): 'en' | 'ar' {
  const pref = useApp.getState().settings.language;
  return pref === 'system' ? deviceLang() : pref;
}

export function applyLanguage() {
  i18n.locale = currentLanguage();
}

export type TKey = keyof typeof en;
export const t = (key: TKey, opts?: Record<string, unknown>) => i18n.t(key, opts);

// One translator per language. Its identity changes with the language, so memoized
// components (React Compiler) re-render their strings when the language switches.
const translators = {
  en: (key: TKey, opts?: Record<string, unknown>) => i18n.t(key, { ...opts, locale: 'en' }),
  ar: (key: TKey, opts?: Record<string, unknown>) => i18n.t(key, { ...opts, locale: 'ar' }),
};

/** Subscribes the component to language changes and returns t + rtl flag. */
export function useT() {
  const pref = useApp((s) => s.settings.language);
  const lang = pref === 'system' ? deviceLang() : pref;
  i18n.locale = lang;
  return { t: translators[lang], lang, rtl: lang === 'ar' };
}
