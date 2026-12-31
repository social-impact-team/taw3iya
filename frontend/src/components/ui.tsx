import { AlertTriangle, CheckCircle2, Eye, EyeOff, Inbox, Loader2, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import type { ApiError } from '@/lib/http';
import { dismiss, useApp, useAppSelector } from '@/app/store';
import { useT } from '@/i18n';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

type Look = 'primary' | 'soft' | 'ghost' | 'danger' | 'accent';
const looks: Record<Look, string> = {
  primary: 'bg-primary text-white hover:bg-primary-deep', soft: 'bg-mint text-primary hover:bg-line', ghost: 'text-ink hover:bg-mint',
  danger: 'bg-danger text-white hover:brightness-90', accent: 'bg-turquoise text-ink hover:brightness-95',
};
export const buttonClass = (look: Look = 'primary', small = false) => cx('inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-colors disabled:opacity-55', small ? 'min-h-9 px-3 text-sm' : 'min-h-11 px-5', looks[look]);
export function Button({ look, small, busy, children, className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { look?: Look; small?: boolean; busy?: boolean }) {
  return <button type="button" {...p} disabled={p.disabled || busy} aria-busy={busy || undefined} className={cx(buttonClass(look, small), className)}>{busy && <Loader2 size={18} className="animate-spin" aria-hidden />}{children}</button>;
}
export function IconButton({ label, children, className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return <button type="button" aria-label={label} title={label} {...p} className={cx('inline-flex size-11 shrink-0 items-center justify-center rounded-full text-ink transition-colors hover:bg-mint disabled:opacity-40', className)}>{children}</button>;
}

const control = 'w-full rounded-xl border border-[#7fa49c] bg-white px-3.5 py-2.5 text-base text-ink placeholder:text-muted aria-invalid:border-danger';
interface FieldProps { label: ReactNode; hint?: ReactNode; error?: string; hideLabel?: boolean; className?: string }
function Field({ label, hint, error, hideLabel, className, children }: FieldProps & { children: (a: { id: string; 'aria-describedby'?: string; 'aria-invalid'?: true }) => ReactNode }) {
  const id = useId();
  return (
    <div className={cx('min-w-0', className)}>
      <label htmlFor={id} className={hideLabel ? 'sr-only' : 'mb-1.5 block text-sm font-medium'}>{label}</label>
      {children({ id, 'aria-describedby': hint || error ? `${id}-d` : undefined, 'aria-invalid': error ? true : undefined })}
      {(hint || error) && <p id={`${id}-d`} className={cx('mt-1.5 text-sm', error ? 'text-danger' : 'text-muted')}>{error || hint}</p>}
    </div>
  );
}
export function Input({ label, hint, error, hideLabel, className, ...p }: FieldProps & InputHTMLAttributes<HTMLInputElement>) {
  return <Field {...{ label, hint, error, hideLabel, className }}>{(a) => <input {...p} {...a} className={control} />}</Field>;
}
export function TextArea({ label, hint, error, hideLabel, className, ...p }: FieldProps & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <Field {...{ label, hint, error, hideLabel, className }}>{(a) => <textarea {...p} {...a} className={cx(control, 'field-sizing-content min-h-24')} />}</Field>;
}
export function Select({ label, hint, error, hideLabel, className, children, ...p }: FieldProps & SelectHTMLAttributes<HTMLSelectElement>) {
  return <Field {...{ label, hint, error, hideLabel, className }}>{(a) => <select {...p} {...a} className={cx(control, 'min-h-11')}>{children}</select>}</Field>;
}
export function PasswordInput(p: FieldProps & InputHTMLAttributes<HTMLInputElement>) {
  const { t } = useT();
  const [show, setShow] = useState(false);
  const { label, hint, error, hideLabel, className, ...rest } = p;
  return (
    <Field {...{ label, hint, error, hideLabel, className }}>{(a) => (
      <div className="relative">
        <input dir="ltr" {...rest} {...a} type={show ? 'text' : 'password'} className={cx(control, 'pe-12 rtl:text-right')} />
        <button type="button" aria-label={t(show ? 'auth.hide' : 'auth.show')} onClick={() => setShow(!show)} className="absolute inset-y-0 end-0 flex w-12 items-center justify-center text-muted">{show ? <EyeOff size={20} /> : <Eye size={20} />}</button>
      </div>)}
    </Field>
  );
}
export function Check({ label, hint, ...p }: { label: ReactNode; hint?: ReactNode } & InputHTMLAttributes<HTMLInputElement>) {
  return <label className="flex min-h-11 cursor-pointer items-start gap-3 py-2"><input type="checkbox" {...p} className="mt-0.5 size-5 shrink-0 accent-primary" /><span>{label}{hint && <span className="block text-sm text-muted">{hint}</span>}</span></label>;
}

export function Dialog({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const { t } = useT();
  const id = useId();
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close(); }, []);
  return (
    <dialog ref={ref} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose(); }} onMouseDown={(e) => { if (e.target === ref.current) onClose(); }}
      className={cx('m-auto max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-2xl bg-white p-0 text-ink backdrop:bg-ink/55 open:animate-rise', wide ? 'max-w-2xl' : 'max-w-md')}>
      <div className="p-5 sm:p-6">
        <div className="mb-4 flex items-start justify-between gap-3"><h2 id={id} className="text-xl font-semibold">{title}</h2><IconButton label={t('common.close')} onClick={onClose} className="-me-2 -mt-2"><X size={20} /></IconButton></div>
        {children}
      </div>
    </dialog>
  );
}
export function Confirm({ title, text, action, danger = true, busy, onClose, onConfirm, children }: { title: string; text?: string; action: string; danger?: boolean; busy?: boolean; onClose: () => void; onConfirm: () => void; children?: ReactNode }) {
  const { t } = useT();
  return (
    <Dialog title={title} onClose={onClose}>
      {text && <p className="text-muted">{text}</p>}
      {children}
      <div className="mt-6 flex flex-wrap justify-end gap-2"><Button look="ghost" onClick={onClose}>{t('common.cancel')}</Button><Button look={danger ? 'danger' : 'primary'} busy={busy} onClick={onConfirm}>{action}</Button></div>
    </Dialog>
  );
}
export function Toasts() {
  const items = useAppSelector((s) => s.toasts);
  const box = useRef<HTMLDivElement>(null);
  // Shown again on each message, so it is always above any open dialog.
  useEffect(() => { const b = box.current; if (b?.showPopover) { if (b.matches(':popover-open')) b.hidePopover(); if (items.length) b.showPopover(); } }, [items]);
  return <div ref={box} popover="manual" aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-20 top-auto m-0 w-auto flex-col items-center gap-2 overflow-visible border-0 bg-transparent p-0 open:flex lg:bottom-6">{items.map((x) => <ToastRow key={x.id} {...x} />)}</div>;
}
function ToastRow({ id, kind, text }: { id: number; kind: 'ok' | 'error'; text: string }) {
  const d = useApp();
  useEffect(() => { const h = setTimeout(() => d(dismiss(id)), kind === 'error' ? 7000 : 3500); return () => clearTimeout(h); }, [d, id, kind]);
  return <div className={cx('pointer-events-auto flex max-w-md animate-rise items-center gap-3 rounded-xl px-4 py-3 text-white shadow-lg', kind === 'error' ? 'bg-danger' : 'bg-ink')}>{kind === 'error' ? <AlertTriangle size={20} className="shrink-0" /> : <CheckCircle2 size={20} className="shrink-0 text-turquoise" />}<span>{text}</span></div>;
}

