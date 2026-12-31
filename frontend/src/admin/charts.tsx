import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useT } from '@/i18n';
import { date, num } from '@/lib/format';

// Validated for colour-blind separation and contrast on white. Order is fixed; a colour always means the same series.
export const SERIES = { a: '#00897B', b: '#C2410C', c: '#4338CA', d: '#A16207' };
const axis = { fontSize: 13, fill: '#4b6b67' };
export interface Line_ { key: string; label: string; color: string }
type Row = { day: string } & Record<string, number | string | null>;
const day = (d: unknown, l: string) => date(`${d}T12:00:00`, l, { day: 'numeric', month: 'short' });

export function Trend({ rows, lines, title }: { rows: object[]; lines: Line_[]; title: string }) {
  const { t, lang } = useT();
  const data = rows as Row[];
  const rtl = lang === 'ar';
  return (
    <figure className="min-w-0">
      <figcaption className="mb-3 flex flex-wrap items-baseline justify-between gap-x-5 gap-y-1"><span className="font-semibold">{title}</span>{lines.length > 1 && <span className="flex flex-wrap gap-x-4 text-sm">{lines.map((l) => <span key={l.key} className="flex items-center gap-1.5"><span className="h-0.5 w-4 rounded" style={{ background: l.color }} />{l.label}</span>)}</span>}</figcaption>
      <div dir="ltr" className="h-60" aria-hidden>
        <ResponsiveContainer><LineChart accessibilityLayer={false} data={data} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="#dfebe7" />
          <XAxis dataKey="day" reversed={rtl} tickFormatter={(d) => day(d, lang)} tick={axis} tickLine={false} axisLine={{ stroke: '#bcd2cb' }} minTickGap={36} />
          <YAxis orientation={rtl ? 'right' : 'left'} width={44} allowDecimals={false} tick={axis} tickLine={false} axisLine={false} tickFormatter={(v) => num(Number(v), lang)} />
          <Tooltip cursor={{ stroke: '#7fa49c' }} isAnimationActive={false} content={({ active, payload, label }) => active && payload?.length ? <div dir={rtl ? 'rtl' : 'ltr'} className="rounded-xl bg-ink px-3 py-2 text-sm text-white shadow-lg"><p className="text-white/80">{day(label, lang)}</p>{payload.map((p) => { const l = lines.find((x) => x.key === p.dataKey)!; return <p key={l.key} className="flex items-center gap-2"><span className="h-0.5 w-3 rounded bg-current" style={{ color: lines.length > 1 ? l.color : '#2dd4bf', filter: lines.length > 1 ? 'brightness(1.7)' : undefined }} /><strong>{num(Number(p.value), lang)}</strong>{l.label}</p>; })}</div> : null} />
          {lines.map((l) => <Line key={l.key} dataKey={l.key} stroke={l.color} strokeWidth={2} strokeLinecap="round" dot={data.length === 1 ? { r: 4 } : false} activeDot={{ r: 5, stroke: '#fff', strokeWidth: 2 }} isAnimationActive={false} />)}
        </LineChart></ResponsiveContainer>
      </div>
      <details className="mt-2 text-sm"><summary className="inline-block min-h-8 font-medium text-primary">{t('admin.analytics.table')}</summary><div className="max-h-72 overflow-auto"><table className="w-full"><thead><tr><th scope="col" className="py-1 text-start font-medium">{t('admin.analytics.day')}</th>{lines.map((l) => <th key={l.key} scope="col" className="py-1 text-end font-medium">{l.label}</th>)}</tr></thead><tbody>{data.map((r) => <tr key={r.day} className="border-t border-line"><td className="py-1">{day(r.day, lang)}</td>{lines.map((l) => <td key={l.key} className="py-1 text-end tabular-nums">{num(Number(r[l.key] ?? 0), lang)}</td>)}</tr>)}</tbody></table></div></details>
    </figure>
  );
}
/** One measure, so one colour: the names carry identity. Values sit at the bar ends. */
export function Bars({ rows, title }: { rows: { id: string; label: string; value: number }[]; title: string }) {
  const { lang } = useT();
  const max = Math.max(1, ...rows.map((r) => r.value));
  return <figure><figcaption className="mb-3 font-semibold">{title}</figcaption><ul className="space-y-2.5">{rows.map((r) => <li key={r.id} className="grid grid-cols-[minmax(0,9rem)_1fr] items-center gap-3"><bdi className="truncate text-sm" title={r.label}>{r.label}</bdi><span className="flex items-center gap-2"><span className="h-5 rounded-e" style={{ width: `${(r.value / max) * 85}%`, minWidth: r.value ? 3 : 0, background: SERIES.a }} /><span className="text-sm font-medium tabular-nums">{num(r.value, lang)}</span></span></li>)}</ul></figure>;
}
export function Stat({ label, value, note, tone }: { label: string; value: string; note?: string; tone?: 'good' | 'bad' }) {
  return <div className="min-w-0"><p className="text-sm text-muted">{label}</p><p className="mt-0.5 text-3xl font-bold tabular-nums">{value}</p>{note && <p className={`mt-0.5 text-sm ${tone === 'good' ? 'text-primary' : tone === 'bad' ? 'text-danger' : 'text-muted'}`}>{note}</p>}</div>;
}
