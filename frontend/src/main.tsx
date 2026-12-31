import { Component, lazy, StrictMode, Suspense, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { createBrowserRouter, Navigate, Outlet, RouterProvider, ScrollRestoration, useLocation } from 'react-router';
import './index.css';
import "./i18n";
import { store } from './app/store';
import type { Me } from './app/types';
import { Layout } from './components/Layout';
import { StepUp } from './components/StepUp';
import { Failed, Skeleton, Toasts } from './components/ui';
import { useMe } from './lib/hooks';
import { ChoosePassword, ForgotPassword, Login, Register } from './pages/auth';
import { PostPage } from './pages/PostPage';
import { Profile, Restricted } from './pages/Profile';
import { CampaignPage, Campaigns, Categories, CategoryPage, Explore, Home, NotFound, Saved, SearchPage } from './pages/public';

const Admin = lazy(() => import('./admin')); // ordinary visitors never download this

class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? <Failed retry={() => window.location.reload()} /> : this.props.children; }
}
function Root() { return <Boundary><Suspense fallback={<div className="p-6"><Skeleton className="h-40" /></div>}><Outlet /></Suspense><StepUp /><Toasts /><ScrollRestoration /></Boundary>; }
/** Convenience only: the server checks every request itself. */
function Signed({ children }: { children: (me: Me) => ReactNode }) {
  const { me, ready, error, refetch } = useMe();
  const loc = useLocation();
  if (!ready) return <Skeleton className="m-4 h-40" />;
  if (error) return <Failed error={error} retry={refetch} />;
  if (!me) return <Navigate to="/login" replace state={{ from: loc.pathname + loc.search }} />;
  return me.state === 'active' ? children(me) : <Restricted me={me} />;
}
const router = createBrowserRouter([{ element: <Root />, errorElement: <Failed retry={() => window.location.reload()} />, children: [
  { element: <Layout />, children: [
    { path: '/', element: <Home /> }, { path: '/explore', element: <Explore /> }, { path: '/search', element: <SearchPage /> }, { path: '/categories', element: <Categories /> }, { path: '/categories/:slug', element: <CategoryPage /> },
    { path: '/campaigns', element: <Campaigns /> }, { path: '/campaigns/:slug', element: <CampaignPage /> }, { path: '/p/:slug', element: <PostPage /> },
    { path: '/saved', element: <Signed>{() => <Saved />}</Signed> }, { path: '/profile', element: <Signed>{(me) => <Profile key={me.id} me={me} />}</Signed> }, { path: '*', element: <NotFound /> },
  ] },
  { path: '/login', element: <Login /> }, { path: '/register', element: <Register /> }, { path: '/forgot-password', element: <ForgotPassword /> },
  { path: '/reset-password', element: <ChoosePassword /> }, { path: '/accept-invite', element: <ChoosePassword invite /> },
  { path: '/admin/login', element: <Login admin /> }, { path: '/admin/*', element: <Admin /> },
] }]);
createRoot(document.getElementById('root')!).render(<StrictMode><Provider store={store}><RouterProvider router={router} /></Provider></StrictMode>);
