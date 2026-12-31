import { env } from '../config/env';

const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: env.ANALYTICS_TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const full = new Intl.DateTimeFormat('en-US', { timeZone: env.ANALYTICS_TZ, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });

/** Calendar day (YYYY-MM-DD) in the analytics time zone. */
export const dayOf = (d: Date) => fmt.format(d);
export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
export function daysBetween(from: string, to: string) {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}
const offset = (t: number) => {
  const p = Object.fromEntries(full.formatToParts(t).map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(t / 1000) * 1000;
};
/** The instant a calendar day begins, correct across daylight-saving changes. */
export function startOfDay(day: string) {
  const wall = Date.parse(`${day}T00:00:00Z`);
  let t = wall - offset(wall);
  t = wall - offset(t);
  return new Date(t);
}
