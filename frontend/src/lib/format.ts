import type { Lang } from '@shared';

const tag = (l: string) => (l === 'ar' ? 'ar-u-nu-latn' : 'fr');
export const num = (n: number, l: string) => new Intl.NumberFormat(tag(l), { notation: Math.abs(n) >= 10_000 ? 'compact' : 'standard', maximumFractionDigits: 1 }).format(n);
export const pct = (n: number | null, l: string) => (n === null ? '–' : new Intl.NumberFormat(tag(l), { style: 'percent', maximumFractionDigits: 1 }).format(n));
export const date = (d: string | Date, l: string, o: Intl.DateTimeFormatOptions = { dateStyle: 'medium' }) => new Intl.DateTimeFormat(tag(l), o).format(new Date(d));
export const dateTime = (d: string | Date, l: string) => date(d, l, { dateStyle: 'medium', timeStyle: 'short' });
export function ago(d: string, l: string) {
  const s = (new Date(d).getTime() - Date.now()) / 1000;
  const abs = Math.abs(s);
  if (abs > 6 * 86400) return date(d, l);
  const [v, u] = abs < 3600 ? [s / 60, 'minute'] : abs < 86400 ? [s / 3600, 'hour'] : [s / 86400, 'day'];
  return new Intl.RelativeTimeFormat(tag(l), { numeric: 'auto' }).format(Math.round(v as number), u as Intl.RelativeTimeFormatUnit);
}
export const pick = (v: { ar: string; fr: string } | null | undefined, l: string) => (v ? v[l as Lang] || v.fr || v.ar : '');
/** Asks Cloudinary for a suitably sized modern format; local development images are used as they are. */
export const img = (url: string, width: number) => url.replace('/image/upload/', `/image/upload/f_auto,q_auto,c_limit,w_${width}/`);
export const srcSet = (url: string) => (url.includes('/image/upload/') ? [480, 800, 1200].map((w) => `${img(url, w)} ${w}w`).join(', ') : undefined);
