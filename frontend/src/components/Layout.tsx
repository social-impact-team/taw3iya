import { Bookmark, Compass, Home, LayoutGrid, LogIn, LogOut, Megaphone, Search, Settings2, UserRound } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router';
import { setLang, useT } from '@/i18n';
import { useLogout, useMe } from '@/lib/hooks';
import { Logo } from './Logo';
import { buttonClass, cx } from './ui';

export function LangButton({ className }: { className?: string }) {
  const { t, lang } = useT();
  const other = lang === 'ar' ? 'fr' : 'ar';
  return <button type="button" lang={other} onClick={() => setLang(other)} className={cx('min-h-11 rounded-xl px-3 font-medium hover:bg-mint', className)}>{t('language')}</button>;
}
export function SearchBox({ className, autoFocus }: { className?: string; autoFocus?: boolean }) {
  const { t } = useT();
  const go = useNavigate();
  const [sp] = useSearchParams();
  const loc = useLocation();
  const current = loc.pathname === '/search' ? (sp.get('q') ?? '') : '';
  const submit = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); const q = String(new FormData(e.currentTarget).get('q')).trim(); if (q) go(`/search?q=${encodeURIComponent(q)}`); };
  return (
    <form role="search" onSubmit={submit} className={cx('relative', className)}>
      <Search size={20} aria-hidden className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-muted" />
      <input key={current} name="q" type="search" defaultValue={current} autoFocus={autoFocus} maxLength={100} aria-label={t('common.searchPosts')} placeholder={t('common.searchPosts')} className="min-h-11 w-full rounded-full bg-mint ps-11 pe-4 placeholder:text-muted" />
    </form>
  );
}
const links = [['/', Home, 'home'], ['/explore', Compass, 'explore'], ['/categories', LayoutGrid, 'categories'], ['/campaigns', Megaphone, 'campaigns'], ['/saved', Bookmark, 'saved'], ['/profile', UserRound, 'profile']] as const;

export function Layout() {
  const { t } = useT();
  const { me, ready } = useMe();
  const logout = useLogout();
  const loc = useLocation();
  const main = useRef<HTMLElement>(null);
  const first = useRef(true);
  const [offline, setOffline] = useState(!navigator.onLine);
  useEffect(() => { const f = () => setOffline(!navigator.onLine); addEventListener('online', f); addEventListener('offline', f); return () => { removeEventListener('online', f); removeEventListener('offline', f); }; }, []);
  useEffect(() => { if (first.current) { first.current = false; return; } main.current?.focus({ preventScroll: true }); }, [loc.pathname]);
  const side = ({ isActive }: { isActive: boolean }) => cx('flex min-h-12 items-center gap-3.5 rounded-xl px-3.5 transition-colors hover:bg-mint', isActive ? 'bg-mint font-semibold text-primary' : 'text-ink');
  return (
    <div className="min-h-dvh pb-16 lg:pb-0">
      <a href="#main" className="sr-only z-50 rounded-xl bg-ink px-4 py-3 text-white focus:not-sr-only focus:fixed focus:start-4 focus:top-4">{t('skip')}</a>
      <header className="sticky top-0 z-30 border-b border-line bg-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4">
          <Link to="/" aria-label="TAW3IYA"><Logo /></Link>
          <SearchBox className="mx-auto hidden w-full max-w-md md:block" />
          <div className="ms-auto flex items-center gap-1">
            <Link to="/search" aria-label={t('common.search')} className="flex size-11 items-center justify-center rounded-full hover:bg-mint md:hidden"><Search size={22} /></Link>
            <LangButton />
            {ready && !me && <Link to="/login" state={{ from: loc.pathname + loc.search }} className={cx(buttonClass('primary'), 'max-sm:hidden')}>{t('nav.login')}</Link>}
          </div>
        </div>
        {offline && <p role="status" className="bg-warn-soft py-1.5 text-center text-sm text-warn">{t('common.offline')}</p>}
      </header>
      <div className="mx-auto flex max-w-6xl">
        <nav aria-label={t('nav.main')} className="sticky top-16 hidden h-[calc(100dvh-4rem)] w-56 shrink-0 flex-col gap-1 px-3 py-6 lg:flex">
          {links.map(([to, I, k]) => <NavLink key={to} to={to} end={to === '/'} className={side}><I size={23} aria-hidden />{t(`nav.${k}`)}</NavLink>)}
          <div className="mt-auto space-y-1">
            {me?.role === 'admin' && <NavLink to="/admin" className={side}><Settings2 size={23} aria-hidden />{t('nav.admin')}</NavLink>}
            {me && <button type="button" onClick={logout} className={cx(side({ isActive: false }), 'w-full')}><LogOut size={23} aria-hidden className="rtl:rotate-180" />{t('nav.logout')}</button>}
          </div>
        </nav>
        <main id="main" ref={main} tabIndex={-1} className="min-w-0 flex-1 outline-none sm:px-4 sm:py-6"><Outlet /></main>
      </div>
      <nav aria-label={t('nav.main')} className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
        {links.filter(([, , k]) => k !== 'campaigns' && (me || k !== 'profile')).map(([to, I, k]) => <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => cx('flex min-h-15 min-w-0 flex-col items-center justify-center gap-0.5 text-xs', isActive ? 'font-semibold text-primary' : 'text-muted')}><I size={23} aria-hidden /><span className="max-w-full truncate px-0.5">{t(`nav.${k}`)}</span></NavLink>)}
        {!me && <NavLink to="/login" className="flex min-h-15 min-w-0 flex-col items-center justify-center gap-0.5 text-xs text-muted"><LogIn size={23} aria-hidden /><span className="max-w-full truncate px-0.5">{t('nav.login')}</span></NavLink>}
      </nav>
    </div>
  );
}
