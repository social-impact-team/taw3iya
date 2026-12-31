import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { useConfigQuery } from '@/app/api';
import type { ApiError } from '@/lib/http';
import { toast, useApp } from '@/app/store';
import { LangButton } from '@/components/Layout';
import { Arcs, Logo } from '@/components/Logo';
import { Button, buttonClass, Check, errorText, fieldError, Input, PasswordInput } from '@/components/ui';
import { setLang, useT } from '@/i18n';
import { useMe, useSend, useSessionChange, useTitle } from '@/lib/hooks';

const form = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); return Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>; };
export function AuthShell({ title, text, children }: { title: string; text?: string; children: ReactNode }) {
  const { t } = useT();
  useTitle(title);
  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      <div className="on-dark relative hidden overflow-hidden bg-primary p-12 text-white lg:flex lg:flex-col lg:justify-between"><Link to="/"><Logo light /></Link><Arcs className="absolute -bottom-10 start-0 w-[85%] text-turquoise/40 rtl:-scale-x-100" /><p className="relative max-w-md text-4xl font-bold leading-snug">{t('tagline')}</p></div>
      <div className="flex flex-col px-5 py-5 sm:px-10">
        <div className="flex items-center justify-between"><Link to="/" className="lg:invisible" aria-label="TAW3IYA"><Logo /></Link><LangButton /></div>
        <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-10"><h1 className="text-3xl font-bold leading-tight">{title}</h1>{text && <p className="mt-2 text-muted">{text}</p>}<div className="mt-7">{children}</div></main>
      </div>
    </div>
  );
}
const Alert = ({ children }: { children: ReactNode }) => <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-danger">{children}</p>;

