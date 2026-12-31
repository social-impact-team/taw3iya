import { Check as Tick, Minus, ShieldCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useSettingsQuery, type SettingsData } from '@/app/api';
import type { Me } from '@/app/types';
import { toast, useApp } from '@/app/store';
import { Button, Check, errorText, Failed, Input, Skeleton } from '@/components/ui';
import { useT } from '@/i18n';
import type { ApiError } from '@/lib/http';
import { useMe, useSend } from '@/lib/hooks';
import { PageHead } from './shared';

export function SettingsPage() {
  const { t } = useT();
  const s = (k: string) => t(`admin.settings.${k}`);
  const { data, isLoading, error, refetch } = useSettingsQuery();
  const { me } = useMe();
  const { run, busy } = useSend();
  if (isLoading) return <Skeleton className="h-96" />;
  if (!data) return <Failed error={error} retry={refetch} />;
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const body: SettingsData = { registrationMode: f.get('mode') as 'auto' | 'manual', commentsEnabled: f.has('comments'), minimumAge: f.get('age') ? Number(f.get('age')) : null };
    await run({ url: '/admin/settings', method: 'PUT', data: body }, { tags: ['Settings', 'Config'], done: t('common.saved') });
  };
  return (
    <>
      <PageHead title={t('admin.nav.settings')} />
      <div className="grid gap-12 lg:grid-cols-2">
        <section><h2 className="mb-4 text-xl font-semibold">{s('site')}</h2><form onSubmit={submit} className="space-y-5">
          <fieldset><legend className="mb-1 text-sm font-medium">{s('registration')}</legend>{(['auto', 'manual'] as const).map((m) => <label key={m} className="flex min-h-11 cursor-pointer items-center gap-3"><input type="radio" name="mode" value={m} defaultChecked={data.registrationMode === m} className="size-5 accent-primary" />{s(m)}</label>)}</fieldset>
          <Check name="comments" defaultChecked={data.commentsEnabled} label={s('comments')} /><Input label={s('age')} name="age" type="number" min={5} max={21} defaultValue={data.minimumAge ?? ''} hint={s('ageHint')} /><Button type="submit" busy={busy}>{t('common.save')}</Button></form></section>
        <div className="space-y-12">
          <section><h2 className="mb-4 text-xl font-semibold">{s('security')}</h2>{me && <TwoFactor me={me} />}</section>
          <section><h2 className="mb-2 text-xl font-semibold">{s('services')}</h2><ul className="divide-y divide-line">{Object.entries(data.services).map(([k, on]) => <li key={k} className="py-3"><span className="flex items-center justify-between gap-3"><span className="font-medium">{s(k)}</span><span className={`flex items-center gap-1.5 ${on ? 'text-primary' : 'text-muted'}`}>{on ? <Tick size={18} /> : <Minus size={18} />}{s(on ? 'configured' : 'missing')}</span></span>{k === 'mlService' && <span className="text-sm text-muted">{s('mlNote')}</span>}</li>)}</ul></section>
        </div>
      </div>
    </>
  );
}
export function TwoFactor({ me }: { me: Me }) {
  const { t } = useT();
  const w = (k: string) => t(`admin.two.${k}`);
  const { run, busy } = useSend();
  const d = useApp();
  const [setup, setSetup] = useState<{ secret: string; qr: string }>();
  const [codes, setCodes] = useState<string[]>();
  const [err, setErr] = useState<ApiError>();
  if (codes) return <div><h3 className="text-lg font-semibold">{w('codes')}</h3><p className="mt-1 text-muted">{w('codesText')}</p><ul dir="ltr" className="my-4 grid grid-cols-2 gap-2 rounded-2xl bg-mint p-5 font-mono text-lg">{codes.map((c) => <li key={c}>{c}</li>)}</ul><div className="flex flex-wrap gap-2"><Button look="soft" onClick={() => navigator.clipboard.writeText(codes.join('\n')).then(() => d(toast(t('common.saved'))))}>{w('copy')}</Button><Button onClick={() => run({ url: '/me' }, { tags: ['Me'] })}>{w('done')}</Button></div></div>;
  if (me.twoFactor) return <p className="flex items-center gap-3 rounded-2xl bg-mint p-5 font-medium text-primary"><ShieldCheck />{w('on')}</p>;
  if (!setup) return <Button busy={busy} onClick={async () => { const r = await run({ url: '/auth/2fa/setup', method: 'POST' }); if (r.ok) setSetup(r.data); }}>{w('start')}</Button>;
  const enable = async (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); const r = await run({ url: '/auth/2fa/enable', method: 'POST', data: { code: String(new FormData(e.currentTarget).get('code')).replace(/\s/g, '') } }, { quiet: true }); if (r.ok) setCodes(r.data.recoveryCodes); else setErr(r.error); };
  return <form onSubmit={enable} className="space-y-4"><p>{w('scan')}</p><img src={setup.qr} alt="" width={220} height={220} className="rounded-xl border border-line" /><p className="text-muted">{w('manual')} <code dir="ltr" className="block text-ink [overflow-wrap:anywhere]">{setup.secret}</code></p><Input label={w('enter')} name="code" dir="ltr" inputMode="numeric" autoComplete="one-time-code" required pattern="\s*(\d\s*){6}" error={err && errorText(t, err)} /><Button type="submit" busy={busy}>{w('enable')}</Button></form>;
}
