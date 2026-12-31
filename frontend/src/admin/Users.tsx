import { Copy, Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ACCOUNT_STATES } from '@shared';
import { useUsersQuery } from '@/app/api';
import { toast, useApp } from '@/app/store';
import type { AdminUser } from '@/app/types';
import { Badge, Button, cx, Dialog, Empty, errorText, Failed, fieldError, Input, Pager, Select, Skeleton, TextArea } from '@/components/ui';
import { useT } from '@/i18n';
import type { ApiError } from '@/lib/http';
import { date, dateTime } from '@/lib/format';
import { useMe, useSend } from '@/lib/hooks';
import { stateTone } from '@/pages/Profile';
import { compact, Filter, PageHead, SearchFilter, Table, useParamsState } from './shared';

type Act = 'approve' | 'reject' | 'suspend' | 'ban' | 'restore' | 'promote' | 'demote' | 'delete' | 'link';
const TAGS = ['Users', 'Stats', 'Comments'] as const;
function available(u: AdminUser): Act[] {
  const out: Act[] = [];
  out.push('link');
  if (u.state === 'pending') out.push('approve', 'reject');
  if (u.state === 'rejected') out.push('approve');
  if (u.state === 'suspended' || u.state === 'banned') out.push('restore');
  if (u.state !== 'banned') out.push(...(u.state === 'suspended' ? [] : ['suspend' as const]), 'ban');
  if (u.role === 'admin') out.push('demote'); else if (u.state === 'active') out.push('promote');
  return [...out, 'delete'];
}
export function UsersAdmin({ admins }: { admins?: boolean }) {
  const { t, lang } = useT();
  const u = (k: string, o?: object) => t(`admin.users.${k}`, o as never);
  const p = useParamsState();
  const { me } = useMe();
  const { data, isLoading, isFetching, error, refetch } = useUsersQuery(compact({ page: p.page, q: p.get('q'), state: p.get('state'), role: admins ? 'admin' : p.get('role') }), { refetchOnMountOrArgChange: true });
  const [creating, setCreating] = useState(false);
  const [link, setLink] = useState<string>();
  const [act, setAct] = useState<{ user: AdminUser; kind: Act }>();
  return (
    <>
      <PageHead title={t(admins ? 'admin.nav.admins' : 'admin.nav.users')}><Button onClick={() => setCreating(true)}><Plus size={19} />{u(admins ? 'newAdmin' : 'newUser')}</Button></PageHead>
      <div className="mb-4 flex flex-wrap gap-2"><SearchFilter label={u('search')} value={p.get('q')} onChange={(q) => p.set({ q })} /><Filter label={u('state')} value={p.get('state')} onChange={(state) => p.set({ state })}><option value="">{u('anyState')}</option>{ACCOUNT_STATES.map((s) => <option key={s} value={s}>{t(`status.${s}`)}</option>)}</Filter>
        {!admins && <Filter label={u('role')} value={p.get('role')} onChange={(role) => p.set({ role })}><option value="">{u('anyRole')}</option><option value="user">{u('user')}</option><option value="admin">{u('admin')}</option></Filter>}</div>
      {isLoading ? <Skeleton className="h-64" /> : error ? <Failed error={error} retry={refetch} /> : !data?.items.length ? <Empty title={u('empty')} /> : <>
        <Table caption={t('admin.nav.users')} rows={data.items} dim={isFetching} cols={[
          { head: u('name'), main: true, cell: (x) => <div className="[overflow-wrap:anywhere]"><bdi className="font-medium">{x.displayName}</bdi><span dir="ltr" className="block text-sm text-muted rtl:text-right">{x.email}</span></div> },
          { head: u('role'), cell: (x) => u(x.isOwner ? 'owner' : x.role) },
          { head: u('state'), cell: (x) => <><Badge tone={stateTone[x.state]}>{t(`status.${x.state}`)}</Badge>{x.state === 'suspended' && x.suspension && <span className="mt-1 block text-sm text-muted">{u('until')} {dateTime(x.suspension.endsAt, lang)}<br /><bdi>{x.suspension.reason}</bdi></span>}{x.state === 'banned' && x.ban && <span className="mt-1 block text-sm text-muted"><bdi>{x.ban.reason}</bdi> {x.ban.by && u('by', { name: x.ban.by })}</span>}</> },
          ...(admins ? [{ head: u('twoFactor'), cell: (x: AdminUser) => u(x.twoFactor ? 'twoOn' : 'twoOff') }] : []),
          { head: u('joined'), cell: (x) => <span className="whitespace-nowrap">{date(x.createdAt, lang)}</span> },
          { head: t('common.actions'), end: true, cell: (x) => x.isOwner || x.id === me?.id ? <span className="text-muted">–</span> : <Filter label={`${t('common.actions')} : ${x.displayName}`} value="" onChange={(k) => setAct({ user: x, kind: k as Act })} className="max-w-44"><option value="">{t('common.actions')}</option>{available(x).map((k) => <option key={k} value={k}>{u(k)}</option>)}</Filter> }]} />
        <Pager page={data.page} pages={data.pages} onPage={(page) => p.set({ page })} /></>}
      {creating && <Create admins={admins} onLink={setLink} onClose={() => setCreating(false)} />}
      {act && <Action key={act.user.id + act.kind} {...act} onLink={setLink} onClose={() => setAct(undefined)} />}
      {link && <LinkDialog link={link} onClose={() => setLink(undefined)} />}
    </>
  );
}
function LinkDialog({ link, onClose }: { link: string; onClose: () => void }) {
  const { t } = useT();
  const d = useApp();
  const copy = () => navigator.clipboard.writeText(link).then(() => d(toast(t('post.copied'))), () => d(toast(t('admin.users.copyByHand'), 'error')));
  return <Dialog title={t('admin.users.linkTitle')} onClose={onClose}><p className="mb-4 text-muted">{t('admin.users.linkText')}</p><Input label={t('admin.posts.sourceUrl')} value={link} readOnly dir="ltr" onFocus={(e) => e.target.select()} /><div className="mt-6 flex justify-end gap-2"><Button look="ghost" onClick={onClose}>{t('common.close')}</Button><Button onClick={copy}><Copy size={18} />{t('admin.two.copy')}</Button></div></Dialog>;
}
function Create({ admins, onLink, onClose }: { admins?: boolean; onLink: (l: string) => void; onClose: () => void }) {
  const { t } = useT();
  const u = (k: string) => t(`admin.users.${k}`);
  const { run, busy } = useSend();
  const [err, setErr] = useState<ApiError>();
  const submit = async (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); const r = await run({ url: admins ? '/admin/admins' : '/admin/users', method: 'POST', data: Object.fromEntries(new FormData(e.currentTarget)) }, { quiet: true, tags: [...TAGS], done: u('created') }); if (r.ok) { onClose(); onLink(r.data.link); } else setErr(r.error); };
  return <Dialog title={u(admins ? 'newAdmin' : 'newUser')} onClose={onClose}><form onSubmit={submit} className="space-y-4"><p className="text-muted">{u('inviteText')}</p>{admins && <p className="rounded-xl bg-warn-soft px-4 py-3 text-warn">{u('adminWarn')}</p>}{err && <p role="alert" className="text-danger">{errorText(t, err)}</p>}<Input label={t('auth.name')} name="displayName" required minLength={2} maxLength={60} error={fieldError(t, err, 'displayName')} /><Input label={t('auth.email')} name="email" type="email" dir="ltr" required error={fieldError(t, err, 'email')} /><Select label={t('profile.language')} name="locale"><option value="ar">العربية</option><option value="fr">Français</option></Select><div className="flex justify-end gap-2"><Button look="ghost" onClick={onClose}>{t('common.cancel')}</Button><Button type="submit" busy={busy}>{u(admins ? 'newAdmin' : 'newUser')}</Button></div></form></Dialog>;
}
const DAYS = { h24: 1, d3: 3, d7: 7, d30: 30 } as const;
function Action({ user, kind, onLink, onClose }: { user: AdminUser; kind: Act; onLink: (l: string) => void; onClose: () => void }) {
  const { t } = useT();
  const u = (k: string) => t(`admin.users.${k}`);
  const { run, busy } = useSend();
  const [err, setErr] = useState<ApiError>();
  const [span, setSpan] = useState<keyof typeof DAYS | 'custom'>('h24');
  const needsReason = ['reject', 'suspend', 'ban'].includes(kind);
  const danger = ['reject', 'suspend', 'ban', 'demote', 'delete'].includes(kind);
  const text = { ban: 'banText', delete: 'deleteText', promote: 'promoteText', demote: 'demoteText', link: 'linkAsk' }[kind as string];
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const until = span === 'custom' ? new Date(String(f.get('until'))) : new Date(Date.now() + DAYS[span] * 864e5);
    const data = needsReason ? { reason: f.get('reason'), ...(kind === 'suspend' ? { until: until.toISOString() } : {}) } : undefined;
    const base = `/admin/users/${user.id}`;
    const r = await run(kind === 'delete' ? { url: base, method: 'DELETE' } : { url: `${base}/${kind === 'link' ? 'access-link' : kind}`, method: 'POST', data }, { quiet: true, tags: [...TAGS], done: kind === 'link' ? undefined : u('done') });
    if (r.ok) { onClose(); if (kind === 'link') onLink(r.data.link); } else setErr(r.error);
  };
  return (
    <Dialog title={u(kind)} onClose={onClose}><form onSubmit={submit} className="space-y-4">
      <p className="[overflow-wrap:anywhere]"><bdi className="font-semibold">{user.displayName}</bdi> · <bdi dir="ltr">{user.email}</bdi></p>{text && <p className="text-muted">{u(text)}</p>}{err && <p role="alert" className="text-danger">{errorText(t, err)}</p>}
      {kind === 'suspend' && <fieldset><legend className="mb-1.5 text-sm font-medium">{u('duration')}</legend><div className="flex flex-wrap gap-2">{([...Object.keys(DAYS), 'custom'] as (typeof span)[]).map((k) => <label key={k} className={cx('flex min-h-11 cursor-pointer items-center rounded-xl px-4 has-focus-visible:outline-3 has-focus-visible:outline-primary', span === k ? 'bg-primary text-white' : 'bg-mint')}><input type="radio" name="span" checked={span === k} onChange={() => setSpan(k)} className="sr-only" />{u(k)}</label>)}</div>{span === 'custom' && <Input className="mt-3" label={u('until')} name="until" type="datetime-local" required />}</fieldset>}
      {needsReason && <TextArea label={t('common.reason')} name="reason" dir="auto" required minLength={3} maxLength={500} hint={kind === 'reject' ? undefined : u('reasonHint')} />}
      <div className="flex justify-end gap-2"><Button look="ghost" onClick={onClose}>{t('common.cancel')}</Button><Button type="submit" look={danger ? 'danger' : 'primary'} busy={busy}>{u(kind)}</Button></div>
    </form></Dialog>
  );
}