/** Where the person was before being asked to sign in. Only addresses of this site. */
function useReturn(fallback: string) { const from = (useLocation().state as { from?: string } | null)?.from; return from && /^\/(?!\/)/.test(from) ? from : fallback; }
export function Login({ admin }: { admin?: boolean }) {
  const { t } = useT();
  const go = useNavigate();
  const target = useReturn(admin ? '/admin' : '/');
  const { me } = useMe();
  const { run, busy } = useSend();
  const change = useSessionChange();
  const [error, setError] = useState<ApiError>();
  const [challenge, setChallenge] = useState<string>();
  if (me) return <Navigate to={target} replace />;
  const done = (user: { locale: 'ar' | 'fr' }) => { setLang(user.locale); change(true); go(target, { replace: true }); };
  const login = async (e: FormEvent<HTMLFormElement>) => {
    const f = form(e);
    setError(undefined);
    const r = await run({ url: '/auth/login', method: 'POST', data: { email: f.email, password: f.password } }, { quiet: true });
    if (!r.ok) return setError(r.error);
    if (r.data.status === 'two_factor_required') setChallenge(r.data.challenge); else done(r.data.user);
  };
  const second = async (e: FormEvent<HTMLFormElement>) => {
    const f = form(e);
    const r = await run({ url: '/auth/login/2fa', method: 'POST', data: { challenge, code: f.code } }, { quiet: true });
    if (r.ok) return done(r.data.user);
    setError(r.error);
    if (r.error.code === 'CHALLENGE_EXPIRED') setChallenge(undefined);
  };
  if (challenge) return <AuthShell title={t('auth.twoTitle')} text={t('auth.twoText')}><form onSubmit={second} className="space-y-4">{error && <Alert>{errorText(t, error)}</Alert>}<Input label={t('auth.code')} name="code" dir="ltr" autoComplete="one-time-code" inputMode="text" required minLength={6} maxLength={20} autoFocus /><Button type="submit" busy={busy} className="w-full">{t('common.confirm')}</Button><Button look="ghost" className="w-full" onClick={() => setChallenge(undefined)}>{t('common.back')}</Button></form></AuthShell>;
  return (
    <AuthShell title={t(admin ? 'auth.adminLogin' : 'auth.login')} text={admin ? t('auth.adminHint') : undefined}>
      <form onSubmit={login} className="space-y-4">
        {error && <Alert>{errorText(t, error)}</Alert>}
        <Input label={t('auth.email')} name="email" type="email" dir="ltr" autoComplete="email" required />
        <PasswordInput label={t('auth.password')} name="password" autoComplete="current-password" required />
        <Link to="/forgot-password" className="inline-block font-medium text-primary underline underline-offset-4">{t('auth.forgot')}</Link>
        <Button type="submit" busy={busy} className="w-full">{t('auth.login')}</Button>
      </form>
      {!admin && <p className="mt-6 text-muted">{t('auth.noAccount')} <Link to="/register" state={{ from: target }} className="font-medium text-primary underline underline-offset-4">{t('auth.register')}</Link></p>}
    </AuthShell>
  );
}
function Turnstile({ siteKey, onToken }: { siteKey: string; onToken: (t: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const { t, lang } = useT();
  useEffect(() => {
    let id: string | undefined;
    const w = window as any;
    const render = () => { if (box.current && !id) id = w.turnstile.render(box.current, { sitekey: siteKey, language: lang, callback: onToken, 'expired-callback': () => onToken('') }); };
    let s = document.querySelector<HTMLScriptElement>('#turnstile');
    if (w.turnstile) render();
    else { if (!s) { s = Object.assign(document.createElement('script'), { id: 'turnstile', src: 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit', async: true }); document.head.append(s); } s.addEventListener('load', render); }
    return () => { s?.removeEventListener('load', render); if (id) w.turnstile?.remove(id); };
  }, [siteKey, lang, onToken]);
  return <div ref={box} role="group" aria-label={t('auth.humanCheck')} />;
}
export function Register() {
  const { t, lang } = useT();
  const { data: config } = useConfigQuery();
  const { me } = useMe();
  const change = useSessionChange();
  const target = useReturn('/');
  const { run, busy } = useSend();
  const [error, setError] = useState<ApiError>();
  const [human, setHuman] = useState('');
  const [tries, setTries] = useState(0);
  if (me) return <Navigate to={target} replace />;
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    const f = form(e);
    setError(undefined);
    const r = await run({ url: '/auth/register', method: 'POST', data: { displayName: f.displayName, email: f.email, password: f.password, locale: lang, ...(config?.minimumAge ? { ageConfirmed: f.age === 'on' } : {}), ...(human ? { turnstileToken: human } : {}) } }, { quiet: true });
    if (r.ok) change(true); else { setError(r.error); setHuman(''); setTries(tries + 1); } // each check works once
  };
  return (
    <AuthShell title={t('auth.register')} text={t('home.joinText')}>
      <form onSubmit={submit} className="space-y-4">
        {error && <Alert>{errorText(t, error)}</Alert>}
        <Input label={t('auth.name')} name="displayName" autoComplete="nickname" required minLength={2} maxLength={60} hint={t('auth.nameHint')} error={fieldError(t, error, 'displayName')} />
        <Input label={t('auth.email')} name="email" type="email" dir="ltr" autoComplete="email" required error={fieldError(t, error, 'email')} />
        <PasswordInput label={t('auth.password')} name="password" autoComplete="new-password" required minLength={10} maxLength={128} hint={t('auth.passwordHint')} error={fieldError(t, error, 'password')} />
        {config?.minimumAge && <Check name="age" required label={t('auth.age', { age: config.minimumAge })} />}
        {config?.turnstileSiteKey && <Turnstile key={tries} siteKey={config.turnstileSiteKey} onToken={setHuman} />}
        <Button type="submit" busy={busy} disabled={!!config?.turnstileSiteKey && !human} className="w-full">{t('auth.register')}</Button>
      </form>
      <p className="mt-6 text-muted">{t('auth.haveAccount')} <Link to="/login" state={{ from: target }} className="font-medium text-primary underline underline-offset-4">{t('auth.login')}</Link></p>
    </AuthShell>
  );
}
/** Reads the token once, then removes it from the address bar and history. */
function useToken() {
  const [token] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get('token') ?? '');
  useEffect(() => { if (window.location.hash) window.history.replaceState(window.history.state, '', window.location.pathname); }, []);
  return token;
}
const BadLink = ({ to, label }: { to: string; label: string }) => { const { t } = useT(); return <AuthShell title={t('auth.badLink')} text={t('auth.badLinkText')}><Link to={to} className={buttonClass()}>{label}</Link></AuthShell>; };
/** The site sends no email: an administrator creates the link and passes it on. */
export function ForgotPassword() {
  const { t } = useT();
  return <AuthShell title={t('auth.forgotTitle')} text={t('auth.forgotText')}><Link to="/login" className={buttonClass()}>{t('auth.login')}</Link></AuthShell>;
}
export function ChoosePassword({ invite }: { invite?: boolean }) {
  const { t } = useT();
  const token = useToken();
  const go = useNavigate();
  const d = useApp();
  const { run, busy } = useSend();
  const change = useSessionChange();
  const [error, setError] = useState<ApiError>();
  if (!token || error?.code === 'TOKEN_INVALID') return <BadLink to="/login" label={t('auth.login')} />;
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    const { password } = form(e);
    const r = await run({ url: invite ? '/auth/accept-invite' : '/auth/reset-password', method: 'POST', data: { token, password } }, { quiet: true });
    if (!r.ok) return setError(r.error);
    d(toast(t('auth.passwordChanged')));
    go('/login', { replace: true });
    change(false); // every earlier session was just revoked
  };
  return <AuthShell title={t(invite ? 'auth.inviteTitle' : 'auth.resetTitle')} text={invite ? t('auth.inviteText') : undefined}><form onSubmit={submit} className="space-y-4">{error && <Alert>{errorText(t, error)}</Alert>}<PasswordInput label={t('auth.newPassword')} name="password" autoComplete="new-password" required minLength={10} maxLength={128} hint={t('auth.passwordHint')} error={fieldError(t, error, 'password')} /><Button type="submit" busy={busy} className="w-full">{t('common.save')}</Button></form></AuthShell>;
}
