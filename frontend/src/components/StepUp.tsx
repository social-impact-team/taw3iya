import { useEffect, useRef, useState, type FormEvent } from 'react';
import { onStepUp, request, type ApiError } from '@/lib/http';
import { useT } from '@/i18n';
import { Button, Dialog, errorText, PasswordInput } from './ui';

/** Asks for the password when the server requires it, then lets the original request continue. */
export function StepUp() {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<ApiError>();
  const [busy, setBusy] = useState(false);
  const answer = useRef<(ok: boolean) => void>(null);
  const waiting = useRef<Promise<boolean>>(null);
  useEffect(() => onStepUp(() => (waiting.current ??= new Promise<boolean>((r) => { answer.current = r; setError(undefined); setOpen(true); }))), []);
  const finish = (ok: boolean) => { setOpen(false); waiting.current = null; answer.current?.(ok); };
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const password = String(new FormData(e.currentTarget).get('password'));
    setBusy(true);
    const r = await request({ url: '/auth/step-up', method: 'POST', data: { password } });
    setBusy(false);
    if (r.error) setError(r.error); else finish(true);
  };
  if (!open) return null;
  return (
    <Dialog title={t('auth.stepTitle')} onClose={() => finish(false)}>
      <form onSubmit={submit}><p className="mb-4 text-muted">{t('auth.stepText')}</p>
        <PasswordInput label={t('auth.password')} name="password" autoComplete="current-password" autoFocus required error={error && errorText(t, error)} />
        <div className="mt-6 flex justify-end gap-2"><Button look="ghost" onClick={() => finish(false)}>{t('common.cancel')}</Button><Button type="submit" busy={busy}>{t('common.confirm')}</Button></div>
      </form>
    </Dialog>
  );
}
