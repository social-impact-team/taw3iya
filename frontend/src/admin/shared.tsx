import { Loader2, X } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { LIMITS } from '@shared';
import { toast, useApp } from '@/app/store';
import { errorText } from '@/components/ui';
import { useT } from '@/i18n';
import { img } from '@/lib/format';
import { request } from '@/lib/http';
import { useTitle } from '@/lib/hooks';

export function PageHead({ title, children }: { title: string; children?: ReactNode }) { useTitle(title); return <div className="mb-6 flex flex-wrap items-center justify-between gap-3"><h1 className="text-2xl font-bold sm:text-3xl">{title}</h1>{children && <div className="flex flex-wrap gap-2">{children}</div>}</div>; }
/** Filters live in the address, so a view can be bookmarked and survives Back. */
export function useParamsState(defaults: Record<string, string> = {}) {
  const [sp, setSp] = useSearchParams();
  const get = (k: string) => sp.get(k) ?? defaults[k] ?? '';
  const set = (o: Record<string, string | number>) => setSp((p) => { if (!('page' in o)) p.delete('page'); for (const [k, v] of Object.entries(o)) { if (v && String(v) !== defaults[k]) p.set(k, String(v)); else p.delete(k); } return p; }, { replace: !('page' in o) });
  return { get, set, page: Number(sp.get('page') ?? 1) || 1 };
}
export const compact = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== '' && v !== undefined && v !== null));
export function Filter({ label, value, onChange, children, className = '' }: { label: string; value: string; onChange: (v: string) => void; children: ReactNode; className?: string }) {
  return <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={`min-h-11 min-w-0 rounded-xl border border-[#7fa49c] bg-white px-3 ${className}`}>{children}</select>;
}
export function SearchFilter({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return <form role="search" className="min-w-0 flex-1 basis-56" onSubmit={(e) => { e.preventDefault(); onChange(String(new FormData(e.currentTarget).get('q')).trim()); }}><input key={value} name="q" type="search" defaultValue={value} onBlur={(e) => e.target.value.trim() !== value && onChange(e.target.value.trim())} aria-label={label} placeholder={label} maxLength={100} className="min-h-11 w-full rounded-xl border border-[#7fa49c] px-3.5 placeholder:text-muted" /></form>;
}
export interface Col<T> { head: string; cell: (row: T) => ReactNode; end?: boolean; main?: boolean }
/** A table on wide screens; on phones each row becomes a labelled block. */
export function Table<T extends { id: string }>({ rows, cols, caption, dim }: { rows: T[]; cols: Col<T>[]; caption: string; dim?: boolean }) {
  return (
    <table className={`w-full border-collapse text-start transition-opacity ${dim ? 'opacity-60' : ''}`}>
      <caption className="sr-only">{caption}</caption>
      <thead className="max-md:sr-only"><tr className="border-b border-line text-sm text-muted">{cols.map((c, i) => <th key={i} scope="col" className={`px-2 py-2.5 font-medium ${c.end ? 'text-end' : 'text-start'}`}>{c.head}</th>)}</tr></thead>
      <tbody>{rows.map((r) => <tr key={r.id} className="border-b border-line align-middle hover:bg-mint/50 max-md:block max-md:py-3">{cols.map((c, i) => <td key={i} className={`px-2 py-3 max-md:flex max-md:items-baseline max-md:gap-3 max-md:px-0 max-md:py-1 ${c.end ? 'md:text-end' : ''}`}>{!c.main && c.head && <span aria-hidden className="w-28 shrink-0 text-sm text-muted md:hidden">{c.head}</span>}<div className="min-w-0 max-md:flex-1">{c.cell(r)}</div></td>)}</tr>)}</tbody>
    </table>
  );
}
export interface Upload { mediaId: string; url: string; width: number; height: number }
export function useUpload() {
  const [busy, setBusy] = useState(0);
  const d = useApp();
  const { t } = useT();
  const upload = async (file: File): Promise<Upload | null> => {
    const fail = (code: string) => { d(toast(`${file.name} : ${errorText(t, { code })}`, 'error')); return null; };
    if (file.size > LIMITS.imageBytes) return fail('FILE_TOO_LARGE');
    const data = new FormData();
    data.append('image', file);
    setBusy((n) => n + 1);
    const r = await request<Upload>({ url: '/admin/media', method: 'POST', data, timeout: 90_000 });
    setBusy((n) => n - 1);
    return r.error ? fail(r.error.code) : r.data!;
  };
  return { upload, busy: busy > 0 };
}
export function FileButton({ label, multiple, busy, onFiles }: { label: string; multiple?: boolean; busy: boolean; onFiles: (f: File[]) => void }) {
  const id = useId();
  return <span className="inline-block"><input id={id} type="file" accept="image/jpeg,image/png,image/webp" multiple={multiple} disabled={busy} className="peer sr-only" onChange={(e) => { onFiles([...(e.target.files ?? [])]); e.target.value = ''; }} /><label htmlFor={id} className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl bg-mint px-5 font-medium text-primary outline-offset-2 hover:bg-line peer-focus-visible:outline-3 peer-focus-visible:outline-primary peer-disabled:opacity-55">{busy && <Loader2 size={18} className="animate-spin" />}{label}</label></span>;
}
export function OneImage({ value, onChange }: { value: Upload | null; onChange: (v: Upload | null) => void }) {
  const { t } = useT();
  const { upload, busy } = useUpload();
  return <div><p className="mb-1.5 text-sm font-medium">{t('admin.categories.image')} <span className="font-normal text-muted">({t('common.optional')})</span></p><div className="flex items-center gap-3">{value && <span className="relative"><img src={img(value.url, 200)} alt="" className="size-20 rounded-xl object-cover" /><button type="button" aria-label={t('admin.posts.remove')} onClick={() => onChange(null)} className="absolute -end-2 -top-2 flex size-8 items-center justify-center rounded-full bg-ink text-white"><X size={16} /></button></span>}<FileButton label={t('admin.posts.addImages')} busy={busy} onFiles={async ([f]) => { const u = f && (await upload(f)); if (u) onChange(u); }} /></div></div>;
}