export const Skeleton = ({ className }: { className?: string }) => <div aria-hidden className={cx('animate-pulse rounded-xl bg-line/70', className)} />;
export function Empty({ title, text, children, page }: { title: string; /** The whole page, so its title is the main heading. */ page?: boolean; text?: string; children?: ReactNode }) {
  const H = page ? 'h1' : 'h2';
  return <div className="flex flex-col items-center px-4 py-14 text-center"><Inbox size={36} strokeWidth={1.5} className="text-primary" aria-hidden /><H className="mt-3 text-lg font-semibold">{title}</H>{text && <p className="mt-1 max-w-sm text-muted">{text}</p>}{children && <div className="mt-5">{children}</div>}</div>;
}
export function Failed({ error, retry }: { error?: unknown; retry?: () => void }) {
  const { t } = useT();
  return <div role="alert" className="flex flex-col items-center px-4 py-14 text-center"><AlertTriangle size={36} strokeWidth={1.5} className="text-danger" aria-hidden /><h2 className="mt-3 text-lg font-semibold">{t('errors.title')}</h2><p className="mt-1 text-muted">{errorText(t, error)}</p>{retry && <Button look="soft" className="mt-5" onClick={retry}>{t('common.retry')}</Button>}</div>;
}
export function errorText(t: (k: string, o?: Record<string, unknown>) => string, e: unknown) {
  const err = e as ApiError | undefined;
  const base = t(`errors.${err?.code ?? 'INTERNAL_ERROR'}`, { defaultValue: t('errors.INTERNAL_ERROR') });
  return err?.code === 'ACCOUNT_BANNED' && err.details?.reason ? `${base} ${t('status.reason', { reason: err.details.reason })}` : base;
}
/** Messages next to the fields the server refused. */
export const fieldError = (t: (k: string) => string, e: ApiError | undefined, path: string) => {
  const d = Array.isArray(e?.details) ? e.details.find((x: { path: string }) => x.path === path || x.path.startsWith(`${path}.`)) : undefined;
  return d ? t(d.code === 'too_common' ? 'errors.too_common' : 'errors.field') : undefined;
};
const tones = { good: 'bg-mint text-primary', warn: 'bg-warn-soft text-warn', bad: 'bg-danger-soft text-danger', plain: 'bg-[#eef2f1] text-ink' };
export const Badge = ({ tone = 'plain', children }: { tone?: keyof typeof tones; children: ReactNode }) => <span className={cx('inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-sm font-medium', tones[tone])}>{children}</span>;
export function Pager({ page, pages, onPage }: { page: number; pages: number; onPage: (n: number) => void }) {
  const { t } = useT();
  if (pages <= 1) return null;
  return <nav className="mt-5 flex items-center justify-center gap-3"><Button look="soft" small disabled={page <= 1} onClick={() => onPage(page - 1)}>{t('common.previous')}</Button><span className="text-sm">{t('common.page', { page, pages })}</span><Button look="soft" small disabled={page >= pages} onClick={() => onPage(page + 1)}>{t('common.next')}</Button></nav>;
}
