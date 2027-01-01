import { LogOut, Settings2 } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router';
import type { Lang } from '@shared';
import { useStatusQuery } from '@/app/api';
import type { Me } from '@/app/types';
import { Badge, Button, buttonClass, Confirm, errorText, fieldError, Input, PasswordInput, Select } from '@/components/ui';
import { setLang, useT } from '@/i18n';
import type { ApiError } from '@/lib/http';
import { date, dateTime } from '@/lib/format';
import { useLogout, useSend, useSessionChange, useTitle } from '@/lib/hooks';

const Section = ({ title, children }: { title: string; children: ReactNode }) => <section className="border-t border-line py-7"><h2 className="mb-4 text-xl font-semibold">{title}</h2>{children}</section>;
export const stateTone = { active: 'good', pending: 'warn', invited: 'warn', suspended: 'bad', banned: 'bad', rejected: 'bad' } as const;

export function Restricted({ me }: { me: Me }) {
  const { t, lang } = useT();
  const { data } = useStatusQuery();
  const logout = useLogout();
  useTitle(t('status.title'));
  return (
    <div className="mx-auto max-w-lg px-4 py-8 sm:px-0">
      <h1 className="mb-3 text-3xl font-bold">{t('status.title')}</h1><Badge tone={stateTone[me.state]}>{t(`status.${me.state}`)}</Badge>
      <p className="mt-4 text-lg">{me.state === 'suspended' ? data?.suspension && t('status.suspendedText', { date: dateTime(data.suspension.endsAt, lang) }) : t(`status.${me.state}Text`)}</p>
      {data?.suspension && <p dir="auto" className="mt-2">{t('status.reason', { reason: data.suspension.reason })}</p>}
      <p className="mt-2 text-muted">{t('status.canRead')}</p><Button look="soft" className="mt-6" onClick={logout}>{t('nav.logout')}</Button>
    </div>
  );
}
export function Profile({ me }: { me: Me }) {
  const { t, lang } = useT();
  useTitle(t('profile.title'));
  const { run, busy } = useSend();
  const logout = useLogout();
  const change = useSessionChange();
  const [pw, setPw] = useState<ApiError>();
  const [ask, setAsk] = useState<'logout' | 'delete'>();
  const [del, setDel] = useState<ApiError>();
  const saveInfo = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const locale = f.get('locale') as Lang;
    if ((await run({ url: '/me', method: 'PATCH', data: { displayName: f.get('displayName'), locale } }, { tags: ['Me', 'Comments'], done: t('common.saved') })).ok) setLang(locale);
  };
  const savePw = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const el = e.currentTarget;
    const r = await run({ url: '/auth/change-password', method: 'POST', data: Object.fromEntries(new FormData(el)) }, { quiet: true, done: t('common.saved') });
    setPw(r.ok ? undefined : r.error);
    if (r.ok) el.reset();
  };
  const download = async () => {
    const r = await run({ url: '/me/export' });
    if (!r.ok) return;
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([JSON.stringify(r.data, null, 2)], { type: 'application/json' })), download: 'taw3iya-data.json' });
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const remove = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const r = await run({ url: '/me', method: 'DELETE', data: Object.fromEntries(new FormData(e.currentTarget)) }, { quiet: true });
    if (r.ok) change(false); else setDel(r.error);
  };
  return (
    <div className="grid gap-x-12 px-4 pb-10 pt-6 sm:px-0 sm:pt-0 xl:grid-cols-2">
      <div className="mb-7 flex flex-wrap items-center gap-4 xl:col-span-2"><span aria-hidden className="flex size-16 items-center justify-center rounded-2xl bg-primary text-2xl font-bold text-white">{[...me.displayName][0].toUpperCase()}</span><div className="min-w-0"><h1 dir="auto" className="text-2xl font-bold">{me.displayName}</h1><p className="text-muted">{t('profile.memberSince', { date: date(me.createdAt, lang) })}</p></div><Badge tone={stateTone[me.state]}>{t(`status.${me.state}`)}</Badge></div>
      <div className="mb-7 flex flex-wrap gap-2 lg:hidden xl:col-span-2">{me.role === 'admin' && <Link to="/admin" className={buttonClass('soft')}><Settings2 size={19} />{t('nav.admin')}</Link>}<Button look="soft" onClick={logout}><LogOut size={19} className="rtl:rotate-180" />{t('nav.logout')}</Button></div>
      <Section title={t('profile.info')}><form onSubmit={saveInfo} className="space-y-4"><Input label={t('auth.name')} name="displayName" defaultValue={me.displayName} required minLength={2} maxLength={60} /><Input label={t('auth.email')} value={me.email} dir="ltr" readOnly disabled /><Select label={t('profile.language')} name="locale" defaultValue={me.locale}><option value="ar">العربية</option><option value="fr">Français</option></Select><Button type="submit" busy={busy}>{t('common.save')}</Button></form></Section>
      <Section title={t('profile.security')}>
        <form onSubmit={savePw} className="space-y-4"><PasswordInput label={t('auth.currentPassword')} name="currentPassword" autoComplete="current-password" required error={pw?.code === 'BAD_PASSWORD' ? errorText(t, pw) : undefined} /><PasswordInput label={t('auth.newPassword')} name="newPassword" autoComplete="new-password" required minLength={10} maxLength={128} hint={t('auth.passwordHint')} error={fieldError(t, pw, 'newPassword')} />{pw && !['BAD_PASSWORD', 'VALIDATION_ERROR'].includes(pw.code) && <p role="alert" className="text-danger">{errorText(t, pw)}</p>}<Button type="submit" busy={busy}>{t('profile.change')}</Button></form>
        <Button look="soft" className="mt-6" onClick={() => setAsk('logout')}>{t('profile.logoutAll')}</Button>
      </Section>
      <Section title={t('profile.data')}><div className="flex flex-wrap gap-3"><Button look="soft" busy={busy} onClick={download}>{t('profile.export')}</Button>{!me.isOwner && <Button look="ghost" className="text-danger" onClick={() => { setDel(undefined); setAsk('delete'); }}>{t('profile.deleteAccount')}</Button>}</div>{me.isOwner && <p className="mt-3 text-sm text-muted">{t('profile.ownerNoDelete')}</p>}</Section>
      {ask === 'logout' && <Confirm title={t('profile.logoutAll')} text={t('profile.logoutAllText')} action={t('nav.logout')} danger={false} busy={busy} onClose={() => setAsk(undefined)} onConfirm={async () => { if ((await run({ url: '/auth/logout-all', method: 'POST' })).ok) change(false); }} />}
      {ask === 'delete' && <Confirm title={t('profile.deleteAccount')} text={t('profile.deleteText')} action={t('profile.deleteAccount')} busy={busy} onClose={() => setAsk(undefined)} onConfirm={() => (document.getElementById('del') as HTMLFormElement).requestSubmit()}><form id="del" onSubmit={remove} className="mt-4"><PasswordInput label={t('auth.currentPassword')} name="password" autoComplete="current-password" required error={del && errorText(t, del)} /></form></Confirm>}
    </div>
  );
}
