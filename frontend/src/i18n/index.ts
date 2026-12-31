import i18n from 'i18next';
import { initReactI18next, useTranslation } from 'react-i18next';
import { LANGS, type Lang } from '@shared';
import { ar } from './ar';
import { fr } from './fr';

const KEY = 'taw3iya.lang';
const stored = localStorage.getItem(KEY);
const initial: Lang = LANGS.includes(stored as Lang) ? (stored as Lang) : 'ar';
const apply = (l: string) => { document.documentElement.lang = l; document.documentElement.dir = l === 'ar' ? 'rtl' : 'ltr'; };

void i18n.use(initReactI18next).init({ resources: { ar: { translation: ar }, fr: { translation: fr } }, lng: initial, fallbackLng: 'fr', interpolation: { escapeValue: false }, returnNull: false, initAsync: false });
apply(initial);
i18n.on('languageChanged', (l) => { localStorage.setItem(KEY, l); apply(l); });
export const setLang = (l: Lang) => void i18n.changeLanguage(l);
export function useT() { const { t, i18n: i } = useTranslation(); return { t: t as unknown as (k: string, o?: Record<string, unknown>) => string, lang: i.language as Lang }; }
export default i18n;
